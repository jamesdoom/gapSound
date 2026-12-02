import { z } from "zod";
import { aiEvidenceInput } from "./ai/contracts";
const selection = z.object({ id: z.uuid(), includeTraining: z.boolean() });
export const briefingAnalysisAction = z.discriminatedUnion("action", [
  selection.extend({ action: z.literal("preview") }).strict(),
  selection
    .extend({
      action: z.literal("review"),
      previewToken: z.string().regex(/^[a-f0-9]{64}$/),
      engine: z.enum(["local", "ai"]),
      confirmed: z.literal(true),
    })
    .strict(),
]);
const text = z.string().min(1).max(1200);
const supported = z
  .object({ evidenceId: z.string().max(64), statement: text })
  .strict();
export const briefingAnalysisOutput = z
  .object({
    version: z.literal(1),
    summary: text,
    reportedFacts: z.array(supported).max(8),
    defensivePriorities: z
      .array(
        z
          .object({
            evidenceId: z.string().max(64),
            consideration: text,
            missingEvidence: text,
          })
          .strict(),
      )
      .max(5),
    learningFocus: z.array(supported).max(5),
    inferences: z.array(text).max(5),
    unverifiedClaims: z.array(text).max(5),
    missingInformation: z.array(text).max(8),
  })
  .strict();
export type BriefingAnalysisOutput = z.infer<typeof briefingAnalysisOutput>;
export const briefingAnalysisPreview = z.object({
  id: z.uuid(),
  day: z.iso.date(),
  snapshotVersion: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  snapshotCreatedAt: z.iso.datetime(),
  previewToken: z.string(),
  includeTraining: z.boolean(),
  evidence: aiEvidenceInput.shape.evidence,
  notices: z.array(z.string()),
  outboundEnabled: z.literal(false),
});
export type BriefingAnalysisPreview = z.infer<typeof briefingAnalysisPreview>;
export type BriefingAnalysisDocument = {
  engine: "local-checklist" | "local-mock";
  simulated: boolean;
  provider: string | null;
  model: string | null;
  templateVersion: string;
  createdAt: string;
  source: BriefingAnalysisPreview;
  output: BriefingAnalysisOutput;
};
