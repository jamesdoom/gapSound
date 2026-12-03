import { createHash } from "node:crypto";
import { and, eq, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  socCases,
  socWorkspaces as workspaces,
  socWorkspaceVersions as versions,
  socReports as reports,
  socWorkspaceActions as actions,
} from "../db/schema";
import { socScenario } from "../lib/soc";
import { SocError } from "./soc";
import { capturedSocLogs } from "./soc-logs";
import { socLogLabels } from "../lib/soc-logs";
import {
  emptySocWorkspace,
  evidenceKey,
  investigationTimeline,
  socWorkspaceAction,
  socWorkspaceQuery,
  socWorkspaceContext,
  socWorkspaceSnapshot,
  socReportSnapshot,
  type SocEvidenceSummary,
} from "../lib/soc-workspace";
type Reader = Pick<typeof db, "select">;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function stored<T>(text: string, parse: (v: unknown) => T): T {
  try {
    return parse(JSON.parse(text));
  } catch {
    throw new SocError(
      "Saved investigation data is invalid. History and reports are preserved.",
      503,
    );
  }
}
function bounded(value: unknown, max: number) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > max)
    throw new SocError(
      "Investigation content exceeds its byte bound. Your draft is preserved.",
      400,
    );
  return text;
}
async function context(database: Reader, caseId: string) {
  const [row] = await database
    .select({
      id: socCases.id,
      revision: socCases.revision,
      status: socCases.status,
      snapshot: socCases.snapshot,
    })
    .from(socCases)
    .where(eq(socCases.id, caseId));
  if (!row) throw new SocError("SOC case no longer exists.", 404);
  const scenario = stored(row.snapshot, socScenario.parse);
  const value = socWorkspaceContext.parse({
    caseId,
    caseRevision: row.revision,
    status: row.status,
    scenarioId: scenario.id,
    scenarioVersion: scenario.version,
    title: scenario.title,
    difficulty: scenario.difficulty,
    logDataset: scenario.logDataset ?? null,
    sourceToken: hash(row),
  });
  return { scenario, value };
}
async function current(
  database: Reader,
  ctx: ReturnType<typeof socWorkspaceContext.parse>,
) {
  const [row] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.caseId, ctx.caseId));
  const snapshot = row
    ? stored(row.snapshot, socWorkspaceSnapshot.parse)
    : socWorkspaceSnapshot.parse({
        version: 1,
        contextAtSave: ctx,
        document: emptySocWorkspace(),
        evidence: [],
      });
  if (snapshot.contextAtSave.caseId !== ctx.caseId)
    throw new SocError("Saved investigation case identity is invalid.", 503);
  return {
    revision: row?.revision ?? 0,
    savedAt: row?.savedAt ?? null,
    snapshot,
  };
}
async function evidence(
  database: Reader,
  caseId: string,
  scenario: ReturnType<typeof socScenario.parse>,
  includeLogs: boolean,
) {
  const curated: SocEvidenceSummary[] = scenario.evidence.map((e) => ({
    kind: "curated",
    id: e.id,
    at: e.at,
    source: e.source,
    summary: e.text,
    asset: null,
    actor: null,
  }));
  const logs: SocEvidenceSummary[] = includeLogs
    ? (await capturedSocLogs(database, caseId, scenario)).records.map((e) => ({
        kind: "log",
        id: e.id,
        at: e.at,
        source: socLogLabels[e.kind],
        summary: e.summary,
        asset: e.asset,
        actor: e.actor,
      }))
    : [];
  return { curated, logs };
}
export async function readSocWorkspace(
  input: unknown,
  database: typeof db = db,
) {
  const q = socWorkspaceQuery.parse(input);
  return database.transaction(async (tx) => {
    const ctx = await context(tx, q.caseId),
      saved = await current(tx, ctx.value);
    const candidates = await evidence(
      tx,
      q.caseId,
      ctx.scenario,
      q.source === "log",
    );
    const term = q.query.toLowerCase();
    const selected = (
      q.source === "log" ? candidates.logs : candidates.curated
    ).filter((e) =>
      [e.id, e.source, e.summary, e.at, e.asset ?? "", e.actor ?? ""]
        .join("\n")
        .toLowerCase()
        .includes(term),
    );
    selected.sort((a, b) =>
      a.at < b.at
        ? -1
        : a.at > b.at
          ? 1
          : a.id < b.id
            ? -1
            : a.id > b.id
              ? 1
              : 0,
    );
    const sourcePages = Math.max(1, Math.ceil(selected.length / 20)),
      sourcePage = Math.min(q.sourcePage, sourcePages);
    const [historyCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(versions)
      .where(eq(versions.caseId, q.caseId));
    const historyPages = Math.max(1, Math.ceil(historyCount.total / 20)),
      historyPage = Math.min(q.historyPage, historyPages);
    const history = await tx
      .select({ revision: versions.revision, savedAt: versions.savedAt })
      .from(versions)
      .where(eq(versions.caseId, q.caseId))
      .orderBy(desc(versions.revision))
      .limit(20)
      .offset((historyPage - 1) * 20);
    const [reportCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(reports)
      .where(eq(reports.caseId, q.caseId));
    const reportPages = Math.max(1, Math.ceil(reportCount.total / 20)),
      reportPage = Math.min(q.reportPage, reportPages);
    const items = await tx
      .select({
        id: reports.id,
        title: reports.title,
        workspaceRevision: reports.workspaceRevision,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(eq(reports.caseId, q.caseId))
      .orderBy(desc(reports.seq))
      .limit(20)
      .offset((reportPage - 1) * 20);
    const result = {
      context: ctx.value,
      current: saved,
      candidates: {
        items: selected.slice((sourcePage - 1) * 20, sourcePage * 20),
        available: q.source !== "log" || !!ctx.scenario.logDataset,
        pagination: {
          page: sourcePage,
          totalPages: sourcePages,
          total: selected.length,
        },
      },
      history: {
        items: history,
        pagination: {
          page: historyPage,
          totalPages: historyPages,
          total: historyCount.total,
        },
      },
      reports: {
        items,
        pagination: {
          page: reportPage,
          totalPages: reportPages,
          total: reportCount.total,
        },
      },
    };
    bounded(result, 131072);
    return result;
  });
}
export async function readSocWorkspaceVersion(
  input: unknown,
  database: typeof db = db,
) {
  const q = z
    .object({
      caseId: z.uuid(),
      version: z.coerce.number().int().min(1).max(100),
    })
    .strict()
    .parse(input);
  const [row] = await database
    .select()
    .from(versions)
    .where(
      and(eq(versions.caseId, q.caseId), eq(versions.revision, q.version)),
    );
  if (!row) throw new SocError("Investigation version no longer exists.", 404);
  const snapshot = stored(row.snapshot, socWorkspaceSnapshot.parse);
  if (snapshot.contextAtSave.caseId !== q.caseId)
    throw new SocError("Investigation version identity is invalid.", 503);
  return {
    caseId: q.caseId,
    revision: row.revision,
    savedAt: row.savedAt,
    snapshot,
  };
}
export async function readSocReport(input: unknown, database: typeof db = db) {
  const q = z
    .object({ caseId: z.uuid(), reportId: z.uuid() })
    .strict()
    .parse(input);
  const [row] = await database
    .select()
    .from(reports)
    .where(and(eq(reports.caseId, q.caseId), eq(reports.id, q.reportId)));
  if (!row) throw new SocError("SOC report no longer exists.", 404);
  const snapshot = stored(row.snapshot, socReportSnapshot.parse);
  if (
    snapshot.context.caseId !== q.caseId ||
    snapshot.investigationRevision !== row.workspaceRevision
  )
    throw new SocError("SOC report identity is invalid.", 503);
  const result = {
    format: "gapsound-soc-report" as const,
    version: 1 as const,
    report: {
      id: row.id,
      caseId: row.caseId,
      title: row.title,
      workspaceRevision: row.workspaceRevision,
      createdAt: row.createdAt,
      snapshot,
    },
  };
  bounded(result, 131072);
  return result;
}
export async function updateSocWorkspace(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = socWorkspaceAction.parse(input),
    requestHash = hash(value),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(actions)
      .where(eq(actions.id, value.id));
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new SocError(
          "This investigation action identifier was already used for different content.",
        );
      return {
        caseId: receipt.caseId,
        revision: receipt.revision,
        reportId: receipt.reportId,
      };
    }
    const ctx = await context(tx, value.caseId),
      saved = await current(tx, ctx.value);
    if (
      ctx.value.caseRevision !== value.caseRevision ||
      ctx.value.sourceToken !== value.sourceToken ||
      saved.revision !== value.revision
    )
      throw new SocError(
        "Investigation or case progress changed. Your draft is preserved; reload and explicitly adopt saved context.",
      );
    const [actionCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(actions);
    if (actionCount.total >= 2000)
      throw new SocError(
        "Investigation action capacity reached. Existing history/reports are retained.",
        429,
      );
    let revision = saved.revision,
      reportId: string | null = null;
    if (value.action === "save") {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(versions);
      if (revision >= 100 || count.total >= 1000)
        throw new SocError(
          "Investigation history capacity reached (100 per case / 1,000 total). Your draft is preserved.",
          429,
        );
      bounded(value.document, 24000);
      const sources = await evidence(
        tx,
        value.caseId,
        ctx.scenario,
        value.document.bookmarks.some((r) => r.kind === "log"),
      );
      const available = new Map(
        [...sources.curated, ...sources.logs].map((e) => [evidenceKey(e), e]),
      );
      const selected = value.document.bookmarks.map((ref) => {
        const source = available.get(evidenceKey(ref));
        if (!source)
          throw new SocError(
            "Choose bookmarks only from this frozen case evidence.",
            400,
          );
        return source;
      });
      bounded(selected, 24000);
      const snapshot = socWorkspaceSnapshot.parse({
          version: 1,
          contextAtSave: ctx.value,
          document: value.document,
          evidence: selected,
        }),
        text = bounded(snapshot, 65536);
      revision++;
      await tx.insert(versions).values({
        caseId: value.caseId,
        revision,
        snapshot: text,
        savedAt: timestamp,
      });
      await tx
        .insert(workspaces)
        .values({
          caseId: value.caseId,
          revision,
          snapshot: text,
          savedAt: timestamp,
        })
        .onConflictDoUpdate({
          target: workspaces.caseId,
          set: { revision, snapshot: text, savedAt: timestamp },
        });
    } else {
      if (!revision || !saved.savedAt)
        throw new SocError(
          "Save the investigation before creating a report.",
          400,
        );
      if (
        !saved.snapshot.document.findings.trim() ||
        !saved.snapshot.document.unknowns.trim()
      )
        throw new SocError(
          "Record findings and remaining unknowns in a saved investigation before reporting.",
          400,
        );
      const [global] = await tx
          .select({ total: sql<number>`count(*)` })
          .from(reports),
        [perCase] = await tx
          .select({ total: sql<number>`count(*)` })
          .from(reports)
          .where(eq(reports.caseId, value.caseId));
      if (global.total >= 1000 || perCase.total >= 100)
        throw new SocError(
          "SOC report capacity reached (100 per case / 1,000 total). Existing reports are retained.",
          429,
        );
      const snapshot = socReportSnapshot.parse({
        version: 1,
        title: value.title,
        capturedAt: timestamp,
        context: ctx.value,
        investigationRevision: revision,
        investigationSavedAt: saved.savedAt,
        investigation: saved.snapshot,
        timeline: investigationTimeline(saved.snapshot),
      });
      reportId = value.id;
      await tx.insert(reports).values({
        id: reportId,
        caseId: value.caseId,
        workspaceRevision: revision,
        title: value.title,
        snapshot: bounded(snapshot, 98304),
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
