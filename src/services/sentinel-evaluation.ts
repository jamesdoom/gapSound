import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db";
import {
  sentinelCases as cases,
  sentinelEvaluations as versions,
  sentinelEvaluationActions as actions,
} from "../db/schema";
import { sentinelScenario } from "../lib/sentinel";
import {
  sentinelEvaluationQuery,
  sentinelEvaluationVersionQuery,
  sentinelEvaluationSave,
  sentinelEvaluationSnapshot,
  emptySentinelEvaluation,
  type SentinelEvaluationDocument,
} from "../lib/sentinel-evaluation";
import { SentinelError } from "./sentinel";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
function bounded(value: unknown, limit: number) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > limit)
    throw new SentinelError(
      "Evaluation exceeds its byte limit; saved versions are preserved.",
      400,
    );
  return text;
}
type Tx = Pick<typeof db, "select">;
async function source(tx: Tx, caseId: string) {
  const [row] = await tx
    .select({
      id: cases.id,
      scenarioId: cases.scenarioId,
      scenarioVersion: cases.scenarioVersion,
      snapshot: cases.snapshot,
      snapshotHash: cases.snapshotHash,
    })
    .from(cases)
    .where(eq(cases.id, caseId));
  if (!row) throw new SentinelError("Sentinel case no longer exists.", 404);
  let scenario;
  try {
    scenario = sentinelScenario.parse(JSON.parse(row.snapshot));
  } catch {
    throw new SentinelError(
      "Frozen evaluation source is invalid. Saved data is preserved.",
      503,
    );
  }
  if (
    hash(row.snapshot) !== row.snapshotHash ||
    scenario.id !== row.scenarioId ||
    scenario.version !== row.scenarioVersion
  )
    throw new SentinelError(
      "Frozen evaluation identity is invalid. Saved data is preserved.",
      503,
    );
  if (!scenario.rubric)
    throw new SentinelError(
      "This original frozen case has no evaluation rubric. Start a comparative version; old cases are unchanged.",
      409,
    );
  return { row, scenario, rubric: scenario.rubric };
}
function references(
  document: SentinelEvaluationDocument,
  s: Awaited<ReturnType<typeof source>>,
) {
  if (
    document.annotations.some(
      (a) => !s.scenario.evidence.some((e) => e.id === a.evidenceId),
    )
  )
    throw new SentinelError(
      "Choose annotations only from the frozen case evidence.",
      400,
    );
  bounded(document, 12000);
}
function decoded(
  row: typeof versions.$inferSelect,
  s: Awaited<ReturnType<typeof source>>,
) {
  try {
    const snapshot = sentinelEvaluationSnapshot.parse(JSON.parse(row.snapshot));
    if (
      hash(row.snapshot) !== row.snapshotHash ||
      snapshot.sourceHash !== s.row.snapshotHash ||
      snapshot.rubricVersion !== s.rubric.version
    )
      throw Error();
    references(snapshot.document, s);
    return { revision: row.revision, savedAt: row.savedAt, snapshot };
  } catch {
    throw new SentinelError(
      "Saved evaluation is invalid. Existing versions are preserved.",
      503,
    );
  }
}
export async function readSentinelEvaluation(
  input: unknown,
  database: typeof db = db,
) {
  const q = sentinelEvaluationQuery.parse(input);
  return database.transaction(async (tx) => {
    const s = await source(tx, q.caseId);
    const [latest] = await tx
      .select()
      .from(versions)
      .where(eq(versions.caseId, q.caseId))
      .orderBy(desc(versions.revision))
      .limit(1);
    const total = latest?.revision ?? 0,
      totalPages = Math.max(1, Math.ceil(total / 10)),
      page = Math.min(q.page, totalPages);
    const history = await tx
      .select({ revision: versions.revision, savedAt: versions.savedAt })
      .from(versions)
      .where(eq(versions.caseId, q.caseId))
      .orderBy(desc(versions.revision))
      .limit(10)
      .offset((page - 1) * 10);
    const value = {
      caseId: q.caseId,
      sourceHash: s.row.snapshotHash,
      rubric: s.rubric,
      evidence: s.scenario.evidence.map((e) => ({
        id: e.id,
        source: e.source,
      })),
      current: latest
        ? decoded(latest, s)
        : {
            revision: 0,
            savedAt: null,
            snapshot: {
              version: 1 as const,
              sourceHash: s.row.snapshotHash,
              rubricVersion: s.rubric.version,
              document: emptySentinelEvaluation(),
            },
          },
      history,
      pagination: { page, totalPages, total },
    };
    bounded(value, 32768);
    return value;
  });
}
export async function readSentinelEvaluationVersion(
  input: unknown,
  database: typeof db = db,
) {
  const q = sentinelEvaluationVersionQuery.parse(input);
  return database.transaction(async (tx) => {
    const s = await source(tx, q.caseId);
    const [row] = await tx
      .select()
      .from(versions)
      .where(
        and(eq(versions.caseId, q.caseId), eq(versions.revision, q.version)),
      );
    if (!row) throw new SentinelError("Evaluation version not found.", 404);
    const value = decoded(row, s);
    bounded(value, 20000);
    return value;
  });
}
export async function saveSentinelEvaluation(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const v = sentinelEvaluationSave.parse(input),
    requestHash = hash(JSON.stringify(v));
  return database.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(actions)
      .where(eq(actions.id, v.id));
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new SentinelError(
          "Action identifier was used for different evaluation content.",
        );
      return { caseId: receipt.caseId, revision: receipt.revision };
    }
    const s = await source(tx, v.caseId);
    if (v.sourceHash !== s.row.snapshotHash)
      throw new SentinelError(
        "Frozen source changed. Your evaluation draft is preserved.",
      );
    const [latest] = await tx
      .select()
      .from(versions)
      .where(eq(versions.caseId, v.caseId))
      .orderBy(desc(versions.revision))
      .limit(1);
    if (latest) decoded(latest, s);
    if ((latest?.revision ?? 0) !== v.revision)
      throw new SentinelError(
        "Saved evaluation changed. Reload and explicitly adopt context; your draft is preserved.",
      );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(versions);
    const [actionCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(actions);
    if (v.revision >= 30 || count.total >= 1000 || actionCount.total >= 1000)
      throw new SentinelError(
        "Evaluation capacity reached. Existing versions remain retained.",
        429,
      );
    references(v.document, s);
    const snapshot = bounded(
        sentinelEvaluationSnapshot.parse({
          version: 1,
          sourceHash: s.row.snapshotHash,
          rubricVersion: s.rubric.version,
          document: v.document,
        }),
        16384,
      ),
      revision = v.revision + 1,
      savedAt = now.toISOString();
    await tx.insert(versions).values({
      caseId: v.caseId,
      revision,
      snapshot,
      snapshotHash: hash(snapshot),
      savedAt,
    });
    await tx.insert(actions).values({
      id: v.id,
      caseId: v.caseId,
      revision,
      requestHash,
      createdAt: savedAt,
    });
    return { caseId: v.caseId, revision };
  });
}

// Validated latest-version metadata without entering a nested transaction.
export async function readSentinelEvaluationMetadata(caseId: string, tx: Tx) {
  const s = await source(tx, caseId);
  const [row] = await tx
    .select()
    .from(versions)
    .where(eq(versions.caseId, caseId))
    .orderBy(desc(versions.revision))
    .limit(1);
  if (!row)
    throw new SentinelError(
      "Save a Sentinel evaluation before connecting it.",
      404,
    );
  const saved = decoded(row, s);
  return {
    title: s.scenario.title,
    version:
      "evaluation revision " +
      saved.revision +
      "; scenario " +
      s.scenario.id +
      " v" +
      s.scenario.version +
      "; " +
      s.rubric.version,
    fingerprint: hash(JSON.stringify(saved)),
  };
}
