import { z } from "zod";
export const aiPolicyInput = z
  .object({
    revision: z.number().int().min(0).max(2147483647),
    maxInputTokens: z.number().int().min(256).max(16000),
    maxOutputTokens: z.number().int().min(128).max(4000),
    timeoutMs: z.number().int().min(100).max(30000),
    maxAttempts: z.number().int().min(1).max(2),
    dailyTokens: z.number().int().min(0).max(1000000),
    dailyRequests: z.number().int().min(0).max(1000),
  })
  .strict();
export type AiPolicy = z.infer<typeof aiPolicyInput>;
export const aiAction = z.discriminatedUnion("action", [
  aiPolicyInput.extend({ action: z.literal("policy") }),
  z.object({ action: z.literal("self-test") }).strict(),
]);
export const aiEvidenceInput = z
  .object({
    evidence: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
            text: z.string().min(1).max(8000),
          })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.evidence.map((e) => e.id)).size === value.evidence.length,
  );
export type AiEvidence = z.infer<typeof aiEvidenceInput>;
const claim = z.string().min(1).max(1000);
export const aiOutputSchema = z
  .object({
    version: z.literal(1),
    summary: claim,
    reportedFacts: z
      .array(
        z.object({ evidenceId: z.string().max(64), statement: claim }).strict(),
      )
      .max(8),
    inferences: z.array(claim).max(8),
    unverifiedClaims: z.array(claim).max(8),
    missingInformation: z.array(claim).max(8),
  })
  .strict();
export type AiOutput = z.infer<typeof aiOutputSchema>;
export type AiResult =
  | {
      status: "ok";
      provider: "local-mock";
      model: string;
      promptVersion: string;
      simulated: true;
      output: AiOutput;
    }
  | {
      status:
        | "unavailable"
        | "limited"
        | "cancelled"
        | "timeout"
        | "invalid_output"
        | "error";
      message: string;
    };
export type StructuredAiResult<T> =
  | (Omit<Extract<AiResult, { status: "ok" }>, "output"> & { output: T })
  | Exclude<AiResult, { status: "ok" }>;
