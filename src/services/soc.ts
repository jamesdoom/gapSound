import { packagedSocLogs, socLogDigest } from "../lib/soc-log-data";
import { createHash } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import {
  socHintReveals as hints,
  socCases as cases,
  socActions as actions,
  socLogSnapshots as logSnapshots,
} from "../db/schema";
import {
  socHintAction,
  socAction,
  socAnswers,
  socScenario,
  socResult,
  socQuery,
  socPolicy,
  type SocScenario,
} from "../lib/soc";
import { socCatalog } from "../lib/soc-scenarios";
export class SocError extends Error {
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
    throw new SocError(
      "Saved SOC data is invalid. Existing cases are preserved.",
      503,
    );
  }
}
function bounded(value: unknown, limit: number) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > limit)
    throw new SocError("SOC content exceeds its storage bound.", 400);
  return text;
}
function checkAnswers(s: SocScenario, answers: Record<string, string>) {
  for (const [id, choice] of Object.entries(answers)) {
    const q = s.questions.find((q) => q.id === id);
    if (!q?.choices.some((c) => c.id === choice))
      throw new SocError("Choose only answers from the frozen scenario.", 400);
  }
}
function decoded(row: typeof cases.$inferSelect) {
  const scenario = parse(row.snapshot, socScenario.parse),
    answers = parse(row.answers, socAnswers.parse),
    result = row.result ? parse(row.result, socResult.parse) : null;
  if (
    scenario.id !== row.scenarioId ||
    scenario.version !== row.scenarioVersion ||
    (row.status === "completed") !== !!result
  )
    throw new SocError(
      "Saved SOC identity is invalid. History is preserved.",
      503,
    );
  try {
    checkAnswers(scenario, answers);
  } catch {
    throw new SocError(
      "Saved SOC answers are invalid. History is preserved.",
      503,
    );
  }
  return { scenario, answers, result };
}
function hintView(
  scenario: SocScenario,
  reveals: (typeof hints.$inferSelect)[],
) {
  if (
    reveals.length > (scenario.hints?.length ?? 0) ||
    reveals.some((r, index) => r.tier !== index + 1)
  )
    throw new SocError(
      "Saved hint sequence is invalid. Existing cases are preserved.",
      503,
    );
  return {
    total: scenario.hints?.length ?? 0,
    revealed: reveals.map((r) => ({
      tier: r.tier,
      createdAt: r.createdAt,
      ...scenario.hints![r.tier - 1],
    })),
  };
}
function project(
  row: typeof cases.$inferSelect,
  reveals: (typeof hints.$inferSelect)[],
) {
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
      logDataset: scenario.logDataset ?? null,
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
    hints: hintView(scenario, reveals),
  };
}
export async function readSoc(input: unknown, database: typeof db = db) {
  const query = socQuery.parse(input);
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
    if (id && !row) throw new SocError("SOC case no longer exists.", 404);
    const reveals = row
      ? await tx
          .select()
          .from(hints)
          .where(eq(hints.caseId, row.id))
          .orderBy(asc(hints.tier))
      : [];
    const attempts = await tx
      .select({
        scenarioId: cases.scenarioId,
        scenarioVersion: cases.scenarioVersion,
        status: cases.status,
      })
      .from(cases);
    const catalog = socCatalog().map((s) => ({
      id: s.id,
      version: s.version,
      title: s.title,
      difficulty: s.difficulty,
      description: s.description,
      objectives: s.objectives,
      evidenceCount: s.evidence.length,
      questions: s.questions.length,
      logs: s.logDataset?.total ?? 0,
      hints: s.hints?.length ?? 0,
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
      view: row ? project(row, reveals) : null,
      history,
      pagination: { page, totalPages, total: count.total },
    };
    bounded(value, 65536);
    return value;
  });
}
export async function updateSoc(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = socAction.parse(input),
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
        throw new SocError(
          "This action identifier was already used for different content. Your draft is preserved.",
        );
      return { id: receipt.caseId };
    }
    const [actionCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(actions);
    if (actionCount.total >= 10000)
      throw new SocError(
        "SOC action capacity reached; saved cases are retained.",
        429,
      );
    if (value.action === "start") {
      const [active] = await tx
        .select({ id: cases.id })
        .from(cases)
        .where(eq(cases.status, "active"))
        .limit(1);
      if (active)
        throw new SocError(
          "A saved SOC case is already active. Resume or end it before starting another.",
        );
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(cases);
      if (count.total >= 200 || actionCount.total >= 9800)
        throw new SocError(
          "SOC retained-case/action capacity reached. Completion space and history are retained.",
          429,
        );
      const scenario = socCatalog().find(
        (s) => s.id === value.scenarioId && s.version === value.scenarioVersion,
      );
      if (!scenario)
        throw new SocError(
          "Scenario version is unavailable. Reload the catalog before starting.",
        );
      await tx.insert(cases).values({
        id: value.id,
        scenarioId: scenario.id,
        scenarioVersion: scenario.version,
        snapshot: bounded(scenario, 32768),
        answers: "{}",
        result: null,
        revision: 1,
        status: "active",
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      if (scenario.logDataset) {
        const set = packagedSocLogs(),
          digest = socLogDigest(set);
        if (
          set.id !== scenario.logDataset.id ||
          set.version !== scenario.logDataset.version ||
          set.records.length !== scenario.logDataset.total ||
          digest !== scenario.logDataset.sha256 ||
          set.records.some((r) =>
            r.evidenceIds.some(
              (id) => !scenario.evidence.some((e) => e.id === id),
            ),
          )
        )
          throw new SocError(
            "Packaged SOC logs failed their manifest check. No case was started.",
            503,
          );
        await tx.insert(logSnapshots).values({
          caseId: value.id,
          datasetId: set.id,
          datasetVersion: set.version,
          sha256: digest,
          snapshot: bounded(set, 262144),
          createdAt: timestamp,
        });
      }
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
      throw new SocError(
        "SOC progress changed. Your local answers are preserved; explicitly adopt saved progress before retrying.",
      );
    const { scenario, answers: previous } = decoded(row);
    if (
      value.action === "save" &&
      (row.revision >= 90 || actionCount.total >= 9800)
    )
      throw new SocError(
        "Draft-save capacity reached. Space is reserved to submit or end the active case.",
        429,
      );
    const answers = "answers" in value ? value.answers : previous;
    checkAnswers(scenario, answers);
    let result: null | ReturnType<typeof socResult.parse> = null;
    if (value.action === "submit") {
      if (scenario.questions.some((q) => !answers[q.id]))
        throw new SocError(
          "Answer every investigation question before final submission.",
          400,
        );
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
      result = socResult.parse({
        policy: socPolicy,
        correct: items.filter((i) => i.correct).length,
        total: items.length,
        summary: scenario.groundTruth,
        items,
      });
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

// Hint receipts are independent of answer revisions: reveals never overwrite an editor draft.
export async function revealSocHint(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = socHintAction.parse(input);
  const requestHash = createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
  return database.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(hints)
      .where(eq(hints.id, value.id));
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new SocError(
          "This hint action identifier was used for different content.",
        );
      return { id: receipt.caseId, tier: receipt.tier };
    }
    const [row] = await tx
      .select()
      .from(cases)
      .where(eq(cases.id, value.caseId));
    if (!row) throw new SocError("SOC case no longer exists.", 404);
    if (
      row.status !== "active" ||
      row.scenarioVersion !== value.scenarioVersion
    )
      throw new SocError(
        "Hint context changed. Reload the saved case; answers are preserved.",
      );
    const { scenario } = decoded(row);
    const reveals = await tx
      .select()
      .from(hints)
      .where(eq(hints.caseId, row.id))
      .orderBy(asc(hints.tier));
    const state = hintView(scenario, reveals);
    if (!state.total)
      throw new SocError("This frozen scenario has no progressive hints.", 400);
    if (value.tier !== reveals.length + 1 || value.tier > state.total)
      throw new SocError(
        "Hint progress changed. Reload before revealing the next hint.",
      );
    await tx.insert(hints).values({
      id: value.id,
      caseId: row.id,
      tier: value.tier,
      requestHash,
      createdAt: now.toISOString(),
    });
    return { id: row.id, tier: value.tier };
  });
}
