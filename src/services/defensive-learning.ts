import { validateVulnLabCase } from "./vulnlab";
import { validateSentinelCase } from "./sentinel";
import {
  readVulnLabNotebookMetadata,
  readVulnLabReportMetadata,
} from "./vulnlab-notebook";
import { readSentinelEvaluationMetadata } from "./sentinel-evaluation";
import { createHash } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  vulnLabCases,
  vulnLabNotebooks,
  vulnLabReports,
  sentinelCases,
  socCases,
  socWorkspaces,
  socReports,
  phishguardAnalyses,
  phishguardReports,
  notes,
  noteTags,
  scheduledReviews,
  recallRecords,
  defensiveLearningConnections as links,
} from "../db/schema";
import { socScenario, socResult } from "../lib/soc";
import { socWorkspaceSnapshot } from "../lib/soc-workspace";
import { recallRecord } from "../lib/recall";
import { splitTags, noteInput } from "../lib/notebook";
import {
  defensiveAction,
  defensiveQuery,
  defensiveSnapshot,
  defensiveSource,
  defensiveLearningEngine,
  type DefensiveSelection,
  type DefensiveDraft,
  type DefensiveSource,
} from "../lib/defensive-learning";
import { readSocReport } from "./soc-workspace";
import {
  readPhishguardAnalysis,
  readPhishguardReport,
} from "./phishguard-history";
import { writeRecall } from "./recall";
export class DefensiveLearningError extends Error {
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
function bounded(value: unknown, max = 65536) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > max)
    throw new DefensiveLearningError(
      "Study content exceeds its byte bound. Shorten your authored draft.",
      400,
    );
  return text;
}
function stored<T>(text: string, decode: (v: unknown) => T): T {
  try {
    if (Buffer.byteLength(text) > 131072) throw Error();
    return decode(JSON.parse(text));
  } catch {
    throw new DefensiveLearningError(
      "Saved defensive source or provenance is invalid. Existing records are preserved.",
      503,
    );
  }
}
async function source(
  selection: DefensiveSelection,
  tx: Reader,
): Promise<DefensiveSource> {
  let title: string,
    version: string,
    assessment: DefensiveSource["assessment"],
    content: unknown;
  if (selection.kind === "vulnlab-case" || selection.kind === "sentinel-case") {
    const table =
      selection.kind === "vulnlab-case" ? vulnLabCases : sentinelCases;
    const [row] = await tx
      .select()
      .from(table)
      .where(eq(table.id, selection.id));
    if (!row || row.status !== "completed")
      throw new DefensiveLearningError(
        "Choose a completed authored static case.",
        404,
      );
    const validated =
      selection.kind === "vulnlab-case"
        ? validateVulnLabCase(row)
        : validateSentinelCase(row);
    title = validated.scenario.title;
    version =
      "scenario " +
      validated.scenario.id +
      " v" +
      validated.scenario.version +
      "; case revision " +
      row.revision +
      "; " +
      validated.scenario.policy;
    assessment = "authored-key";
    content = row;
  } else if (
    selection.kind === "vulnlab-notebook" ||
    selection.kind === "sentinel-evaluation"
  ) {
    const metadata =
      selection.kind === "vulnlab-notebook"
        ? await readVulnLabNotebookMetadata(selection.id, tx)
        : await readSentinelEvaluationMetadata(selection.id, tx);
    return defensiveSource.parse({
      ...selection,
      ...metadata,
      assessment:
        selection.kind === "sentinel-evaluation"
          ? "self-assessment"
          : "analyst",
    });
  } else if (selection.kind === "vulnlab-report") {
    const metadata = await readVulnLabReportMetadata(selection.id, tx);
    return defensiveSource.parse({
      ...selection,
      ...metadata,
      assessment: "analyst",
    });
  } else if (selection.kind === "soc-case") {
    const [row] = await tx
      .select()
      .from(socCases)
      .where(eq(socCases.id, selection.id));
    if (!row || row.status !== "completed" || !row.result)
      throw new DefensiveLearningError(
        "Choose a completed authored SOC case.",
        404,
      );
    const scenario = stored(row.snapshot, socScenario.parse),
      result = stored(row.result, socResult.parse);
    if (
      scenario.id !== row.scenarioId ||
      scenario.version !== row.scenarioVersion ||
      result.total !== scenario.questions.length
    )
      throw new DefensiveLearningError(
        "Saved SOC case identity is invalid.",
        503,
      );
    title = scenario.title;
    version = `scenario ${scenario.id} v${scenario.version}; case revision ${row.revision}; ${result.policy}`;
    assessment = "authored-key";
    content = row;
  } else if (selection.kind === "soc-investigation") {
    const [row] = await tx
      .select()
      .from(socWorkspaces)
      .where(eq(socWorkspaces.caseId, selection.id));
    if (!row)
      throw new DefensiveLearningError(
        "Save an analyst investigation before connecting it.",
        404,
      );
    const snapshot = stored(row.snapshot, socWorkspaceSnapshot.parse);
    if (snapshot.contextAtSave.caseId !== selection.id)
      throw new DefensiveLearningError(
        "Saved investigation identity is invalid.",
        503,
      );
    title = snapshot.contextAtSave.title;
    version = `journal revision ${row.revision}; case revision at save ${snapshot.contextAtSave.caseRevision} (${snapshot.contextAtSave.status})`;
    assessment = "analyst";
    content = row;
  } else if (selection.kind === "soc-report") {
    const [row] = await tx
      .select({ caseId: socReports.caseId })
      .from(socReports)
      .where(eq(socReports.id, selection.id));
    if (!row)
      throw new DefensiveLearningError(
        "Saved SOC report no longer exists.",
        404,
      );
    const report = (
      await readSocReport({ caseId: row.caseId, reportId: selection.id }, tx)
    ).report;
    title = report.title;
    version = `SOC report v1; journal revision ${report.workspaceRevision}; case ${report.snapshot.context.status}`;
    assessment = "analyst";
    content = report;
  } else if (selection.kind === "phishguard-analysis") {
    const analysis = (await readPhishguardAnalysis({ id: selection.id }, tx))
      .analysis;
    title = analysis.title;
    version = analysis.policy;
    assessment = "heuristic";
    content = analysis;
  } else {
    const report = (await readPhishguardReport({ id: selection.id }, tx))
      .report;
    title = report.title;
    version = `report v1; ${report.snapshot.analysis.result.policy}`;
    assessment = "heuristic-with-analyst-notes";
    content = report;
  }
  bounded(content, 147456);
  return defensiveSource.parse({
    ...selection,
    title,
    version,
    assessment,
    fingerprint: hash(content),
  });
}
function provenance(s: DefensiveSource) {
  return `\n\n---\nDefensive study provenance (metadata only)\nSource type: ${s.kind}\nSource ID: ${s.id}\nSource fingerprint: ${s.fingerprint}\nAssessment type: ${s.assessment}\nSource results are not a study grade or training time.`;
}
async function preview(
  selection: DefensiveSelection,
  draft: DefensiveDraft,
  tx: Reader,
) {
  const s = await source(selection, tx);
  let target;
  if (draft.kind === "notebook") {
    const parsed = noteInput.parse({
      action: "note",
      title: draft.title,
      body: draft.body + provenance(s),
      tags: draft.tags,
    });
    target = {
      kind: "notebook" as const,
      title: parsed.title,
      body: parsed.body,
      tags: splitTags(parsed.tags).join(", "),
    };
  } else if (draft.kind === "review") target = { ...draft };
  else {
    if (new Set(draft.tags).size !== draft.tags.length)
      throw new DefensiveLearningError(
        "Study card tags must be distinct.",
        400,
      );
    const [row] = await tx
      .select()
      .from(recallRecords)
      .where(eq(recallRecords.id, draft.deckId));
    if (
      !row ||
      row.kind !== "deck" ||
      row.archivedAt ||
      row.revision !== draft.deckRevision
    )
      throw new DefensiveLearningError(
        "The selected CyberRecall deck changed or is archived. Reload and review again.",
      );
    const document = stored(row.document, recallRecord.shape.document.parse);
    if (document.kind !== "deck")
      throw new DefensiveLearningError("Invalid saved deck.", 503);
    target = {
      kind: "card" as const,
      deckId: row.id,
      deckRevision: row.revision,
      deckTitle: document.title,
      document: {
        kind: "card" as const,
        prompt: draft.prompt,
        answer: draft.answer,
        explanation: draft.explanation + provenance(s),
        tags: draft.tags,
        provenance: [],
      },
    };
  }
  const snapshot = defensiveSnapshot.parse({
    version: 1,
    engine: defensiveLearningEngine,
    source: s,
    target,
    notice:
      "Only the manually authored study content and source metadata shown here are copied. No source email, evidence body, answer key, score, schedule or training time is copied automatically. Copies and provenance remain in private unencrypted backups; later target edits do not rewrite this connection.",
  });
  bounded(snapshot);
  if (Buffer.byteLength(JSON.stringify(snapshot.target)) > 24000)
    throw new DefensiveLearningError(
      "Authored target exceeds its UTF-8 byte bound.",
      400,
    );
  return { snapshot, previewHash: hash(snapshot) };
}
const configs = {
  "vulnlab-case": {
    table: vulnLabCases,
    id: vulnLabCases.id,
    title: sql<string>`json_extract(${vulnLabCases.snapshot},'$.title')`,
    eligible: eq(vulnLabCases.status, "completed"),
  },
  "vulnlab-notebook": {
    table: vulnLabNotebooks,
    id: vulnLabNotebooks.caseId,
    title: sql<string>`json_extract(${vulnLabNotebooks.snapshot},'$.contextAtSave.title')`,
    eligible: sql`1=1`,
  },
  "vulnlab-report": {
    table: vulnLabReports,
    id: vulnLabReports.id,
    title: vulnLabReports.title,
    eligible: sql`1=1`,
  },
  "sentinel-case": {
    table: sentinelCases,
    id: sentinelCases.id,
    title: sql<string>`json_extract(${sentinelCases.snapshot},'$.title')`,
    eligible: eq(sentinelCases.status, "completed"),
  },
  "sentinel-evaluation": {
    table: sentinelCases,
    id: sentinelCases.id,
    title: sql<string>`json_extract(${sentinelCases.snapshot},'$.title')`,
    eligible: sql`EXISTS(SELECT 1 FROM sentinel_evaluations e WHERE e.case_id=${sentinelCases.id})`,
  },
  "soc-case": {
    table: socCases,
    id: socCases.id,
    title: sql<string>`json_extract(${socCases.snapshot},'$.title')`,
    eligible: eq(socCases.status, "completed"),
  },
  "soc-investigation": {
    table: socWorkspaces,
    id: socWorkspaces.caseId,
    title: sql<string>`json_extract(${socWorkspaces.snapshot},'$.contextAtSave.title')`,
    eligible: sql`1=1`,
  },
  "soc-report": {
    table: socReports,
    id: socReports.id,
    title: socReports.title,
    eligible: sql`1=1`,
  },
  "phishguard-analysis": {
    table: phishguardAnalyses,
    id: phishguardAnalyses.id,
    title: phishguardAnalyses.title,
    eligible: sql`1=1`,
  },
  "phishguard-report": {
    table: phishguardReports,
    id: phishguardReports.id,
    title: phishguardReports.title,
    eligible: sql`1=1`,
  },
};
export async function readDefensiveLearning(
  input: unknown,
  database: typeof db = db,
) {
  const q = defensiveQuery.parse(input),
    c = configs[q.kind];
  return database.transaction(async (tx) => {
    const [sc] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(c.table)
        .where(c.eligible),
      [dc] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(recallRecords)
        .where(
          and(eq(recallRecords.kind, "deck"), isNull(recallRecords.archivedAt)),
        ),
      [lc] = await tx.select({ total: sql<number>`count(*)` }).from(links);
    const pages = (n: number) => Math.max(1, Math.ceil(n / 20)),
      page = Math.min(q.page, pages(sc.total)),
      deckPage = Math.min(q.deckPage, pages(dc.total)),
      connectionPage = Math.min(q.connectionPage, pages(lc.total));
    const sources = await tx
      .select({ id: c.id, title: c.title })
      .from(c.table)
      .where(c.eligible)
      .orderBy(c.id)
      .limit(20)
      .offset((page - 1) * 20);
    const decks = await tx
      .select({
        id: recallRecords.id,
        revision: recallRecords.revision,
        title: sql<string>`json_extract(${recallRecords.document},'$.title')`,
      })
      .from(recallRecords)
      .where(
        and(eq(recallRecords.kind, "deck"), isNull(recallRecords.archivedAt)),
      )
      .orderBy(recallRecords.id)
      .limit(20)
      .offset((deckPage - 1) * 20);
    const connections = await tx
      .select({
        id: links.id,
        sourceKind: links.sourceKind,
        sourceId: links.sourceId,
        targetKind: links.targetKind,
        title: links.title,
        createdAt: links.createdAt,
      })
      .from(links)
      .orderBy(desc(links.seq))
      .limit(20)
      .offset((connectionPage - 1) * 20);
    const value = {
      sources: {
        kind: q.kind,
        items: sources,
        pagination: { page, totalPages: pages(sc.total), total: sc.total },
      },
      decks: {
        items: decks,
        pagination: {
          page: deckPage,
          totalPages: pages(dc.total),
          total: dc.total,
        },
      },
      connections: {
        items: connections,
        pagination: {
          page: connectionPage,
          totalPages: pages(lc.total),
          total: lc.total,
        },
      },
    };
    bounded(value);
    return value;
  });
}
export async function readDefensiveConnection(
  input: unknown,
  database: typeof db = db,
) {
  const { id } = z.object({ id: z.uuid() }).strict().parse(input);
  return database.transaction(async (tx) => {
    const [row] = await tx.select().from(links).where(eq(links.id, id));
    if (!row)
      throw new DefensiveLearningError(
        "Study connection no longer exists.",
        404,
      );
    const snapshot = stored(row.snapshot, defensiveSnapshot.parse);
    if (
      hash(snapshot) !== row.snapshotHash ||
      snapshot.source.id !== row.sourceId ||
      snapshot.source.kind !== row.sourceKind ||
      snapshot.target.kind !== row.targetKind
    )
      throw new DefensiveLearningError(
        "Saved connection identity is invalid. Provenance is preserved.",
        503,
      );
    let current: { available: boolean; changed: boolean; state: string };
    if (row.targetKind === "notebook") {
      const [target] = await tx.select().from(notes).where(eq(notes.id, id));
      current = {
        available: !!target,
        changed:
          !!target &&
          (target.revision !== 0 ||
            snapshot.target.kind !== "notebook" ||
            target.title !== snapshot.target.title ||
            target.body !== snapshot.target.body ||
            target.tags !== snapshot.target.tags),
        state: target ? `notebook revision ${target.revision}` : "unavailable",
      };
    } else if (row.targetKind === "review") {
      const [target] = await tx
        .select()
        .from(scheduledReviews)
        .where(eq(scheduledReviews.id, id));
      current = {
        available: !!target,
        changed:
          !!target &&
          (!!target.completedAt ||
            snapshot.target.kind !== "review" ||
            target.title !== snapshot.target.title ||
            target.dueDay !== snapshot.target.dueDay),
        state: target?.completedAt
          ? "manually completed"
          : target
            ? "pending manual concept review"
            : "unavailable",
      };
    } else {
      const [target] = await tx
        .select()
        .from(recallRecords)
        .where(eq(recallRecords.id, id));
      const [deck] = target?.deckId
        ? await tx
            .select({
              archivedAt: recallRecords.archivedAt,
              revision: recallRecords.revision,
            })
            .from(recallRecords)
            .where(eq(recallRecords.id, target.deckId))
        : [];
      current = {
        available: !!target,
        changed:
          !!target &&
          (target.revision !== 1 ||
            !!target.archivedAt ||
            !!deck?.archivedAt ||
            snapshot.target.kind !== "card" ||
            (snapshot.target.kind === "card" &&
              deck?.revision !== snapshot.target.deckRevision) ||
            JSON.stringify(
              stored(target.document, recallRecord.shape.document.parse),
            ) !== JSON.stringify(snapshot.target.document)),
        state:
          target?.archivedAt || deck?.archivedAt
            ? "archived card or deck"
            : target
              ? `card revision ${target.revision}`
              : "unavailable",
      };
    }
    let currentSource: { available: boolean; changed: boolean; state: string };
    try {
      const latest = await source(
        { kind: snapshot.source.kind, id: snapshot.source.id },
        tx,
      );
      currentSource = {
        available: true,
        changed: latest.fingerprint !== snapshot.source.fingerprint,
        state: latest.version,
      };
    } catch {
      currentSource = {
        available: false,
        changed: false,
        state: "Source unavailable or invalid; saved provenance is preserved.",
      };
    }
    const value = {
      currentSource,
      format: "gapsound-defensive-study-connection" as const,
      version: 1 as const,
      connection: {
        id: row.id,
        createdAt: row.createdAt,
        snapshotHash: row.snapshotHash,
        snapshot,
      },
      current,
    };
    bounded(value, 73728);
    return value;
  });
}
export async function updateDefensiveLearning(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = defensiveAction.parse(input);
  if (value.action === "preview")
    return database.transaction((tx) =>
      preview(value.selection, value.draft, tx),
    );
  const requestHash = hash(value);
  return database.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(links)
      .where(eq(links.id, value.id));
    if (receipt) {
      if (receipt.requestHash !== requestHash)
        throw new DefensiveLearningError(
          "This study action identifier was used for different content.",
        );
      return { id: receipt.id };
    }
    const p = await preview(value.selection, value.draft, tx);
    if (p.previewHash !== value.previewHash)
      throw new DefensiveLearningError(
        "Source, target or study preview changed. Your draft is preserved; review again.",
      );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(links);
    if (count.total >= 500)
      throw new DefensiveLearningError(
        "Defensive study connection capacity reached (500). Existing copies/provenance are retained.",
        429,
      );
    const target = p.snapshot.target,
      table =
        target.kind === "notebook"
          ? notes
          : target.kind === "review"
            ? scheduledReviews
            : recallRecords;
    if (
      (
        await tx
          .select({ id: table.id })
          .from(table)
          .where(eq(table.id, value.id))
      ).length
    )
      throw new DefensiveLearningError(
        "Target identifier already exists. Existing manual content cannot be attached retroactively.",
      );
    const timestamp = now.toISOString();
    if (target.kind === "notebook") {
      const [c] = await tx.select({ total: sql<number>`count(*)` }).from(notes);
      if (c.total >= 10000)
        throw new DefensiveLearningError("Notebook capacity reached.", 429);
      await tx.insert(notes).values({
        id: value.id,
        title: target.title,
        body: target.body,
        tags: target.tags,
        revision: 0,
        createdAt: timestamp,
      });
      const tags = splitTags(target.tags);
      if (tags.length)
        await tx
          .insert(noteTags)
          .values(tags.map((tag) => ({ noteId: value.id, tag })));
    } else if (target.kind === "review") {
      const duplicate = await tx
        .select({ id: links.id })
        .from(links)
        .innerJoin(scheduledReviews, eq(links.reviewId, scheduledReviews.id))
        .where(
          and(
            eq(links.sourceKind, value.selection.kind),
            eq(links.sourceId, value.selection.id),
            eq(scheduledReviews.title, target.title),
            isNull(scheduledReviews.completedAt),
          ),
        )
        .limit(1);
      if (duplicate.length)
        throw new DefensiveLearningError(
          "This source/concept already has a pending review. Reschedule it in Daily Training.",
        );
      const [c] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(scheduledReviews);
      if (c.total >= 10000)
        throw new DefensiveLearningError(
          "Concept review capacity reached.",
          429,
        );
      await tx.insert(scheduledReviews).values({
        id: value.id,
        title: target.title,
        dueDay: target.dueDay,
        createdAt: timestamp,
      });
    } else
      await writeRecall(
        {
          action: "create",
          id: value.id,
          deckId: target.deckId,
          deckRevision: target.deckRevision,
          document: target.document,
        },
        tx,
        now,
      );
    const title =
      target.kind === "card"
        ? target.document.kind === "card"
          ? target.document.prompt.slice(0, 200)
          : "Study card"
        : target.title;
    await tx.insert(links).values({
      id: value.id,
      sourceKind: value.selection.kind,
      sourceId: value.selection.id,
      targetKind: target.kind,
      title,
      noteId: target.kind === "notebook" ? value.id : null,
      reviewId: target.kind === "review" ? value.id : null,
      cardId: target.kind === "card" ? value.id : null,
      snapshot: bounded(p.snapshot),
      snapshotHash: p.previewHash,
      requestHash,
      createdAt: timestamp,
    });
    return { id: value.id };
  });
}
