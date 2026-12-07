import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  vulnLabCases,
  vulnLabNotebooks as notebooks,
  vulnLabNotebookVersions as versions,
  vulnLabReports as reports,
  vulnLabNotebookActions as actions,
} from "../db/schema";
import { vulnLabScenario } from "../lib/vulnlab";
import { VulnLabError } from "./vulnlab";
import {
  emptyVulnLabNotebook,
  vulnLabNotebookContext,
  vulnLabNotebookSnapshot,
  vulnLabReportSnapshot,
  vulnLabNotebookAction,
  vulnLabNotebookQuery,
  vulnLabNotebookVersionQuery,
  vulnLabReportQuery,
  type VulnLabNotebookDocument,
  type VulnLabNotebookSnapshot,
} from "../lib/vulnlab-notebook";
type Reader = Pick<typeof db, "select">;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const hash = (value: unknown) => sha(JSON.stringify(value));
const notice =
  "User-authored static review and proposed remediation. Not applied, executed, graded or certified. No authored answer key or score is automatically included." as const;
function invalid(): never {
  throw new VulnLabError(
    "Saved VulnLab notebook/report data is invalid. Existing history is preserved.",
    503,
  );
}
function bounded(value: unknown, limit: number) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > limit)
    throw new VulnLabError(
      "Notebook/report exceeds its combined byte limit. Your draft and saved work are preserved.",
      400,
    );
  return text;
}
function stored<T>(text: string, digest: string, parse: (v: unknown) => T): T {
  try {
    if (sha(text) !== digest) invalid();
    return parse(JSON.parse(text));
  } catch {
    invalid();
  }
}
async function context(database: Reader, caseId: string) {
  const [row] = await database
    .select({
      id: vulnLabCases.id,
      revision: vulnLabCases.revision,
      status: vulnLabCases.status,
      scenarioId: vulnLabCases.scenarioId,
      scenarioVersion: vulnLabCases.scenarioVersion,
      snapshot: vulnLabCases.snapshot,
      snapshotHash: vulnLabCases.snapshotHash,
    })
    .from(vulnLabCases)
    .where(eq(vulnLabCases.id, caseId));
  if (!row) throw new VulnLabError("VulnLab case no longer exists.", 404);
  const scenario = stored(
    row.snapshot,
    row.snapshotHash,
    vulnLabScenario.parse,
  );
  if (
    scenario.id !== row.scenarioId ||
    scenario.version !== row.scenarioVersion
  )
    invalid();
  const core = {
    caseId,
    caseRevision: row.revision,
    status: row.status,
    scenarioId: scenario.id,
    scenarioVersion: scenario.version,
    title: scenario.title,
    difficulty: scenario.difficulty,
    scenarioHash: row.snapshotHash,
  };
  let value;
  try {
    value = vulnLabNotebookContext.parse({ ...core, sourceToken: hash(core) });
  } catch {
    invalid();
  }
  return { scenario, value };
}
type Context = Awaited<ReturnType<typeof context>>;
function excerpts(document: VulnLabNotebookDocument, ctx: Context) {
  return document.references.map((r) => {
    const evidence = ctx.scenario.evidence.find(
      (e) => e.id === r.evidenceId && e.kind === "code",
    );
    const lines = evidence?.text.split("\n");
    if (
      !evidence ||
      !lines ||
      r.startLine > lines.length ||
      r.endLine > lines.length
    )
      throw new VulnLabError(
        "Choose a valid line range from this case's frozen code snippets.",
        400,
      );
    return {
      referenceId: r.id,
      evidenceId: r.evidenceId,
      startLine: r.startLine,
      endLine: r.endLine,
      source: evidence.source,
      text: lines.slice(r.startLine - 1, r.endLine).join("\n"),
    };
  });
}
function checkSnapshot(snapshot: VulnLabNotebookSnapshot, ctx: Context) {
  const saved = snapshot.contextAtSave,
    { sourceToken, ...core } = saved;
  if (
    saved.caseId !== ctx.value.caseId ||
    saved.scenarioId !== ctx.value.scenarioId ||
    saved.scenarioVersion !== ctx.value.scenarioVersion ||
    saved.scenarioHash !== ctx.value.scenarioHash ||
    saved.title !== ctx.value.title ||
    saved.difficulty !== ctx.value.difficulty ||
    sourceToken !== hash(core)
  )
    invalid();
  try {
    if (
      JSON.stringify(snapshot.excerpts) !==
      JSON.stringify(excerpts(snapshot.document, ctx))
    )
      invalid();
  } catch {
    invalid();
  }
  return snapshot;
}
async function versionRecord(database: Reader, ctx: Context, revision: number) {
  const [row] = await database
    .select()
    .from(versions)
    .where(
      and(
        eq(versions.caseId, ctx.value.caseId),
        eq(versions.revision, revision),
      ),
    );
  if (!row) throw new VulnLabError("Notebook version no longer exists.", 404);
  const snapshot = checkSnapshot(
    stored(row.snapshot, row.snapshotHash, vulnLabNotebookSnapshot.parse),
    ctx,
  );
  try {
    z.iso.datetime().parse(row.savedAt);
  } catch {
    invalid();
  }
  return {
    caseId: row.caseId,
    revision: row.revision,
    savedAt: row.savedAt,
    snapshot,
  };
}
async function current(database: Reader, ctx: Context) {
  const [row] = await database
    .select()
    .from(notebooks)
    .where(eq(notebooks.caseId, ctx.value.caseId));
  if (!row)
    return {
      revision: 0,
      savedAt: null,
      snapshot: vulnLabNotebookSnapshot.parse({
        version: 1,
        contextAtSave: ctx.value,
        document: emptyVulnLabNotebook(),
        excerpts: [],
      }),
    };
  const version = await versionRecord(database, ctx, row.revision);
  if (
    row.snapshotHash !== hash(version.snapshot) ||
    row.snapshot !== JSON.stringify(version.snapshot) ||
    row.savedAt !== version.savedAt
  )
    invalid();
  return {
    revision: row.revision,
    savedAt: row.savedAt,
    snapshot: version.snapshot,
  };
}
export async function readVulnLabNotebook(
  input: unknown,
  database: typeof db = db,
) {
  const q = vulnLabNotebookQuery.parse(input);
  return database.transaction(async (tx) => {
    const ctx = await context(tx, q.caseId),
      saved = await current(tx, ctx);
    const [historyCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(versions)
      .where(eq(versions.caseId, q.caseId));
    const [reportCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(reports)
      .where(eq(reports.caseId, q.caseId));
    const hp = Math.max(1, Math.ceil(historyCount.total / 10)),
      rp = Math.max(1, Math.ceil(reportCount.total / 10)),
      historyPage = Math.min(q.historyPage, hp),
      reportPage = Math.min(q.reportPage, rp);
    const history = await tx
      .select({ revision: versions.revision, savedAt: versions.savedAt })
      .from(versions)
      .where(eq(versions.caseId, q.caseId))
      .orderBy(desc(versions.revision))
      .limit(10)
      .offset((historyPage - 1) * 10);
    const items = await tx
      .select({
        id: reports.id,
        title: reports.title,
        notebookRevision: reports.notebookRevision,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(eq(reports.caseId, q.caseId))
      .orderBy(desc(reports.seq))
      .limit(10)
      .offset((reportPage - 1) * 10);
    const result = {
      context: ctx.value,
      current: saved,
      sources: ctx.scenario.evidence
        .filter((e) => e.kind === "code")
        .map((e) => ({
          id: e.id,
          source: e.source,
          lineCount: e.text.split("\n").length,
        })),
      history: {
        items: history,
        pagination: {
          page: historyPage,
          totalPages: hp,
          total: historyCount.total,
        },
      },
      reports: {
        items,
        pagination: {
          page: reportPage,
          totalPages: rp,
          total: reportCount.total,
        },
      },
    };
    bounded(result, 65536);
    return result;
  });
}
export async function readVulnLabNotebookVersion(
  input: unknown,
  database: typeof db = db,
) {
  const q = vulnLabNotebookVersionQuery.parse(input);
  return database.transaction(async (tx) => {
    const ctx = await context(tx, q.caseId),
      result = await versionRecord(tx, ctx, q.version);
    bounded(result, 65536);
    return result;
  });
}
export async function readVulnLabReport(
  input: unknown,
  database: typeof db = db,
) {
  const q = vulnLabReportQuery.parse(input);
  return database.transaction((tx) => reportRecord(q, tx));
}
async function reportRecord(q: z.infer<typeof vulnLabReportQuery>, tx: Reader) {
  const ctx = await context(tx, q.caseId);
  const [row] = await tx
    .select()
    .from(reports)
    .where(and(eq(reports.caseId, q.caseId), eq(reports.id, q.reportId)));
  if (!row)
    throw new VulnLabError("Private VulnLab report no longer exists.", 404);
  const snapshot = stored(
    row.snapshot,
    row.snapshotHash,
    vulnLabReportSnapshot.parse,
  );
  if (
    snapshot.context.caseId !== q.caseId ||
    snapshot.title !== row.title ||
    snapshot.notebookRevision !== row.notebookRevision
  )
    invalid();
  checkSnapshot(snapshot.notebook, ctx);
  const version = await versionRecord(tx, ctx, row.notebookRevision);
  if (
    JSON.stringify(snapshot.notebook) !== JSON.stringify(version.snapshot) ||
    snapshot.notebookSavedAt !== version.savedAt
  )
    invalid();
  try {
    z.iso.datetime().parse(row.createdAt);
  } catch {
    invalid();
  }
  const result = {
    format: "gapsound-vulnlab-report" as const,
    version: 1 as const,
    report: {
      id: row.id,
      caseId: row.caseId,
      title: row.title,
      notebookRevision: row.notebookRevision,
      createdAt: row.createdAt,
      snapshot,
    },
  };
  bounded(result, 65536);
  return result;
}
export async function readVulnLabReportMetadata(reportId: string, tx: Reader) {
  const [row] = await tx
    .select({ caseId: reports.caseId })
    .from(reports)
    .where(eq(reports.id, reportId));
  if (!row) throw new VulnLabError("Private report unavailable.", 404);
  const report = (await reportRecord({ caseId: row.caseId, reportId }, tx))
    .report;
  return {
    title: report.title,
    version: "VulnLab report v1; notebook revision " + report.notebookRevision,
    fingerprint: hash(report),
  };
}
function makeReport(
  title: string,
  ctx: Context,
  saved: Awaited<ReturnType<typeof current>>,
) {
  if (!saved.revision || !saved.savedAt)
    throw new VulnLabError(
      "Save the notebook before previewing a report.",
      400,
    );
  if (saved.snapshot.contextAtSave.sourceToken !== ctx.value.sourceToken)
    throw new VulnLabError(
      "Case context changed. Save the notebook against the current case context before reviewing a report.",
    );
  const d = saved.snapshot.document;
  if (
    !d.findings.trim() ||
    !d.remediation.trim() ||
    !d.unknowns.trim() ||
    !d.references.length
  )
    throw new VulnLabError(
      "Save findings, proposed remediation, remaining unknowns and at least one code reference before reporting.",
      400,
    );
  const report = vulnLabReportSnapshot.parse({
    version: 1,
    title,
    context: ctx.value,
    notebookRevision: saved.revision,
    notebookSavedAt: saved.savedAt,
    notebook: saved.snapshot,
    notice,
  });
  bounded(report, 49152);
  return report;
}
export async function updateVulnLabNotebook(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = vulnLabNotebookAction.parse(input),
    requestHash = hash(value),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    if (value.action !== "preview") {
      const [receipt] = await tx
        .select()
        .from(actions)
        .where(eq(actions.id, value.id));
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new VulnLabError(
            "This notebook action identifier was used for different content. Your draft is preserved.",
          );
        return {
          caseId: receipt.caseId,
          revision: receipt.revision,
          reportId: receipt.reportId,
        };
      }
    }
    const ctx = await context(tx, value.caseId),
      saved = await current(tx, ctx);
    if (
      value.caseRevision !== ctx.value.caseRevision ||
      value.sourceToken !== ctx.value.sourceToken ||
      value.revision !== saved.revision
    )
      throw new VulnLabError(
        "Notebook or case context changed. Your draft is preserved; reload and explicitly adopt saved context.",
      );
    if (value.action === "preview") {
      const report = makeReport(value.title, ctx, saved);
      return { preview: { report, previewToken: hash(report) } };
    }
    const [actionCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(actions);
    if (actionCount.total >= 1500)
      throw new VulnLabError(
        "Notebook action capacity reached. Existing versions/reports are retained.",
        429,
      );
    let revision = saved.revision,
      reportId: string | null = null;
    if (value.action === "save") {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(versions);
      if (revision >= 50 || count.total >= 1000)
        throw new VulnLabError(
          "Notebook version capacity reached (50 per case / 1,000 total). Your draft is preserved.",
          429,
        );
      bounded(value.document, 20000);
      const snapshot = vulnLabNotebookSnapshot.parse({
          version: 1,
          contextAtSave: ctx.value,
          document: value.document,
          excerpts: excerpts(value.document, ctx),
        }),
        text = bounded(snapshot, 32768),
        snapshotHash = sha(text);
      revision++;
      await tx.insert(versions).values({
        caseId: value.caseId,
        revision,
        snapshot: text,
        snapshotHash,
        savedAt: timestamp,
      });
      await tx
        .insert(notebooks)
        .values({
          caseId: value.caseId,
          revision,
          snapshot: text,
          snapshotHash,
          savedAt: timestamp,
        })
        .onConflictDoUpdate({
          target: notebooks.caseId,
          set: { revision, snapshot: text, snapshotHash, savedAt: timestamp },
        });
    } else {
      const snapshot = makeReport(value.title, ctx, saved);
      if (hash(snapshot) !== value.previewToken)
        throw new VulnLabError(
          "The reviewed report changed. Preview and review it again before saving.",
        );
      const [global] = await tx
          .select({ total: sql<number>`count(*)` })
          .from(reports),
        [perCase] = await tx
          .select({ total: sql<number>`count(*)` })
          .from(reports)
          .where(eq(reports.caseId, value.caseId));
      if (global.total >= 500 || perCase.total >= 20)
        throw new VulnLabError(
          "Private report capacity reached (20 per case / 500 total). Existing reports are retained.",
          429,
        );
      const text = bounded(snapshot, 49152);
      reportId = value.id;
      await tx.insert(reports).values({
        id: reportId,
        caseId: value.caseId,
        notebookRevision: revision,
        title: value.title,
        snapshot: text,
        snapshotHash: sha(text),
        createdAt: timestamp,
      });
    }
    await tx.insert(actions).values({
      id: value.id,
      caseId: value.caseId,
      kind: value.action,
      requestHash,
      revision,
      reportId,
      createdAt: timestamp,
    });
    return { caseId: value.caseId, revision, reportId };
  });
}

// Validated metadata only, reusable inside a caller-owned transaction.
export async function readVulnLabNotebookMetadata(
  caseId: string,
  database: Reader,
) {
  const ctx = await context(database, caseId),
    saved = await current(database, ctx);
  if (!saved.revision)
    throw new VulnLabError(
      "Save a VulnLab notebook before connecting it.",
      404,
    );
  return {
    title: ctx.value.title,
    version:
      "notebook revision " +
      saved.revision +
      "; scenario " +
      ctx.value.scenarioId +
      " v" +
      ctx.value.scenarioVersion,
    fingerprint: hash(saved),
  };
}
