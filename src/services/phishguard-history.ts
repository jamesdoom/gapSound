import { createHash } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  phishguardAnalyses as analyses,
  phishguardReports as reports,
} from "../db/schema";
import { analyzePhishguard } from "./phishguard";
import {
  phishguardAnalysisSnapshot,
  phishguardReportDocument,
  phishguardHistoryAction,
  phishguardHistoryQuery,
  phishguardRetention,
} from "../lib/phishguard-history";
export class PhishguardHistoryError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
type Reader = Pick<typeof db, "select">;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function bounded(value: unknown, max = 131072) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > max)
    throw new PhishguardHistoryError(
      "Retained content exceeds its byte bound. Shorten the reviewed content.",
      400,
    );
  return text;
}
function stored<T>(text: string, digest: string, parse: (v: unknown) => T): T {
  try {
    if (Buffer.byteLength(text) > 131072) throw Error();
    const raw = JSON.parse(text);
    if (hash(raw) !== digest) throw Error();
    return parse(raw);
  } catch {
    throw new PhishguardHistoryError(
      "Saved PhishGuard content is invalid. Existing history/reports are preserved.",
      503,
    );
  }
}
async function savedAnalysis(id: string, database: Reader) {
  const [row] = await database
    .select()
    .from(analyses)
    .where(eq(analyses.id, id));
  if (!row)
    throw new PhishguardHistoryError(
      "Saved PhishGuard analysis no longer exists.",
      404,
    );
  const snapshot = stored(
    row.snapshot,
    row.snapshotHash,
    phishguardAnalysisSnapshot.parse,
  );
  if (
    snapshot.title !== row.title ||
    snapshot.result.policy !== row.policy ||
    snapshot.result.indicators.length !== row.indicatorCount
  )
    throw new PhishguardHistoryError(
      "Saved PhishGuard identity is invalid. History is preserved.",
      503,
    );
  return {
    id: row.id,
    title: row.title,
    policy: row.policy,
    createdAt: row.createdAt,
    snapshotHash: row.snapshotHash,
    snapshot,
  };
}
export async function readPhishguardAnalysis(
  input: unknown,
  database: typeof db = db,
) {
  const { id } = z.object({ id: z.uuid() }).strict().parse(input);
  const result = {
    format: "gapsound-phishguard-analysis" as const,
    version: 1 as const,
    analysis: await savedAnalysis(id, database),
  };
  bounded(result, 147456);
  return result;
}
export async function readPhishguardReport(
  input: unknown,
  database: typeof db = db,
) {
  const { id } = z.object({ id: z.uuid() }).strict().parse(input);
  const [row] = await database.select().from(reports).where(eq(reports.id, id));
  if (!row)
    throw new PhishguardHistoryError(
      "Private PhishGuard report no longer exists.",
      404,
    );
  const snapshot = stored(
    row.snapshot,
    row.snapshotHash,
    phishguardReportDocument.parse,
  );
  if (
    snapshot.title !== row.title ||
    snapshot.analysisId !== row.analysisId ||
    hash(snapshot.analysis) !== snapshot.analysisHash
  )
    throw new PhishguardHistoryError(
      "Saved PhishGuard report identity is invalid. History is preserved.",
      503,
    );
  const value = {
    format: "gapsound-phishguard-report" as const,
    version: 1 as const,
    report: {
      id: row.id,
      analysisId: row.analysisId,
      title: row.title,
      createdAt: row.createdAt,
      snapshotHash: row.snapshotHash,
      snapshot,
    },
  };
  bounded(value, 147456);
  return value;
}
export async function readPhishguardHistory(
  input: unknown,
  database: typeof db = db,
) {
  const q = phishguardHistoryQuery.parse(input);
  return database.transaction(async (tx) => {
    const [a] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(analyses),
      [r] = await tx.select({ total: sql<number>`count(*)` }).from(reports);
    const totalPages = Math.max(1, Math.ceil(a.total / 20)),
      reportPages = Math.max(1, Math.ceil(r.total / 20));
    const page = Math.min(q.page, totalPages),
      reportPage = Math.min(q.reportPage, reportPages);
    const items = await tx
      .select({
        id: analyses.id,
        title: analyses.title,
        policy: analyses.policy,
        indicatorCount: analyses.indicatorCount,
        createdAt: analyses.createdAt,
      })
      .from(analyses)
      .orderBy(desc(analyses.seq))
      .limit(20)
      .offset((page - 1) * 20);
    const reportItems = await tx
      .select({
        id: reports.id,
        analysisId: reports.analysisId,
        title: reports.title,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .orderBy(desc(reports.seq))
      .limit(20)
      .offset((reportPage - 1) * 20);
    const value = {
      analyses: { items, pagination: { page, totalPages, total: a.total } },
      reports: {
        items: reportItems,
        pagination: {
          page: reportPage,
          totalPages: reportPages,
          total: r.total,
        },
      },
      retention: phishguardRetention,
    };
    bounded(value, 65536);
    return value;
  });
}
function analysisPreview(
  title: string,
  input: Parameters<typeof analyzePhishguard>[0],
) {
  const parsed = analyzePhishguard(input);
  const snapshot = phishguardAnalysisSnapshot.parse({
    version: 1,
    retention: phishguardRetention,
    title,
    input,
    result: parsed,
  });
  bounded(snapshot);
  return { kind: "analysis" as const, snapshot, previewHash: hash(snapshot) };
}
async function reportPreview(
  database: Reader,
  value: { analysisId: string; title: string; notes: string },
) {
  if (Buffer.byteLength(value.notes) > 8000)
    throw new PhishguardHistoryError(
      "Report notes exceed their byte bound.",
      400,
    );
  const analysis = await savedAnalysis(value.analysisId, database);
  const snapshot = phishguardReportDocument.parse({
    version: 1,
    kind: "private-analyst-report",
    title: value.title,
    notes: value.notes,
    analysisId: analysis.id,
    analysisHash: analysis.snapshotHash,
    analysis: analysis.snapshot,
  });
  bounded(snapshot);
  return { kind: "report" as const, snapshot, previewHash: hash(snapshot) };
}
export async function updatePhishguardHistory(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = phishguardHistoryAction.parse(input);
  if (value.action === "preview")
    return analysisPreview(value.title, value.input);
  if (value.action === "report-preview")
    return database.transaction((tx) => reportPreview(tx, value));
  const requestHash = hash(value),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    const table = value.action === "save" ? analyses : reports;
    const [receipt] = await tx
      .select({ id: table.id, requestHash: table.requestHash })
      .from(table)
      .where(eq(table.id, value.id));
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new PhishguardHistoryError(
          "This PhishGuard action identifier was used for different content.",
        );
      return {
        kind:
          value.action === "save" ? ("analysis" as const) : ("report" as const),
        id: receipt.id,
      };
    }
    const preview =
      value.action === "save"
        ? analysisPreview(value.title, value.input)
        : await reportPreview(tx, value);
    if (preview.previewHash !== value.previewHash)
      throw new PhishguardHistoryError(
        "PhishGuard preview changed. Review the exact retained content again before saving.",
      );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(table);
    if (count.total >= 200)
      throw new PhishguardHistoryError(
        "PhishGuard retained-record capacity reached (200 analyses / 200 reports). Existing content is preserved.",
        429,
      );
    if (value.action === "save" && preview.kind === "analysis") {
      await tx.insert(analyses).values({
        id: value.id,
        title: preview.snapshot.title,
        policy: preview.snapshot.result.policy,
        indicatorCount: preview.snapshot.result.indicators.length,
        snapshot: bounded(preview.snapshot),
        snapshotHash: preview.previewHash,
        requestHash,
        createdAt: timestamp,
      });
      return { kind: "analysis" as const, id: value.id };
    }
    if (value.action !== "report" || preview.kind !== "report")
      throw new PhishguardHistoryError(
        "Invalid PhishGuard report context.",
        400,
      );
    const [perAnalysis] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(reports)
      .where(eq(reports.analysisId, value.analysisId));
    if (perAnalysis.total >= 20)
      throw new PhishguardHistoryError(
        "Private report capacity reached for this analysis (20). Existing reports are retained.",
        429,
      );
    await tx.insert(reports).values({
      id: value.id,
      analysisId: value.analysisId,
      title: preview.snapshot.title,
      snapshot: bounded(preview.snapshot),
      snapshotHash: preview.previewHash,
      requestHash,
      createdAt: timestamp,
    });
    return { kind: "report" as const, id: value.id };
  });
}
