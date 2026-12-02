import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readLearning } from "../src/services/learning";
import { updateRecall } from "../src/services/recall";
import { updateReview, readReview } from "../src/services/recall-review";
import {
  updateQuiz,
  updateQuizAttempt,
  readQuizAttempts,
} from "../src/services/quizzes";
import { starterQuiz } from "../src/lib/quiz-starter";
import { generateBriefing, readBriefings } from "../src/services/briefings";
const now = new Date("2026-12-02T16:00:00.000Z"),
  query = { day: "2026-12-02" };
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
async function card(database: typeof import("../src/db").db) {
  const deck = crypto.randomUUID(),
    id = crypto.randomUUID();
  await updateRecall(
    {
      action: "create",
      id: deck,
      deckId: null,
      deckRevision: null,
      document: { kind: "deck", title: "Private deck", description: "" },
    },
    database,
    now,
  );
  await updateRecall(
    {
      action: "create",
      id,
      deckId: deck,
      deckRevision: 1,
      document: {
        kind: "card",
        prompt: "PRIVATE PROMPT",
        answer: "SECRET ANSWER",
        explanation: "SECRET GUIDE",
        tags: ["access control"],
        provenance: [],
      },
    },
    database,
    now,
  );
  return { deck, id };
}
async function reviewStep(
  database: typeof import("../src/db").db,
  action: string,
  extra = {},
) {
  const a = (await readReview({}, database, now)).active!;
  return {
    action,
    id: crypto.randomUUID(),
    sessionId: a.id,
    revision: a.revision,
    ordinal: a.position,
    ...extra,
  };
}
async function quizStep(
  database: typeof import("../src/db").db,
  action: string,
  extra = {},
) {
  const a = (await readQuizAttempts({}, database)).active!;
  return {
    action,
    id: crypto.randomUUID(),
    attemptId: a.id,
    revision: a.revision,
    ordinal: a.position,
    ...extra,
  };
}
it("reports empty denominators and never writes while validating the metadata query", async () => {
  const { client, database } = await fixture();
  try {
    const before = await client.execute("SELECT total_changes() AS n");
    const a = await readLearning(query, database, now);
    const after = await client.execute("SELECT total_changes() AS n");
    expect(before.rows).toEqual(after.rows);
    expect(a.counts.activeCards).toBe(0);
    expect(a.study.minutes).toBe(0);
    expect(a.ratings).toEqual([]);
    expect(a.topics).toEqual([]);
    await expect(
      readLearning({ ...query, day: "2026-02-30" }, database, now),
    ).rejects.toThrow();
    await expect(
      readLearning({ ...query, topicPage: 50001 }, database, now),
    ).rejects.toThrow();
  } finally {
    client.close();
  }
});
it("uses exact due instants and active parent decks, preserves frozen tags, and counts correction chains once", async () => {
  const { client, database } = await fixture();
  try {
    const c = await card(database);
    expect((await readLearning(query, database, now)).counts.newCards).toBe(1);
    await updateReview(
      {
        action: "start",
        id: crypto.randomUUID(),
        deckId: c.deck,
        deckRevision: 1,
      },
      database,
      now,
    );
    await updateReview(await reviewStep(database, "reveal"), database, now);
    await updateReview(
      await reviewStep(database, "rate", { q: 1 }),
      database,
      now,
    );
    let [s] = await database.select().from(schema.reviewSchedules);
    for (const q of [2, 5]) {
      await updateReview(
        {
          action: "correct",
          id: crypto.randomUUID(),
          eventId: s.lastEventId,
          scheduleRevision: s.revision,
          q,
        },
        database,
        now,
      );
      [s] = await database.select().from(schema.reviewSchedules);
    }
    const updated = JSON.parse(s.state);
    const due = new Date(updated.dueAt);
    let a = await readLearning(query, database, due);
    expect(a.counts.dueCards).toBe(1);
    expect(a.counts.overdueCards).toBe(0);
    expect(
      (await readLearning(query, database, new Date(due.getTime() + 1))).counts
        .overdueCards,
    ).toBe(1);
    expect(a.reviewTotals).toEqual({ grades: 1, corrections: 2, practice: 0 });
    expect(a.ratings).toEqual([{ rating: 5, total: 1 }]);
    expect(a.topics[0]).toMatchObject({
      tag: "access control",
      cardRatings: 1,
      difficult: 0,
    });
    await updateRecall(
      {
        action: "edit",
        id: c.id,
        revision: 1,
        deckId: c.deck,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Changed",
          answer: "Different",
          explanation: "",
          tags: ["changed"],
          provenance: [],
        },
      },
      database,
      now,
    );
    a = await readLearning(query, database, now);
    expect(a.topics[0].tag).toBe("access control");
    expect(JSON.stringify(a)).not.toContain("SECRET");
    expect(JSON.stringify(a)).not.toContain("PRIVATE PROMPT");
    await updateRecall(
      {
        action: "archive",
        id: c.deck,
        revision: 1,
        deckId: null,
        deckRevision: null,
      },
      database,
      now,
    );
    a = await readLearning(query, database, due);
    expect(a.counts.activeCards).toBe(0);
    expect(a.topics[0].cardRatings).toBe(1);
  } finally {
    client.close();
  }
});
it("separates authored-key answers, written self-assessment, saved drafts and abandoned attempts without copying responses", async () => {
  const { client, database } = await fixture();
  try {
    const id = crypto.randomUUID();
    await updateQuiz({ action: "starter", id }, database, now);
    await updateQuizAttempt(
      { action: "start", id: crypto.randomUUID(), quizId: id, quizRevision: 1 },
      database,
      now,
    );
    let a = await readLearning(query, database, now);
    expect(a.quizSession?.position).toBe(0);
    expect(a.answers.choiceAnswered).toBe(0);
    const q = starterQuiz.questions[0];
    if (q.kind !== "choice") throw Error();
    await updateQuizAttempt(
      await quizStep(database, "submit", {
        answer: {
          choiceId: q.choices.find((c) => c.id !== q.correctChoiceId)!.id,
          text: "",
        },
      }),
      database,
      now,
    );
    await updateQuizAttempt(await quizStep(database, "advance"), database, now);
    const answer = { choiceId: null, text: "PRIVATE WRITTEN RESPONSE" };
    await updateQuizAttempt(
      await quizStep(database, "save-answer", { answer }),
      database,
      now,
    );
    a = await readLearning(query, database, now);
    expect(a.answers.writtenSubmitted).toBe(0);
    await updateQuizAttempt(
      await quizStep(database, "submit", { answer }),
      database,
      now,
    );
    a = await readLearning(query, database, now);
    expect(a.answers.writtenSubmitted).toBe(1);
    expect(a.answers.needsWork).toBe(0);
    await updateQuizAttempt(
      await quizStep(database, "assess", { rating: "needs-work" }),
      database,
      now,
    );
    await updateQuizAttempt(await quizStep(database, "abandon"), database, now);
    a = await readLearning(query, database, now);
    expect(a.quizTotals).toEqual({
      attempts: 1,
      completed: 0,
      abandoned: 1,
      active: 0,
    });
    expect(a.answers).toMatchObject({
      choiceAnswered: 1,
      choiceCorrect: 0,
      writtenSubmitted: 1,
      needsWork: 1,
    });
    expect(
      a.topics.every(
        (t) =>
          t.choiceWrong === 1 && t.writtenAssessed === 1 && t.needsWork === 1,
      ),
    ).toBe(true);
    expect(a.topics.length).toBeGreaterThan(0);
    expect(JSON.stringify(a)).not.toContain(answer.text);
  } finally {
    client.close();
  }
});
it("clips completed session overlaps at both seven-day boundaries and does not add active timers or Academy-linked time", async () => {
  const { client, database } = await fixture();
  try {
    await database.insert(schema.sessions).values([
      {
        id: crypto.randomUUID(),
        startedAt: "2026-11-25T15:30:00.000Z",
        endedAt: "2026-11-25T16:30:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        startedAt: "2026-12-02T15:30:00.000Z",
        endedAt: "2026-12-02T16:30:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        startedAt: "2026-12-02T14:00:00.000Z",
        endedAt: null,
      },
    ]);
    const a = await readLearning(
      { ...query, day: "2026-12-01" },
      database,
      now,
    );
    expect(a.study).toEqual({ minutes: 60, sessions: 2 });
    expect(a.day).toBe("2026-12-01");
  } finally {
    client.close();
  }
});
it("paginates full deck metadata and freezes count-only v4 briefings without rewriting legacy snapshots or training data", async () => {
  const { client, database } = await fixture();
  try {
    for (let i = 0; i < 21; i++) await card(database);
    expect(
      (await readLearning({ ...query, page: 2 }, database, now)).decks,
    ).toHaveLength(1);
    const input = { action: "generate", day: query.day, timeZone: "UTC" };
    const b = await generateBriefing(input, database, now);
    const saved = (await readBriefings(query.day, 1, b.id, database)).view!
      .snapshot;
    expect(saved.version).toBe(4);
    if (saved.version !== 4) throw Error();
    expect(saved.learningCounts.newCards).toBe(21);
    expect(JSON.stringify(saved)).not.toContain("SECRET");
    const legacy = JSON.stringify({ ...saved, version: 3 });
    const legacyId = crypto.randomUUID();
    await database.insert(schema.dailyBriefings).values({
      id: legacyId,
      day: query.day,
      createdAt: now.toISOString(),
      archivedAt: now.toISOString(),
      snapshot: legacy,
    });
    await card(database);
    await generateBriefing(input, database, now);
    expect(
      (
        await database
          .select()
          .from(schema.dailyBriefings)
          .where(eq(schema.dailyBriefings.id, legacyId))
      )[0].snapshot,
    ).toBe(legacy);
    const original = (await readBriefings(query.day, 1, b.id, database)).view!
      .snapshot;
    if (original.version !== 4) throw Error();
    expect(original.learningCounts.newCards).toBe(21);
  } finally {
    client.close();
  }
});
it("paginates every frozen topic without truncating all-time denominators or counting multi-tags as extra global answers", async () => {
  const { client, database } = await fixture();
  try {
    for (let group = 0; group < 3; group++) {
      const id = crypto.randomUUID(),
        document = {
          ...starterQuiz,
          title: "Topic sample " + group,
          tags: Array.from(
            { length: 10 },
            (_, i) => "topic " + String(group * 10 + i).padStart(2, "0"),
          ),
        };
      await updateQuiz(
        { action: "create", id, document, reviewed: true },
        database,
        now,
      );
      await updateQuizAttempt(
        {
          action: "start",
          id: crypto.randomUUID(),
          quizId: id,
          quizRevision: 1,
        },
        database,
        now,
      );
      const first = document.questions[0];
      if (first.kind !== "choice") throw Error();
      await updateQuizAttempt(
        await quizStep(database, "submit", {
          answer: { choiceId: first.correctChoiceId, text: "" },
        }),
        database,
        now,
      );
      await updateQuizAttempt(
        await quizStep(database, "abandon"),
        database,
        now,
      );
    }
    const first = await readLearning(query, database, now),
      second = await readLearning({ ...query, topicPage: 2 }, database, now);
    expect(first.topicPagination).toEqual({
      page: 1,
      totalPages: 2,
      total: 30,
    });
    expect(first.topics).toHaveLength(20);
    expect(second.topics).toHaveLength(10);
    expect(second.topics[0].tag).toBe("topic 20");
    expect(first.answers.choiceAnswered).toBe(3);
    expect(first.topics.every((t) => t.choiceAnswered === 1)).toBe(true);
  } finally {
    client.close();
  }
});
