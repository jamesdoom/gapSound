import { createHash } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import {
  sentinelCases as cases,
  sentinelActions as actions,
} from "../db/schema";
import {
  sentinelAction,
  sentinelAnswers,
  sentinelScenario,
  sentinelResult,
  sentinelQuery,
  sentinelPolicy,
  type SentinelScenario,
} from "../lib/sentinel";
import { sentinelCatalog } from "../lib/sentinel-scenarios";
export class SentinelError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
function parse<T>(raw: string, decode: (value: unknown) => T): T {
  try {
    return decode(JSON.parse(raw));
  } catch {
    throw new SentinelError(
      "Saved Sentinel data is invalid. Existing cases are preserved.",
      503,
    );
  }
}
function bounded(value: unknown, limit: number) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > limit)
    throw new SentinelError("Sentinel content exceeds its storage bound.", 400);
  return text;
}
function checkAnswers(s: SentinelScenario, answers: Record<string, string>) {
  for (const [id, choice] of Object.entries(answers)) {
    const q = s.questions.find((q) => q.id === id);
    if (!q?.choices.some((c) => c.id === choice))
      throw new SentinelError(
        "Choose only answers from the frozen scenario.",
        400,
      );
  }
}
function grade(scenario: SentinelScenario, answers: Record<string, string>) {
  const items = scenario.questions.map((q) => {
    const selected = q.choices.find((c) => c.id === answers[q.id])!,
      correct = q.choices.find((c) => c.id === q.correctChoiceId)!;
    return {
      questionId: q.id,
      selectedChoiceId: selected.id,
      correctChoiceId: correct.id,
      correct: selected.id === correct.id,
      evidenceIds: q.evidenceIds,
      explanation: `Your choice: ${selected.explanation}\nAuthored answer: ${correct.text} ${correct.explanation}`,
    };
  });
  return sentinelResult.parse({
    policy: sentinelPolicy,
    correct: items.filter((i) => i.correct).length,
    total: items.length,
    summary: scenario.groundTruth,
    items,
  });
}
function decoded(row: typeof cases.$inferSelect) {
  const scenario = parse(row.snapshot, sentinelScenario.parse),
    answers = parse(row.answers, sentinelAnswers.parse),
    result = row.result ? parse(row.result, sentinelResult.parse) : null;
  if (
    createHash("sha256").update(row.snapshot).digest("hex") !==
      row.snapshotHash ||
    scenario.id !== row.scenarioId ||
    scenario.version !== row.scenarioVersion ||
    (row.status === "completed") !== !!result
  )
    throw new SentinelError(
      "Saved Sentinel identity is invalid. History is preserved.",
      503,
    );
  try {
    checkAnswers(scenario, answers);
  } catch {
    throw new SentinelError(
      "Saved Sentinel answers are invalid. History is preserved.",
      503,
    );
  }
  if (
    result &&
    (scenario.questions.some((q) => !answers[q.id]) ||
      JSON.stringify(result) !== JSON.stringify(grade(scenario, answers)))
  )
    throw new SentinelError(
      "Saved Sentinel result does not match its frozen evidence. History is preserved.",
      503,
    );
  return { scenario, answers, result };
}
function project(row: typeof cases.$inferSelect) {
  const { scenario, answers, result } = decoded(row);
  const {
    snapshot: ignored,
    answers: ignoredAnswers,
    result: ignoredResult,
    ...metadata
  } = row;
  void ignored;
  void ignoredAnswers;
  void ignoredResult;
  return {
    ...metadata,
    scenario: {
      id: scenario.id,
      version: scenario.version,
      policy: scenario.policy,
      title: scenario.title,
      difficulty: scenario.difficulty,
      description: scenario.description,
      objectives: scenario.objectives,
      scope: scenario.scope,
      evidence: scenario.evidence,
      questions: scenario.questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        choices: q.choices.map((c) => ({
          id: c.id,
          text: c.text,
          ...(result ? { explanation: c.explanation } : {}),
        })),
      })),
    },
    answers,
    result,
  };
}
export async function readSentinel(input: unknown, database: typeof db = db) {
  const query = sentinelQuery.parse(input);
  return database.transaction(async (tx) => {
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(cases);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(query.page, totalPages);
    const history = await tx
      .select({
        id: cases.id,
        title: sql<string>`json_extract(${cases.snapshot},'$.title')`,
        scenarioVersion: cases.scenarioVersion,
        status: cases.status,
        createdAt: cases.createdAt,
        updatedAt: cases.updatedAt,
        correct: sql<number | null>`json_extract(${cases.result},'$.correct')`,
        total: sql<number | null>`json_extract(${cases.result},'$.total')`,
      })
      .from(cases)
      .orderBy(desc(cases.seq))
      .limit(20)
      .offset((page - 1) * 20);
    const [active] = await tx
      .select({ id: cases.id })
      .from(cases)
      .where(eq(cases.status, "active"))
      .limit(1);
    const id = query.id ?? active?.id;
    const [row] = id
      ? await tx.select().from(cases).where(eq(cases.id, id)).limit(1)
      : [];
    if (id && !row)
      throw new SentinelError("Sentinel case no longer exists.", 404);
    const attempts = await tx
      .select({
        scenarioId: cases.scenarioId,
        scenarioVersion: cases.scenarioVersion,
        status: cases.status,
      })
      .from(cases);
    const catalog = sentinelCatalog().map((s) => ({
      id: s.id,
      version: s.version,
      title: s.title,
      difficulty: s.difficulty,
      description: s.description,
      objectives: s.objectives,
      evidenceCount: s.evidence.length,
      questions: s.questions.length,
      progress: {
        completed: attempts.filter(
          (a) =>
            a.scenarioId === s.id &&
            a.scenarioVersion === s.version &&
            a.status === "completed",
        ).length,
        ended: attempts.filter(
          (a) =>
            a.scenarioId === s.id &&
            a.scenarioVersion === s.version &&
            a.status === "abandoned",
        ).length,
      },
    }));
    const value = {
      catalog,
      activeId: active?.id ?? null,
      view: row ? project(row) : null,
      history,
      pagination: { page, totalPages, total: count.total },
    };
    bounded(value, 65536);
    return value;
  });
}
export async function updateSentinel(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = sentinelAction.parse(input),
    canonical =
      "answers" in value
        ? {
            ...value,
            answers: Object.fromEntries(
              Object.entries(value.answers).sort(([a], [b]) =>
                a.localeCompare(b),
              ),
            ),
          }
        : value;
  const hash = createHash("sha256")
      .update(JSON.stringify(canonical))
      .digest("hex"),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(actions)
      .where(eq(actions.id, value.id));
    if (receipt) {
      if (receipt.requestHash !== hash)
        throw new SentinelError(
          "This action identifier was already used for different content. Your draft is preserved.",
        );
      return { id: receipt.caseId };
    }
    const [actionCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(actions);
    if (actionCount.total >= 10000)
      throw new SentinelError(
        "Sentinel action capacity reached; saved cases are retained.",
        429,
      );
    if (value.action === "start") {
      const [active] = await tx
        .select({ id: cases.id })
        .from(cases)
        .where(eq(cases.status, "active"))
        .limit(1);
      if (active)
        throw new SentinelError(
          "A saved Sentinel case is already active. Resume or end it before starting another.",
        );
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(cases);
      if (count.total >= 200 || actionCount.total >= 9800)
        throw new SentinelError(
          "Sentinel retained-case/action capacity reached. Completion space and history are retained.",
          429,
        );
      const scenario = sentinelCatalog().find(
        (s) => s.id === value.scenarioId && s.version === value.scenarioVersion,
      );
      if (!scenario)
        throw new SentinelError(
          "Scenario version is unavailable. Reload the catalog before starting.",
        );
      await tx.insert(cases).values({
        id: value.id,
        scenarioId: scenario.id,
        scenarioVersion: scenario.version,
        snapshot: bounded(scenario, 32768),
        snapshotHash: createHash("sha256")
          .update(bounded(scenario, 32768))
          .digest("hex"),
        answers: "{}",
        result: null,
        revision: 1,
        status: "active",
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await tx.insert(actions).values({
        id: value.id,
        caseId: value.id,
        kind: value.action,
        requestHash: hash,
        createdAt: timestamp,
      });
      return { id: value.id };
    }
    const [row] = await tx
      .select()
      .from(cases)
      .where(eq(cases.id, value.caseId));
    if (!row || row.status !== "active" || row.revision !== value.revision)
      throw new SentinelError(
        "Sentinel progress changed. Your local answers are preserved; explicitly adopt saved progress before retrying.",
      );
    const { scenario, answers: previous } = decoded(row);
    if (
      value.action === "save" &&
      (row.revision >= 90 || actionCount.total >= 9800)
    )
      throw new SentinelError(
        "Draft-save capacity reached. Space is reserved to submit or end the active case.",
        429,
      );
    const answers = "answers" in value ? value.answers : previous;
    checkAnswers(scenario, answers);
    let result: null | ReturnType<typeof sentinelResult.parse> = null;
    if (value.action === "submit") {
      if (scenario.questions.some((q) => !answers[q.id]))
        throw new SentinelError(
          "Answer every investigation question before final submission.",
          400,
        );
      result = grade(scenario, answers);
    }
    await tx
      .update(cases)
      .set({
        answers: bounded(answers, 2048),
        result: result ? bounded(result, 16384) : null,
        revision: row.revision + 1,
        status:
          value.action === "submit"
            ? "completed"
            : value.action === "abandon"
              ? "abandoned"
              : "active",
        updatedAt: timestamp,
      })
      .where(eq(cases.id, row.id));
    await tx.insert(actions).values({
      id: value.id,
      caseId: row.id,
      kind: value.action,
      requestHash: hash,
      createdAt: timestamp,
    });
    return { id: row.id };
  });
}
