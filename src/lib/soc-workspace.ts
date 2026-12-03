import { z } from "zod";
import { socLogManifest } from "./soc-logs";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
export const socEvidenceRef = z
  .object({ kind: z.enum(["curated", "log"]), id: slug })
  .strict();
export type SocEvidenceRef = z.infer<typeof socEvidenceRef>;
export const evidenceKey = (r: SocEvidenceRef) => `${r.kind}:${r.id}`;
export const socEvidenceSummary = socEvidenceRef
  .extend({
    at: z.iso.datetime(),
    source: z.string().min(1).max(120),
    summary: z.string().min(1).max(600),
    asset: z.string().max(120).nullable(),
    actor: z.string().max(200).nullable(),
  })
  .strict();
export type SocEvidenceSummary = z.infer<typeof socEvidenceSummary>;
export const socWorkspaceDocument = z
  .object({
    version: z.literal(1),
    notes: z.string().max(4000),
    severity: z.enum([
      "unassessed",
      "informational",
      "low",
      "medium",
      "high",
      "critical",
    ]),
    severityReason: z.string().max(1000),
    findings: z.string().max(2000),
    unknowns: z.string().max(2000),
    nextSteps: z.string().max(2000),
    bookmarks: z
      .array(socEvidenceRef.extend({ note: z.string().max(300) }).strict())
      .max(20),
    timeline: z
      .array(
        z
          .object({
            id: z.uuid(),
            reference: socEvidenceRef,
            annotation: z.string().max(600),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()
  .superRefine((d, c) => {
    if (d.severity !== "unassessed" && !d.severityReason.trim())
      c.addIssue({ code: "custom", message: "Explain a selected severity" });
    const keys = d.bookmarks.map(evidenceKey),
      timelineKeys = d.timeline.map((e) => evidenceKey(e.reference));
    if (
      new Set(keys).size !== keys.length ||
      new Set(timelineKeys).size !== timelineKeys.length ||
      new Set(d.timeline.map((e) => e.id)).size !== d.timeline.length ||
      timelineKeys.some((k) => !keys.includes(k))
    )
      c.addIssue({
        code: "custom",
        message:
          "Bookmarks/timeline entries must be distinct and timeline references must be bookmarked",
      });
  });
export type SocWorkspaceDocument = z.infer<typeof socWorkspaceDocument>;
export const emptySocWorkspace = (): SocWorkspaceDocument => ({
  version: 1,
  notes: "",
  severity: "unassessed",
  severityReason: "",
  findings: "",
  unknowns: "",
  nextSteps: "",
  bookmarks: [],
  timeline: [],
});
export const socWorkspaceContext = z
  .object({
    caseId: z.uuid(),
    caseRevision: z.number().int().min(1).max(101),
    status: z.enum(["active", "completed", "abandoned"]),
    scenarioId: slug,
    scenarioVersion: z.number().int().min(1).max(100),
    title: z.string().max(200),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]),
    sourceToken: z.string().regex(/^[a-f0-9]{64}$/),
    logDataset: socLogManifest.nullable(),
  })
  .strict();
export const socWorkspaceSnapshot = z
  .object({
    version: z.literal(1),
    contextAtSave: socWorkspaceContext,
    document: socWorkspaceDocument,
    evidence: z.array(socEvidenceSummary).max(20),
  })
  .strict()
  .superRefine((s, c) => {
    const keys = s.evidence.map(evidenceKey),
      expected = s.document.bookmarks.map(evidenceKey);
    if (
      new Set(keys).size !== keys.length ||
      keys.length !== expected.length ||
      expected.some((k) => !keys.includes(k))
    )
      c.addIssue({
        code: "custom",
        message: "Saved evidence must match selected bookmarks",
      });
  });
export type SocWorkspaceSnapshot = z.infer<typeof socWorkspaceSnapshot>;
export function investigationTimeline(s: SocWorkspaceSnapshot) {
  return s.document.timeline
    .flatMap((entry) => {
      const source = s.evidence.find(
        (e) => evidenceKey(e) === evidenceKey(entry.reference),
      );
      return source
        ? [
            {
              entryId: entry.id,
              reference: entry.reference,
              at: source.at,
              source: source.source,
              summary: source.summary,
              annotation: entry.annotation,
            },
          ]
        : [];
    })
    .sort((a, b) =>
      a.at < b.at
        ? -1
        : a.at > b.at
          ? 1
          : a.entryId < b.entryId
            ? -1
            : a.entryId > b.entryId
              ? 1
              : 0,
    );
}
export const socReportSnapshot = z
  .object({
    version: z.literal(1),
    title: z.string().trim().min(1).max(200),
    capturedAt: z.iso.datetime(),
    context: socWorkspaceContext,
    investigationRevision: z.number().int().min(1).max(100),
    investigationSavedAt: z.iso.datetime(),
    investigation: socWorkspaceSnapshot,
    timeline: z
      .array(
        z
          .object({
            entryId: z.uuid(),
            reference: socEvidenceRef,
            at: z.iso.datetime(),
            source: z.string().max(120),
            summary: z.string().max(600),
            annotation: z.string().max(600),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()
  .superRefine((s, c) => {
    if (
      s.context.caseId !== s.investigation.contextAtSave.caseId ||
      JSON.stringify(investigationTimeline(s.investigation)) !==
        JSON.stringify(s.timeline)
    )
      c.addIssue({
        code: "custom",
        message: "Report case/timeline identity mismatch",
      });
  });
const context = {
  id: z.uuid(),
  caseId: z.uuid(),
  caseRevision: z.number().int().min(1).max(101),
  sourceToken: z.string().regex(/^[a-f0-9]{64}$/),
};
export const socWorkspaceAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("save"),
      ...context,
      revision: z.number().int().min(0).max(100),
      document: socWorkspaceDocument,
    })
    .strict(),
  z
    .object({
      action: z.literal("report"),
      ...context,
      revision: z.number().int().min(1).max(100),
      title: z.string().trim().min(1).max(200),
      reviewed: z.literal(true),
    })
    .strict(),
]);
export const socWorkspaceQuery = z
  .object({
    caseId: z.uuid(),
    query: z.string().trim().max(120).default(""),
    source: z.enum(["curated", "log"]).default("curated"),
    sourcePage: z.coerce.number().int().min(1).max(25).default(1),
    historyPage: z.coerce.number().int().min(1).max(10).default(1),
    reportPage: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();
