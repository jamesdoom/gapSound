import { createHash } from "node:crypto";
import { and, eq, desc, isNull, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  scenarioQuizzes as quizzes,
  scenarioQuizVersions as versions,
  scenarioQuizAttempts as attempts,
  scenarioQuizAnswers as answers,
  scenarioQuizEvents as events,
} from "../db/schema";
import {
  quizAction,
  quizDocument,
  quizQuery,
  quizAttemptAction,
  quizEventPayload,
  storedAnswer,
  quizGradingPolicy,
  type QuizDocument,
  type QuizQuestion,
} from "../lib/quizzes";
import { starterQuiz } from "../lib/quiz-starter";
import { RecallError } from "./recall";
type Reader = Pick<typeof db, "select">;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function stored<T>(value: string, parse: (v: unknown) => T): T {
  try {
    return parse(JSON.parse(value));
  } catch {
    throw new RecallError(
      "Stored quiz data is invalid. Saved content and attempts are preserved.",
      503,
    );
  }
}
async function findQuiz(database: Reader, id: string) {
  const [row] = await database.select().from(quizzes).where(eq(quizzes.id, id));
  if (!row) throw new RecallError("Quiz no longer exists.", 404);
  const { document, initialHash, searchText, ...metadata } = row;
  void initialHash;
  void searchText;
  return { ...metadata, document: stored(document, quizDocument.parse) };
}
export async function listQuizzes(input: unknown, database: typeof db = db) {
  const q = quizQuery.parse(input);
  return database.transaction(async (tx) => {
    const where = and(
      q.state === "all"
        ? undefined
        : q.state === "active"
          ? isNull(quizzes.archivedAt)
          : isNotNull(quizzes.archivedAt),
      q.query
        ? sql`instr(lower(${quizzes.searchText}),lower(${q.query}))>0`
        : undefined,
    );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(quizzes)
      .where(where);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select()
      .from(quizzes)
      .where(where)
      .orderBy(quizzes.id)
      .limit(20)
      .offset((page - 1) * 20);
    return {
      items: rows.map((r) => {
        const d = stored(r.document, quizDocument.parse);
        return {
          id: r.id,
          revision: r.revision,
          title: d.title,
          description: d.description,
          tags: d.tags,
          questions: d.questions.length,
          choiceQuestions: d.questions.filter((x) => x.kind === "choice")
            .length,
          archivedAt: r.archivedAt,
          updatedAt: r.updatedAt,
        };
      }),
      page,
      totalPages,
      total: count.total,
    };
  });
}
export async function readQuiz(id: string, page = 1, database: typeof db = db) {
  z.uuid().parse(id);
  z.number().int().min(1).max(25).parse(page);
  return database.transaction(async (tx) => {
    const quiz = await findQuiz(tx, id),
      totalPages = Math.ceil(quiz.revision / 20),
      currentPage = Math.min(page, totalPages);
    const history = await tx
      .select()
      .from(versions)
      .where(eq(versions.quizId, id))
      .orderBy(desc(versions.revision))
      .limit(20)
      .offset((currentPage - 1) * 20);
    return {
      quiz,
      history: history.map((v) => ({
        ...v,
        document: stored(v.document, quizDocument.parse),
      })),
      page: currentPage,
      totalPages,
    };
  });
}
export async function updateQuiz(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = quizAction.parse(input);
  return database.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(quizzes)
      .where(eq(quizzes.id, value.id));
    const isCreate = value.action === "create" || value.action === "starter";
    const document =
      value.action === "starter"
        ? starterQuiz
        : value.action === "create" || value.action === "edit"
          ? value.document
          : row
            ? stored(row.document, quizDocument.parse)
            : null;
    if (!document) throw new RecallError("Quiz no longer exists.", 404);
    if (isCreate && row) {
      if (row.initialHash === hash(document)) return { id: row.id };
      throw new RecallError(
        "Quiz identifier already used with different initial content.",
      );
    }
    if (
      !isCreate &&
      (!row || !("revision" in value) || row.revision !== value.revision)
    )
      throw new RecallError(
        "Quiz changed in another view. Your editor draft is preserved; explicitly load the latest quiz.",
      );
    if (value.action === "edit" && row?.archivedAt)
      throw new RecallError("Restore this quiz before editing.");
    if (
      (value.action === "archive" && row?.archivedAt) ||
      (value.action === "restore" && !row?.archivedAt)
    )
      throw new RecallError("Archive state changed. Reload the quiz.");
    const serialized = JSON.stringify(document);
    if (Buffer.byteLength(serialized) > 24000)
      throw new RecallError(
        "Quiz exceeds 24,000 UTF-8 bytes. Shorten the content or use fewer questions.",
        400,
      );
    const [historyCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(versions);
    if (historyCount.total >= 10000 || (row?.revision ?? 0) >= 500)
      throw new RecallError(
        "Quiz history capacity reached (500 versions per quiz / 10,000 total). History is retained.",
        429,
      );
    if (isCreate) {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(quizzes);
      if (count.total >= 1000)
        throw new RecallError(
          "Quiz limit reached (1,000, including archived).",
          429,
        );
    }
    const timestamp = now.toISOString(),
      saved = {
        id: value.id,
        revision: (row?.revision ?? 0) + 1,
        document: serialized,
        searchText: [
          document.title,
          document.description,
          ...document.tags,
          ...document.questions.map((q) => q.prompt),
        ].join(" "),
        initialHash: row?.initialHash ?? hash(document),
        createdAt: row?.createdAt ?? timestamp,
        updatedAt: timestamp,
        archivedAt:
          value.action === "archive"
            ? timestamp
            : value.action === "restore"
              ? null
              : (row?.archivedAt ?? null),
      };
    if (row)
      await tx
        .update(quizzes)
        .set(saved)
        .where(
          and(eq(quizzes.id, value.id), eq(quizzes.revision, row.revision)),
        );
    else await tx.insert(quizzes).values(saved);
    await tx.insert(versions).values({
      quizId: value.id,
      revision: saved.revision,
      document: serialized,
      archivedAt: saved.archivedAt,
      savedAt: timestamp,
    });
    return { id: value.id };
  });
}
async function attemptContext(database: Reader, id: string) {
  const [attempt] = await database
    .select()
    .from(attempts)
    .where(eq(attempts.id, id));
  if (!attempt) throw new RecallError("Saved attempt no longer exists.", 404);
  if (attempt.policy !== quizGradingPolicy)
    throw new RecallError(
      "Saved grading policy is unavailable; attempt preserved.",
      503,
    );
  const [version] = await database
    .select()
    .from(versions)
    .where(
      and(
        eq(versions.quizId, attempt.quizId),
        eq(versions.revision, attempt.quizRevision),
      ),
    );
  if (!version)
    throw new RecallError("Frozen quiz version is unavailable.", 503);
  const document = stored(version.document, quizDocument.parse);
  if (
    attempt.position > document.questions.length ||
    (attempt.status === "active" &&
      attempt.position >= document.questions.length)
  )
    throw new RecallError("Saved quiz position is invalid.", 503);
  const rows = await database
    .select()
    .from(answers)
    .where(eq(answers.attemptId, id))
    .orderBy(answers.ordinal);
  const saved = rows.map((r) => ({
    ordinal: r.ordinal,
    ...stored(r.snapshot, storedAnswer.parse),
  }));
  if (saved.some((r) => r.ordinal >= document.questions.length))
    throw new RecallError("Saved answer position is invalid.", 503);
  const currentQuiz = await findQuiz(database, attempt.quizId);
  return {
    attempt,
    document,
    saved,
    sourceChanged:
      currentQuiz.revision !== attempt.quizRevision || !!currentQuiz.archivedAt,
  };
}
function score(
  document: QuizDocument,
  saved: Awaited<ReturnType<typeof attemptContext>>["saved"],
) {
  const choice = {
    correct: 0,
    answered: 0,
    total: document.questions.filter((q) => q.kind === "choice").length,
    skipped: 0,
  };
  const written = {
    submitted: 0,
    total: document.questions.filter((q) => q.kind !== "choice").length,
    selfAssessed: 0,
    needsWork: 0,
    partial: 0,
    confident: 0,
  };
  for (const a of saved) {
    const q = document.questions[a.ordinal];
    if (q.kind === "choice") {
      if (a.status === "skipped") choice.skipped++;
      if (a.status === "submitted") {
        choice.answered++;
        if (a.correct === true) choice.correct++;
      }
    } else {
      if (a.status === "submitted" || a.status === "assessed")
        written.submitted++;
      if (a.status === "assessed") {
        written.selfAssessed++;
        if (a.selfRating === "needs-work") written.needsWork++;
        if (a.selfRating === "partial") written.partial++;
        if (a.selfRating === "confident") written.confident++;
      }
    }
  }
  return { choice, written };
}
function projectedQuestion(q: QuizQuestion, feedback: boolean) {
  return {
    id: q.id,
    kind: q.kind,
    prompt: q.prompt,
    code: q.kind === "code-review" ? q.code : "",
    guide: feedback ? q.guide : null,
    choices:
      q.kind === "choice"
        ? q.choices.map((c) => ({
            id: c.id,
            text: c.text,
            explanation: feedback ? c.explanation : null,
          }))
        : [],
    correctChoiceId: feedback && q.kind === "choice" ? q.correctChoiceId : null,
  };
}
async function viewAttempt(database: Reader, id: string) {
  const c = await attemptContext(database, id);
  const current =
    c.attempt.status === "active"
      ? c.document.questions[c.attempt.position]
      : null;
  const answer = c.saved.find((a) => a.ordinal === c.attempt.position) ?? null;
  const feedback =
    answer?.status === "submitted" || answer?.status === "assessed";
  return {
    id: c.attempt.id,
    quizId: c.attempt.quizId,
    quizRevision: c.attempt.quizRevision,
    revision: c.attempt.revision,
    position: c.attempt.position,
    status: c.attempt.status,
    policy: c.attempt.policy,
    createdAt: c.attempt.createdAt,
    updatedAt: c.attempt.updatedAt,
    title: c.document.title,
    total: c.document.questions.length,
    references: c.document.references,
    sourceChanged: c.sourceChanged,
    score: score(c.document, c.saved),
    current: current
      ? { question: projectedQuestion(current, feedback), answer }
      : null,
  };
}
export async function readQuizAttempts(
  input: { page?: number; attemptId?: string; eventPage?: number } = {},
  database: typeof db = db,
) {
  const q = z
    .object({
      page: z.number().int().min(1).max(50).default(1),
      attemptId: z.uuid().optional(),
      eventPage: z.number().int().min(1).max(2500).default(1),
    })
    .parse(input);
  return database.transaction(async (tx) => {
    const [activeRow] = await tx
      .select({ id: attempts.id })
      .from(attempts)
      .where(eq(attempts.status, "active"));
    const active = activeRow ? await viewAttempt(tx, activeRow.id) : null;
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(attempts);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select({
        id: attempts.id,
        quizId: attempts.quizId,
        quizRevision: attempts.quizRevision,
        revision: attempts.revision,
        status: attempts.status,
        createdAt: attempts.createdAt,
        updatedAt: attempts.updatedAt,
      })
      .from(attempts)
      .orderBy(desc(attempts.seq))
      .limit(20)
      .offset((page - 1) * 20);
    let detail = null;
    if (q.attemptId) {
      const c = await attemptContext(tx, q.attemptId);
      const [e] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(events)
        .where(eq(events.attemptId, q.attemptId));
      const pages = Math.max(1, Math.ceil(e.total / 20)),
        eventPage = Math.min(q.eventPage, pages);
      const eventRows = await tx
        .select()
        .from(events)
        .where(eq(events.attemptId, q.attemptId))
        .orderBy(desc(events.seq))
        .limit(20)
        .offset((eventPage - 1) * 20);
      detail = {
        attempt: await viewAttempt(tx, q.attemptId),
        questions: c.document.questions.map((question, ordinal) => {
          const answer = c.saved.find((a) => a.ordinal === ordinal) ?? null;
          return {
            ordinal,
            question: projectedQuestion(
              question,
              answer?.status === "submitted" || answer?.status === "assessed",
            ),
            answer,
          };
        }),
        events: {
          items: eventRows.map(({ requestHash, payload, ...metadata }) => {
            void requestHash;
            return {
              ...metadata,
              payload: stored(payload, quizEventPayload.parse),
            };
          }),
          page: eventPage,
          totalPages: pages,
          total: e.total,
        },
      };
    }
    const result = {
      active,
      history: { items: rows, page, totalPages, total: count.total },
      detail,
    };
    if (Buffer.byteLength(JSON.stringify(result)) > 1048576)
      throw new RecallError(
        "Quiz history response exceeds 1 MiB; use another event page.",
        503,
      );
    return result;
  });
}
export async function updateQuizAttempt(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = quizAttemptAction.parse(input),
    requestHash = hash(value),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    if (value.action === "start") {
      const [existing] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, value.id));
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new RecallError(
            "Attempt identifier already used for different input.",
          );
        return { id: existing.id };
      }
    } else {
      const [existing] = await tx
        .select()
        .from(events)
        .where(eq(events.id, value.id));
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new RecallError(
            "Quiz action identifier already used for different input. Reload saved progress.",
          );
        return { id: existing.attemptId };
      }
    }
    const [eventCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(events);
    if (eventCount.total >= 50000)
      throw new RecallError(
        "Quiz event history limit reached; saved attempts are retained.",
        429,
      );
    if (value.action === "start") {
      const quiz = await findQuiz(tx, value.quizId);
      if (quiz.archivedAt || quiz.revision !== value.quizRevision)
        throw new RecallError(
          "Quiz changed or is archived. Reload before starting a fresh attempt.",
        );
      const [active] = await tx
        .select({ id: attempts.id })
        .from(attempts)
        .where(eq(attempts.status, "active"));
      if (active)
        throw new RecallError("Resume or end the active quiz attempt first.");
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(attempts);
      if (count.total >= 1000 || eventCount.total > 49900)
        throw new RecallError(
          "Quiz attempt/event capacity reached. Existing attempts are retained.",
          429,
        );
      await tx.insert(attempts).values({
        id: value.id,
        quizId: value.quizId,
        quizRevision: value.quizRevision,
        policy: quizGradingPolicy,
        revision: 1,
        position: 0,
        status: "active",
        requestHash,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      return { id: value.id };
    }
    const c = await attemptContext(tx, value.attemptId);
    if (
      c.attempt.status !== "active" ||
      c.attempt.revision !== value.revision ||
      c.attempt.position !== value.ordinal
    )
      throw new RecallError(
        "Quiz attempt changed. Local edits are preserved; reload saved progress before acting.",
      );
    const question = c.document.questions[c.attempt.position],
      before = c.saved.find((a) => a.ordinal === value.ordinal) ?? null;
    let prior: ReturnType<typeof storedAnswer.parse> | null = null;
    if (before) {
      const { ordinal, ...snapshot } = before;
      void ordinal;
      prior = storedAnswer.parse(snapshot);
    }
    let after = prior,
      position = c.attempt.position,
      status = c.attempt.status;
    if (value.action === "save-answer" || value.action === "submit") {
      if (prior && prior.status !== "draft")
        throw new RecallError(
          "Submitted or skipped answers are immutable. Start a new attempt to answer again.",
        );
      if (
        value.action === "save-answer" &&
        (c.attempt.revision >= 140 || eventCount.total >= 49900)
      )
        throw new RecallError(
          "Draft-save capacity reached; remaining space is reserved for submitting, assessing or ending this attempt.",
          429,
        );
      if (Buffer.byteLength(JSON.stringify(value.answer)) > 8000)
        throw new RecallError(
          "Answer exceeds 8,000 UTF-8 bytes; shorten the response.",
          400,
        );
      if (question.kind === "choice") {
        if (
          value.answer.text !== "" ||
          (value.answer.choiceId !== null &&
            !question.choices.some((x) => x.id === value.answer.choiceId)) ||
          (value.action === "submit" && value.answer.choiceId === null)
        )
          throw new RecallError(
            "Choose a listed answer for this frozen question.",
            400,
          );
      } else if (
        value.answer.choiceId !== null ||
        (value.action === "submit" && !value.answer.text.trim())
      )
        throw new RecallError(
          "Write a nonempty response; written answers are not automatically graded.",
          400,
        );
      after = storedAnswer.parse({
        answer: value.answer,
        status: value.action === "submit" ? "submitted" : "draft",
        correct:
          value.action === "submit" && question.kind === "choice"
            ? value.answer.choiceId === question.correctChoiceId
            : null,
        selfRating: null,
        updatedAt: timestamp,
        submittedAt: value.action === "submit" ? timestamp : null,
        assessedAt: null,
      });
    } else if (value.action === "assess") {
      if (question.kind === "choice" || prior?.status !== "submitted")
        throw new RecallError(
          "Submit a written answer and read its guide before self-assessing.",
        );
      after = {
        ...prior,
        status: "assessed",
        selfRating: value.rating,
        assessedAt: timestamp,
        updatedAt: timestamp,
      };
    } else if (value.action === "advance") {
      if (
        !prior ||
        (question.kind === "choice"
          ? prior.status !== "submitted"
          : prior.status !== "assessed")
      )
        throw new RecallError(
          "Submit this answer and complete any required self-assessment before advancing.",
        );
      position++;
    } else if (value.action === "skip") {
      if (prior && prior.status !== "draft")
        throw new RecallError(
          "A submitted answer cannot be changed to skipped. Advance normally.",
        );
      after = storedAnswer.parse({
        answer: prior?.answer ?? { choiceId: null, text: "" },
        status: "skipped",
        correct: null,
        selfRating: null,
        updatedAt: timestamp,
        submittedAt: null,
        assessedAt: null,
      });
      position++;
    } else if (value.action === "abandon") {
      status = "abandoned";
    }
    const payload = JSON.stringify(
      quizEventPayload.parse({ before: prior, after }),
    );
    if (Buffer.byteLength(payload) > 24576)
      throw new RecallError("Quiz action exceeds its history byte limit.", 400);
    await tx.insert(events).values({
      id: value.id,
      attemptId: value.attemptId,
      ordinal: value.ordinal,
      kind: value.action,
      payload,
      requestHash,
      createdAt: timestamp,
    });
    if (after !== prior && after) {
      const snapshot = JSON.stringify(after);
      if (before)
        await tx
          .update(answers)
          .set({ snapshot })
          .where(
            and(
              eq(answers.attemptId, value.attemptId),
              eq(answers.ordinal, value.ordinal),
            ),
          );
      else
        await tx.insert(answers).values({
          attemptId: value.attemptId,
          ordinal: value.ordinal,
          snapshot,
        });
    }
    if (position >= c.document.questions.length) status = "completed";
    await tx
      .update(attempts)
      .set({
        revision: c.attempt.revision + 1,
        position,
        status,
        updatedAt: timestamp,
      })
      .where(
        and(
          eq(attempts.id, value.attemptId),
          eq(attempts.revision, value.revision),
        ),
      );
    return { id: value.attemptId };
  });
}
