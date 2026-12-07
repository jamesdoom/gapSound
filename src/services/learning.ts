import { readStaticLearningCounts } from "./static-learning-counts";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { learningCounts, learningQuery } from "../lib/learning";
type Reader = Pick<typeof db, "all">;
// Only metadata/counts cross this boundary. Never select prompts, answers or notebook text.
export async function readLearningCounts(database: Reader, now: Date) {
  const [row] = await database.all<{
    activeCards: number;
    newCards: number;
    dueCards: number;
    overdueCards: number;
    activeQuizzes: number;
    unfinishedQuizAttempts: number;
  }>(sql`SELECT
    count(*) AS activeCards,
    coalesce(sum(s.card_id IS NULL),0) AS newCards,
    coalesce(sum(json_extract(s.state,'$.dueAt') <= ${now.toISOString()}),0) AS dueCards,
    coalesce(sum(json_extract(s.state,'$.dueAt') < ${now.toISOString()}),0) AS overdueCards,
    (SELECT count(*) FROM recall_quizzes WHERE archived_at IS NULL) AS activeQuizzes,
    (SELECT count(*) FROM recall_quiz_attempts WHERE status='active') AS unfinishedQuizAttempts
    FROM recall_records c JOIN recall_records d ON c.deck_id=d.id
    LEFT JOIN recall_schedules s ON c.id=s.card_id
    WHERE c.kind='card' AND c.archived_at IS NULL AND d.archived_at IS NULL`);
  return learningCounts.parse(row);
}
const effective = sql`WITH superseded AS MATERIALIZED (
 SELECT json_extract(payload,'$.baseEventId') AS id FROM recall_review_events WHERE kind='correction'
), effective AS (
 SELECT e.* FROM recall_review_events e LEFT JOIN superseded s ON s.id=e.id
 WHERE e.kind IN ('grade','correction') AND s.id IS NULL
)`;
export async function readLearning(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const q = learningQuery.parse(input),
    timestamp = now.toISOString(),
    windowStart = new Date(now.getTime() - 7 * 86400000).toISOString();
  return database.transaction(async (tx) => {
    const counts = await readLearningCounts(tx, now);
    const [deckCount] = await tx.all<{ total: number }>(
      sql`SELECT count(*) AS total FROM recall_records WHERE kind='deck' AND archived_at IS NULL`,
    );
    const totalPages = Math.max(1, Math.ceil(deckCount.total / 20)),
      page = Math.min(q.page, totalPages);
    const decks = await tx.all<{
      id: string;
      title: string;
      newCards: number;
      dueCards: number;
    }>(sql`
      SELECT d.id, json_extract(d.document,'$.title') AS title,
      coalesce(sum(c.id IS NOT NULL AND s.card_id IS NULL),0) AS newCards,
      coalesce(sum(c.id IS NOT NULL AND json_extract(s.state,'$.dueAt')<=${timestamp}),0) AS dueCards
      FROM recall_records d LEFT JOIN recall_records c ON c.deck_id=d.id AND c.archived_at IS NULL AND c.kind='card'
      LEFT JOIN recall_schedules s ON s.card_id=c.id
      WHERE d.kind='deck' AND d.archived_at IS NULL
      GROUP BY d.id ORDER BY d.id LIMIT 20 OFFSET ${(page - 1) * 20}`);
    const [manual] = await tx.all<{ due: number; overdue: number }>(
      sql`SELECT count(*) AS due, coalesce(sum(due_day<${q.day}),0) AS overdue FROM scheduled_reviews WHERE completed_at IS NULL AND due_day<=${q.day}`,
    );
    const cardSessions = await tx.all<{
      id: string;
      position: number;
      total: number;
    }>(
      sql`SELECT id,position,total FROM recall_review_sessions WHERE status='active' LIMIT 1`,
    );
    const quizSessions = await tx.all<{
      id: string;
      position: number;
      total: number;
    }>(
      sql`SELECT a.id,a.position,json_array_length(v.document,'$.questions') AS total FROM recall_quiz_attempts a JOIN recall_quiz_versions v ON a.quiz_id=v.quiz_id AND a.quiz_revision=v.revision WHERE a.status='active' LIMIT 1`,
    );
    const ratings = await tx.all<{ rating: number; total: number }>(
      sql`${effective} SELECT json_extract(payload,'$.q') AS rating,count(*) AS total FROM effective GROUP BY rating ORDER BY rating`,
    );
    const [reviewTotals] = await tx.all<{
      grades: number;
      corrections: number;
      practice: number;
    }>(
      sql`SELECT coalesce(sum(kind='grade'),0) AS grades,coalesce(sum(kind='correction'),0) AS corrections,coalesce(sum(kind='practice'),0) AS practice FROM recall_review_events`,
    );
    const [quizTotals] = await tx.all<{
      attempts: number;
      completed: number;
      abandoned: number;
      active: number;
    }>(
      sql`SELECT count(*) AS attempts,coalesce(sum(status='completed'),0) AS completed,coalesce(sum(status='abandoned'),0) AS abandoned,coalesce(sum(status='active'),0) AS active FROM recall_quiz_attempts`,
    );
    const [answers] = await tx.all<{
      choiceAnswered: number;
      choiceCorrect: number;
      writtenSubmitted: number;
      needsWork: number;
      partial: number;
      confident: number;
      skipped: number;
    }>(sql`SELECT
      coalesce(sum(json_extract(snapshot,'$.correct') IS NOT NULL),0) AS choiceAnswered,
      coalesce(sum(json_extract(snapshot,'$.correct')=1),0) AS choiceCorrect,
      coalesce(sum(json_extract(snapshot,'$.correct') IS NULL AND json_extract(snapshot,'$.status') IN ('submitted','assessed')),0) AS writtenSubmitted,
      coalesce(sum(json_extract(snapshot,'$.selfRating')='needs-work'),0) AS needsWork,
      coalesce(sum(json_extract(snapshot,'$.selfRating')='partial'),0) AS partial,
      coalesce(sum(json_extract(snapshot,'$.selfRating')='confident'),0) AS confident,
      coalesce(sum(json_extract(snapshot,'$.status')='skipped'),0) AS skipped FROM recall_quiz_answers`);
    const [study] = await tx.all<{ milliseconds: number; sessions: number }>(
      sql`SELECT coalesce(sum(max(0,round((julianday(min(ended_at,${timestamp}))-julianday(max(started_at,${windowStart})))*86400000))),0) AS milliseconds,count(*) AS sessions FROM sessions WHERE ended_at IS NOT NULL AND ended_at>=${windowStart} AND started_at<=${timestamp}`,
    );
    const [academy] = await tx.all<{
      attempts: number;
      completedLabs: number;
      activeLabs: number;
    }>(
      sql`SELECT (SELECT count(*) FROM academy_attempts) AS attempts,coalesce(sum(status='completed'),0) AS completedLabs,count(*) AS activeLabs FROM academy_labs WHERE archived_at IS NULL`,
    );
    // Frozen tags preserve historical attribution. Multi-tag records contribute once per tag.
    const topicsSql = sql`${effective}, samples AS (
      SELECT j.value AS tag,1 AS cardRatings,CASE WHEN json_extract(e.payload,'$.q')<3 THEN 1 ELSE 0 END AS difficult,0 AS choiceAnswered,0 AS choiceWrong,0 AS writtenAssessed,0 AS needsWork
      FROM effective e JOIN recall_versions v ON e.content_seq=v.seq JOIN json_each(v.snapshot,'$.document.tags') j
      UNION ALL
      SELECT j.value,0,0,CASE WHEN json_extract(s.snapshot,'$.correct') IS NOT NULL THEN 1 ELSE 0 END,CASE WHEN json_extract(s.snapshot,'$.correct')=0 THEN 1 ELSE 0 END,CASE WHEN json_extract(s.snapshot,'$.selfRating') IS NOT NULL THEN 1 ELSE 0 END,CASE WHEN json_extract(s.snapshot,'$.selfRating')='needs-work' THEN 1 ELSE 0 END
      FROM recall_quiz_answers s JOIN recall_quiz_attempts a ON s.attempt_id=a.id JOIN recall_quiz_versions v ON a.quiz_id=v.quiz_id AND a.quiz_revision=v.revision JOIN json_each(v.document,'$.tags') j
      WHERE json_extract(s.snapshot,'$.status') IN ('submitted','assessed')
    ), grouped AS (SELECT tag,sum(cardRatings) AS cardRatings,sum(difficult) AS difficult,sum(choiceAnswered) AS choiceAnswered,sum(choiceWrong) AS choiceWrong,sum(writtenAssessed) AS writtenAssessed,sum(needsWork) AS needsWork FROM samples GROUP BY tag)`;
    const [topicCount] = await tx.all<{ total: number }>(
      sql`${topicsSql} SELECT count(*) AS total FROM grouped`,
    );
    const topicPages = Math.max(1, Math.ceil(topicCount.total / 20)),
      topicPage = Math.min(q.topicPage, topicPages);
    const topics = await tx.all<{
      tag: string;
      cardRatings: number;
      difficult: number;
      choiceAnswered: number;
      choiceWrong: number;
      writtenAssessed: number;
      needsWork: number;
    }>(
      sql`${topicsSql} SELECT * FROM grouped ORDER BY tag LIMIT 20 OFFSET ${(topicPage - 1) * 20}`,
    );
    const result = {
      staticStudies: await readStaticLearningCounts(tx),
      generatedAt: timestamp,
      windowStart,
      day: q.day,
      counts,
      manual,
      decks,
      cardSession: cardSessions[0] ?? null,
      quizSession: quizSessions[0] ?? null,
      ratings,
      reviewTotals,
      quizTotals,
      answers,
      study: {
        minutes: Math.floor(study.milliseconds / 60000),
        sessions: study.sessions,
      },
      academy,
      topics,
      pagination: { page, totalPages, total: deckCount.total },
      topicPagination: {
        page: topicPage,
        totalPages: topicPages,
        total: topicCount.total,
      },
    };
    if (Buffer.byteLength(JSON.stringify(result)) > 65536)
      throw Error("Learning projection exceeds bound");
    return result;
  });
}
