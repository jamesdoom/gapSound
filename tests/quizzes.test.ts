import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import {
  updateQuiz,
  readQuiz,
  listQuizzes,
  updateQuizAttempt,
  readQuizAttempts,
} from "../src/services/quizzes";
import { starterQuiz } from "../src/lib/quiz-starter";
import { quizAction, quizAttemptAction } from "../src/lib/quizzes";
const now = new Date("2026-12-02T19:00:00Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    id = crypto.randomUUID();
  await updateQuiz({ action: "starter", id }, database, now);
  return { client, database, id };
}
const start = (quizId: string) => ({
  action: "start",
  id: crypto.randomUUID(),
  quizId,
  quizRevision: 1,
});
async function step(
  database: typeof import("../src/db").db,
  action: string,
  extra: Record<string, unknown> = {},
) {
  const active = (await readQuizAttempts({}, database)).active!;
  return {
    action,
    id: crypto.randomUUID(),
    attemptId: active.id,
    revision: active.revision,
    ordinal: active.position,
    ...extra,
  };
}
const answer = (choiceId: string | null, text = "") => ({
  answer: { choiceId, text },
});
afterEach(() => vi.unstubAllGlobals());
it("versions reviewed quiz content, retries creation exactly and archives/restores without rewriting attempts", async () => {
  const { client, database, id } = await fixture();
  try {
    await updateQuiz({ action: "starter", id }, database, now);
    const edited = {
      ...structuredClone(starterQuiz),
      title: "Corrected original quiz",
    };
    await updateQuiz(
      { action: "edit", id, revision: 1, document: edited, reviewed: true },
      database,
      now,
    );
    await expect(
      updateQuiz(
        { action: "edit", id, revision: 1, document: edited, reviewed: true },
        database,
        now,
      ),
    ).rejects.toThrow("Quiz changed");
    let record = await readQuiz(id, 1, database);
    expect(record.history.map((v) => v.document.title)).toEqual([
      edited.title,
      starterQuiz.title,
    ]);
    await updateQuiz({ action: "archive", id, revision: 2 }, database, now);
    await expect(
      updateQuiz(
        { action: "edit", id, revision: 3, document: edited, reviewed: true },
        database,
        now,
      ),
    ).rejects.toThrow("Restore");
    await updateQuiz({ action: "restore", id, revision: 3 }, database, now);
    record = await readQuiz(id, 1, database);
    expect(record.history).toHaveLength(4);
    expect((await listQuizzes({ query: "Corrected" }, database)).total).toBe(1);
    expect(
      quizAction.safeParse({
        action: "create",
        id: crypto.randomUUID(),
        document: starterQuiz,
        reviewed: false,
      }).success,
    ).toBe(false);
    await expect(
      updateQuiz(
        {
          action: "create",
          id,
          document: { ...starterQuiz, title: "Different" },
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow("identifier already used");
  } finally {
    client.close();
  }
});
it("keeps keys/guides hidden until submit, grades only the frozen selected choice and rejects duplicate/stale overwrites", async () => {
  const { client, database, id } = await fixture();
  try {
    const input = start(id);
    await updateQuizAttempt(input, database, now);
    await updateQuizAttempt(input, database, now);
    let active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.question.correctChoiceId).toBeNull();
    expect(active.current?.question.guide).toBeNull();
    expect(
      active.current?.question.choices.every((c) => c.explanation === null),
    ).toBe(true);
    const wrong = starterQuiz.questions[0];
    if (wrong.kind !== "choice") throw Error("Missing choice fixture");
    await updateQuizAttempt(
      await step(database, "save-answer", answer(wrong.choices[1].id)),
      database,
      now,
    );
    active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.answer).toMatchObject({
      status: "draft",
      correct: null,
    });
    expect(active.score.choice.answered).toBe(0);
    const submit = await step(database, "submit", answer(wrong.choices[1].id));
    await updateQuizAttempt(submit, database, now);
    await updateQuizAttempt(submit, database, now);
    active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.answer?.correct).toBe(false);
    expect(active.current?.question.choices.every((c) => !!c.explanation)).toBe(
      true,
    );
    expect(active.current?.question.correctChoiceId).toBe(
      wrong.correctChoiceId,
    );
    expect(active.score.choice).toEqual({
      correct: 0,
      answered: 1,
      total: 1,
      skipped: 0,
    });
    await expect(
      updateQuizAttempt({ ...submit, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("attempt changed");
    await expect(
      updateQuizAttempt(
        { ...submit, ...answer(wrong.correctChoiceId) },
        database,
        now,
      ),
    ).rejects.toThrow("identifier already used");
    await expect(
      updateQuizAttempt(
        await step(database, "save-answer", answer(wrong.correctChoiceId)),
        database,
        now,
      ),
    ).rejects.toThrow("immutable");
    await updateQuizAttempt(await step(database, "advance"), database, now);
    expect((await readQuizAttempts({}, database)).active?.position).toBe(1);
  } finally {
    client.close();
  }
});
it("persists written drafts and final responses, reveals guides before self-assessment and keeps subjective ratings outside key scores", async () => {
  const { client, database, id } = await fixture();
  try {
    const input = start(id);
    await updateQuizAttempt(input, database, now);
    await updateQuizAttempt(await step(database, "skip"), database, now);
    await expect(
      updateQuizAttempt(
        await step(database, "assess", { rating: "confident" }),
        database,
        now,
      ),
    ).rejects.toThrow("Submit a written");
    const text = "Original written response <script>inert</script>";
    await updateQuizAttempt(
      await step(database, "save-answer", answer(null, text)),
      database,
      now,
    );
    let active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.answer?.answer.text).toBe(text);
    expect(active.current?.question.guide).toBeNull();
    await updateQuizAttempt(
      await step(database, "submit", answer(null, text)),
      database,
      now,
    );
    active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.question.guide).toBeTruthy();
    expect(active.current?.answer?.correct).toBeNull();
    await expect(
      updateQuizAttempt(await step(database, "advance"), database, now),
    ).rejects.toThrow("self-assessment");
    const assess = await step(database, "assess", { rating: "partial" });
    await updateQuizAttempt(assess, database, now);
    await updateQuizAttempt(assess, database, now);
    active = (await readQuizAttempts({}, database)).active!;
    expect(active.score.written).toMatchObject({
      submitted: 1,
      selfAssessed: 1,
      partial: 1,
    });
    expect(active.score.choice).toMatchObject({
      correct: 0,
      answered: 0,
      total: 1,
      skipped: 1,
    });
    await updateQuizAttempt(await step(database, "advance"), database, now);
    await updateQuizAttempt(await step(database, "skip"), database, now);
    await updateQuizAttempt(await step(database, "skip"), database, now);
    const detail = await readQuizAttempts({ attemptId: input.id }, database);
    expect(detail.active).toBeNull();
    expect(detail.detail?.attempt.status).toBe("completed");
    expect(detail.detail?.questions[1].answer?.answer.text).toBe(text);
    expect(detail.detail?.questions[3].question.guide).toBeNull();
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(await database.select().from(schema.reviewSchedules)).toHaveLength(
      0,
    );
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
  } finally {
    client.close();
  }
});
it("continues with immutable original keys after quiz edits/archive and retains abandoned answers", async () => {
  const { client, database, id } = await fixture();
  try {
    const input = start(id);
    await updateQuizAttempt(input, database, now);
    const updated = structuredClone(starterQuiz),
      first = updated.questions[0];
    if (first.kind !== "choice") throw Error("Missing choice");
    const original = first.correctChoiceId;
    first.correctChoiceId = first.choices[1].id;
    first.guide = "Later guide must not replace the frozen original";
    await updateQuiz(
      { action: "edit", id, revision: 1, document: updated, reviewed: true },
      database,
      now,
    );
    await updateQuiz({ action: "archive", id, revision: 2 }, database, now);
    expect((await readQuizAttempts({}, database)).active?.sourceChanged).toBe(
      true,
    );
    await updateQuizAttempt(
      await step(database, "submit", answer(original)),
      database,
      now,
    );
    let active = (await readQuizAttempts({}, database)).active!;
    expect(active.current?.answer?.correct).toBe(true);
    expect(active.current?.question.guide).not.toContain("Later guide");
    await updateQuizAttempt(await step(database, "abandon"), database, now);
    const detail = await readQuizAttempts({ attemptId: input.id }, database);
    expect(detail.detail?.attempt).toMatchObject({
      status: "abandoned",
      quizRevision: 1,
    });
    expect(detail.detail?.attempt.score.choice.correct).toBe(1);
    await expect(
      updateQuizAttempt({ ...start(id), quizRevision: 3 }, database, now),
    ).rejects.toThrow("archived");
    active = detail.detail!.attempt;
    expect(active.current).toBeNull();
  } finally {
    client.close();
  }
});
it("rolls back answer/event/progress and authored history failures atomically, with stable sequence order across backward clocks", async () => {
  const { client, database, id } = await fixture();
  try {
    const input = start(id);
    await updateQuizAttempt(input, database, now);
    await client.execute(
      "CREATE TRIGGER fail_answer BEFORE INSERT ON recall_quiz_answers BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateQuizAttempt(
        await step(database, "save-answer", answer(null)),
        database,
        now,
      ),
    ).rejects.toThrow();
    expect(
      await database.select().from(schema.scenarioQuizEvents),
    ).toHaveLength(0);
    expect((await readQuizAttempts({}, database)).active?.revision).toBe(1);
    await client.execute("DROP TRIGGER fail_answer");
    const q = starterQuiz.questions[0];
    if (q.kind !== "choice") throw Error("Missing choice");
    await updateQuizAttempt(
      await step(database, "save-answer", answer(q.correctChoiceId)),
      database,
      now,
    );
    await client.execute(
      "CREATE TRIGGER fail_progress BEFORE UPDATE ON recall_quiz_attempts BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateQuizAttempt(
        await step(database, "submit", answer(q.correctChoiceId)),
        database,
        now,
      ),
    ).rejects.toThrow();
    expect(
      (await readQuizAttempts({}, database)).active?.current?.answer?.status,
    ).toBe("draft");
    expect(
      await database.select().from(schema.scenarioQuizEvents),
    ).toHaveLength(1);
    await client.execute("DROP TRIGGER fail_progress");
    await updateQuizAttempt(
      await step(database, "submit", answer(q.correctChoiceId)),
      database,
      new Date(now.getTime() - 60000),
    );
    const detail = await readQuizAttempts({ attemptId: input.id }, database);
    expect(detail.detail?.events.items.map((e) => e.kind)).toEqual([
      "submit",
      "save-answer",
    ]);
    await client.execute(
      "CREATE TRIGGER fail_quiz_history BEFORE INSERT ON recall_quiz_versions BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateQuiz(
        {
          action: "edit",
          id,
          revision: 1,
          document: { ...starterQuiz, title: "Must roll back" },
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect((await readQuiz(id, 1, database)).quiz.revision).toBe(1);
  } finally {
    client.close();
  }
});
it("validates choice keys/explanations, strict overrides, safe references, document bytes and answer-kind/UTF-8 boundaries without fetching", async () => {
  const { client, database, id } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const invalid = structuredClone(starterQuiz),
      q = invalid.questions[0];
    if (q.kind !== "choice") throw Error("Missing choice");
    q.correctChoiceId = crypto.randomUUID();
    await expect(
      updateQuiz(
        {
          action: "create",
          id: crypto.randomUUID(),
          document: invalid,
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect(
      quizAction.safeParse({
        action: "create",
        id: crypto.randomUUID(),
        document: { ...starterQuiz, references: ["javascript:alert(1)"] },
        reviewed: true,
      }).success,
    ).toBe(false);
    expect(
      quizAttemptAction.safeParse({ ...start(id), score: 100 }).success,
    ).toBe(false);
    const big = {
      ...starterQuiz,
      questions: Array.from({ length: 4 }, () => ({
        id: crypto.randomUUID(),
        kind: "code-review",
        prompt: "Synthetic code question",
        guide: "g".repeat(2000),
        code: "c".repeat(4000),
      })),
    };
    await expect(
      updateQuiz(
        {
          action: "create",
          id: crypto.randomUUID(),
          document: big,
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow("24,000");
    await updateQuizAttempt(start(id), database, now);
    await expect(
      updateQuizAttempt(
        await step(database, "submit", answer(crypto.randomUUID())),
        database,
        now,
      ),
    ).rejects.toThrow("listed");
    await updateQuizAttempt(await step(database, "skip"), database, now);
    await expect(
      updateQuizAttempt(
        await step(database, "submit", answer(null, "😀".repeat(2000))),
        database,
        now,
      ),
    ).rejects.toThrow("8,000");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("reserves attempt revisions and event headroom for finishing, and caps retained attempts", async () => {
  const { client, database, id } = await fixture();
  try {
    const old = start(id);
    await updateQuizAttempt(old, database, now);
    await updateQuizAttempt(await step(database, "abandon"), database, now);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<49899) INSERT INTO recall_quiz_events(id,attempt_id,ordinal,kind,payload,request_hash,created_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,0,'abandon','{\"before\":null,\"after\":null}',?,? FROM n",
      args: [old.id, "0".repeat(64), now.toISOString()],
    });
    await updateQuizAttempt(start(id), database, now);
    await expect(
      updateQuizAttempt(
        await step(database, "save-answer", answer(null)),
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    const q = starterQuiz.questions[0];
    if (q.kind !== "choice") throw Error("Missing choice");
    await updateQuizAttempt(
      await step(database, "submit", answer(q.correctChoiceId)),
      database,
      now,
    );
    await updateQuizAttempt(await step(database, "advance"), database, now);
    for (let i = 0; i < 3; i++) {
      await updateQuizAttempt(
        await step(database, "submit", answer(null, "Manual response")),
        database,
        now,
      );
      await updateQuizAttempt(
        await step(database, "assess", { rating: "needs-work" }),
        database,
        now,
      );
      await updateQuizAttempt(await step(database, "advance"), database, now);
    }
    expect((await readQuizAttempts({}, database)).active).toBeNull();
  } finally {
    client.close();
  }
  const other = await fixture();
  try {
    await other.client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1000) INSERT INTO recall_quiz_attempts(id,quiz_id,quiz_revision,policy,revision,position,status,request_hash,created_at,updated_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,1,'authored-key-v1',1,4,'completed',?,?,? FROM n",
      args: [other.id, "0".repeat(64), now.toISOString(), now.toISOString()],
    });
    await expect(
      updateQuizAttempt(start(other.id), other.database, now),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      (await readQuizAttempts({ page: 50 }, other.database)).history.items,
    ).toHaveLength(20);
  } finally {
    other.client.close();
  }
  const last = await fixture();
  try {
    await updateQuizAttempt(start(last.id), last.database, now);
    for (let i = 0; i < 139; i++)
      await updateQuizAttempt(
        await step(last.database, "save-answer", answer(null)),
        last.database,
        now,
      );
    await expect(
      updateQuizAttempt(
        await step(last.database, "save-answer", answer(null)),
        last.database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    const q = starterQuiz.questions[0];
    if (q.kind !== "choice") throw Error("Missing choice");
    await updateQuizAttempt(
      await step(last.database, "submit", answer(q.correctChoiceId)),
      last.database,
      now,
    );
    expect(
      (await readQuizAttempts({}, last.database)).active?.current?.answer
        ?.correct,
    ).toBe(true);
  } finally {
    last.client.close();
  }
});
it("paginates quiz metadata and version history while preserving record/version caps", async () => {
  const { client, database, id } = await fixture();
  try {
    const document = JSON.stringify(starterQuiz);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<999) INSERT INTO recall_quizzes(id,revision,document,search_text,created_at,updated_at,initial_hash) SELECT printf('00000000-0000-4000-8000-%012x',x),1,?,'Synthetic capacity',?,?,? FROM n",
      args: [document, now.toISOString(), now.toISOString(), "0".repeat(64)],
    });
    expect((await listQuizzes({ page: 50 }, database)).items).toHaveLength(20);
    await expect(
      updateQuiz({ action: "starter", id: crypto.randomUUID() }, database, now),
    ).rejects.toMatchObject({ status: 429 });
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(2) UNION ALL SELECT x+1 FROM n WHERE x<500) INSERT INTO recall_quiz_versions(quiz_id,revision,document,saved_at) SELECT ?,x,?,? FROM n",
      args: [id, document, now.toISOString()],
    });
    await database
      .update(schema.scenarioQuizzes)
      .set({ revision: 500 })
      .where(eq(schema.scenarioQuizzes.id, id));
    expect((await readQuiz(id, 25, database)).history).toHaveLength(20);
    await expect(
      updateQuiz({ action: "archive", id, revision: 500 }, database, now),
    ).rejects.toMatchObject({ status: 429 });
  } finally {
    client.close();
  }
});
