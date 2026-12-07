import { z } from "zod";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const vulnLabReference = z
  .object({
    id: z.uuid(),
    evidenceId: slug,
    startLine: z.number().int().min(1).max(400),
    endLine: z.number().int().min(1).max(400),
    annotation: z.string().max(300),
  })
  .strict()
  .refine((r) => r.endLine >= r.startLine, "End line must follow start line");
export const referenceKey = (r: {
  evidenceId: string;
  startLine: number;
  endLine: number;
}) => `${r.evidenceId}:${r.startLine}:${r.endLine}`;
export const vulnLabNotebookDocument = z
  .object({
    version: z.literal(1),
    notes: z.string().max(4000),
    findings: z.string().max(2000),
    remediation: z.string().max(4000),
    unknowns: z.string().max(2000),
    references: z.array(vulnLabReference).max(10),
  })
  .strict()
  .superRefine((d, c) => {
    if (
      new Set(d.references.map((r) => r.id)).size !== d.references.length ||
      new Set(d.references.map(referenceKey)).size !== d.references.length
    )
      c.addIssue({
        code: "custom",
        message: "Distinct reference identities and ranges required",
      });
  });
export type VulnLabNotebookDocument = z.infer<typeof vulnLabNotebookDocument>;
export const emptyVulnLabNotebook = (): VulnLabNotebookDocument => ({
  version: 1,
  notes: "",
  findings: "",
  remediation: "",
  unknowns: "",
  references: [],
});
export const vulnLabNotebookContext = z
  .object({
    caseId: z.uuid(),
    caseRevision: z.number().int().min(1).max(101),
    status: z.enum(["active", "completed", "abandoned"]),
    scenarioId: slug,
    scenarioVersion: z.number().int().min(1).max(100),
    title: z.string().max(200),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]),
    scenarioHash: digest,
    sourceToken: digest,
  })
  .strict();
const excerpt = z
  .object({
    referenceId: z.uuid(),
    evidenceId: slug,
    startLine: z.number().int().min(1).max(400),
    endLine: z.number().int().min(1).max(400),
    source: z.string().max(80),
    text: z.string().max(8000),
  })
  .strict();
export const vulnLabNotebookSnapshot = z
  .object({
    version: z.literal(1),
    contextAtSave: vulnLabNotebookContext,
    document: vulnLabNotebookDocument,
    excerpts: z.array(excerpt).max(10),
  })
  .strict()
  .superRefine((s, c) => {
    if (
      s.excerpts.length !== s.document.references.length ||
      s.document.references.some((r, i) => {
        const e = s.excerpts[i];
        return (
          !e || e.referenceId !== r.id || referenceKey(e) !== referenceKey(r)
        );
      })
    )
      c.addIssue({
        code: "custom",
        message: "Excerpts must match the saved references in order",
      });
  });
export type VulnLabNotebookSnapshot = z.infer<typeof vulnLabNotebookSnapshot>;
export const vulnLabReportSnapshot = z
  .object({
    version: z.literal(1),
    title: z.string().trim().min(1).max(200),
    context: vulnLabNotebookContext,
    notebookRevision: z.number().int().min(1).max(50),
    notebookSavedAt: z.iso.datetime(),
    notebook: vulnLabNotebookSnapshot,
    notice: z.literal(
      "User-authored static review and proposed remediation. Not applied, executed, graded or certified. No authored answer key or score is automatically included.",
    ),
  })
  .strict()
  .refine(
    (s) =>
      JSON.stringify(s.context) === JSON.stringify(s.notebook.contextAtSave),
    "Report context must match its saved notebook",
  );
const context = {
  caseId: z.uuid(),
  caseRevision: z.number().int().min(1).max(101),
  sourceToken: digest,
};
const reportContext = {
  ...context,
  revision: z.number().int().min(1).max(50),
  title: z.string().trim().min(1).max(200),
};
export const vulnLabNotebookAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("save"),
      id: z.uuid(),
      ...context,
      revision: z.number().int().min(0).max(50),
      document: vulnLabNotebookDocument,
    })
    .strict(),
  z.object({ action: z.literal("preview"), ...reportContext }).strict(),
  z
    .object({
      action: z.literal("report"),
      id: z.uuid(),
      ...reportContext,
      reviewed: z.literal(true),
      previewToken: digest,
    })
    .strict(),
]);
export const vulnLabNotebookQuery = z
  .object({
    caseId: z.uuid(),
    historyPage: z.coerce.number().int().min(1).max(5).default(1),
    reportPage: z.coerce.number().int().min(1).max(2).default(1),
  })
  .strict();
export const vulnLabNotebookVersionQuery = z
  .object({ caseId: z.uuid(), version: z.coerce.number().int().min(1).max(50) })
  .strict();
export const vulnLabReportQuery = z
  .object({ caseId: z.uuid(), reportId: z.uuid() })
  .strict();

export type VulnLabReportSnapshot = z.infer<typeof vulnLabReportSnapshot>;
export type VulnLabReportPreview = {
  report: VulnLabReportSnapshot;
  previewToken: string;
};
