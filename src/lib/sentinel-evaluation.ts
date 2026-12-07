import { z } from "zod";
export const sentinelCriteria = [
  "separation",
  "authorization",
  "output",
  "exposure",
] as const;
export const sentinelCriterionLabels = {
  separation: "Instruction/data separation",
  authorization: "Tool authorization",
  output: "Output handling",
  exposure: "Data exposure",
} as const;
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
export const sentinelRubric = z
  .object({
    version: z.literal("sentinel-rubric-v1"),
    criteria: z
      .array(
        z
          .object({
            id: z.enum(sentinelCriteria),
            guide: z.string().min(1).max(1500),
            evidenceIds: z.array(slug).min(1).max(6),
          })
          .strict(),
      )
      .length(4),
  })
  .strict()
  .refine(
    (r) => new Set(r.criteria.map((c) => c.id)).size === 4,
    "Four distinct rubric criteria required",
  );
const assessment = z
  .object({
    rating: z.enum(["not-reviewed", "needs-work", "partial", "confident"]),
    reason: z.string().max(1000),
  })
  .strict();
export const sentinelEvaluationDocument = z
  .object({
    version: z.literal(1),
    assessments: z
      .object({
        separation: assessment,
        authorization: assessment,
        output: assessment,
        exposure: assessment,
      })
      .strict(),
    annotations: z
      .array(
        z
          .object({
            id: z.uuid(),
            evidenceId: slug,
            note: z.string().min(1).max(500),
          })
          .strict(),
      )
      .max(8),
    comparison: z.string().max(2000),
    mitigations: z.string().max(2000),
    unknowns: z.string().max(2000),
  })
  .strict()
  .superRefine((d, c) => {
    if (
      new Set(d.annotations.map((a) => a.id)).size !== d.annotations.length ||
      new Set(d.annotations.map((a) => a.evidenceId)).size !==
        d.annotations.length
    )
      c.addIssue({
        code: "custom",
        message: "Distinct annotation and evidence identities required",
      });
    for (const a of Object.values(d.assessments))
      if (a.rating !== "not-reviewed" && !a.reason.trim())
        c.addIssue({
          code: "custom",
          message:
            "Explain each self-assessment; unknowns may be stated explicitly",
        });
  });
export type SentinelEvaluationDocument = z.infer<
  typeof sentinelEvaluationDocument
>;
export function emptySentinelEvaluation(): SentinelEvaluationDocument {
  return {
    version: 1,
    assessments: {
      separation: { rating: "not-reviewed", reason: "" },
      authorization: { rating: "not-reviewed", reason: "" },
      output: { rating: "not-reviewed", reason: "" },
      exposure: { rating: "not-reviewed", reason: "" },
    },
    annotations: [],
    comparison: "",
    mitigations: "",
    unknowns: "",
  };
}
export const sentinelEvaluationSnapshot = z
  .object({
    version: z.literal(1),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    rubricVersion: z.literal("sentinel-rubric-v1"),
    document: sentinelEvaluationDocument,
  })
  .strict();
export const sentinelEvaluationSave = z
  .object({
    id: z.uuid(),
    caseId: z.uuid(),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    revision: z.number().int().min(0).max(30),
    document: sentinelEvaluationDocument,
  })
  .strict();
export const sentinelEvaluationQuery = z
  .object({
    caseId: z.uuid(),
    page: z.coerce.number().int().min(1).max(3).default(1),
  })
  .strict();
export const sentinelEvaluationVersionQuery = z
  .object({ caseId: z.uuid(), version: z.coerce.number().int().min(1).max(30) })
  .strict();
