import { z } from "zod";
import { phishguardInput, phishguardResult } from "./phishguard";
export const phishguardRetention = "explicit-local-input-result-v1" as const;
const title = z.string().trim().min(1).max(200);
export const phishguardAnalysisSnapshot = z
  .object({
    version: z.literal(1),
    retention: z.literal(phishguardRetention),
    title,
    input: phishguardInput,
    result: phishguardResult,
  })
  .strict();
export const phishguardReportDocument = z
  .object({
    version: z.literal(1),
    kind: z.literal("private-analyst-report"),
    title,
    notes: z.string().max(2000),
    analysisId: z.uuid(),
    analysisHash: z.string().regex(/^[a-f0-9]{64}$/),
    analysis: phishguardAnalysisSnapshot,
  })
  .strict();
export const phishguardHistoryAction = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("preview"), title, input: phishguardInput })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      id: z.uuid(),
      title,
      input: phishguardInput,
      previewHash: z.string().regex(/^[a-f0-9]{64}$/),
      reviewed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("report-preview"),
      analysisId: z.uuid(),
      title,
      notes: z.string().max(2000),
    })
    .strict(),
  z
    .object({
      action: z.literal("report"),
      id: z.uuid(),
      analysisId: z.uuid(),
      title,
      notes: z.string().max(2000),
      previewHash: z.string().regex(/^[a-f0-9]{64}$/),
      reviewed: z.literal(true),
    })
    .strict(),
]);
export const phishguardHistoryQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10).default(1),
    reportPage: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();
export type PhishguardAnalysisSnapshot = z.infer<
  typeof phishguardAnalysisSnapshot
>;
export type PhishguardReportDocument = z.infer<typeof phishguardReportDocument>;
