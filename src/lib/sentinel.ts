import { sentinelRubric } from "./sentinel-evaluation";
import { z } from "zod";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
export const sentinelPolicy = "sentinel-static-v1" as const;
export const sentinelScenario = z
  .object({
    id: slug,
    version: z.number().int().min(1).max(100),
    policy: z.literal(sentinelPolicy),
    title: z.string().min(1).max(200),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]),
    description: z.string().max(2000),
    objectives: z.array(z.string().min(1).max(200)).min(1).max(6),
    scope: z.string().min(1).max(2000),
    hints: z
      .array(
        z
          .object({
            text: z.string().min(1).max(1200),
            evidenceIds: z.array(slug).min(1).max(6),
          })
          .strict(),
      )
      .length(3)
      .optional(),
    rubric: sentinelRubric.optional(),
    groundTruth: z.string().min(1).max(4000),
    evidence: z
      .array(
        z
          .object({
            id: slug,
            kind: z.enum([
              "instruction",
              "request",
              "retrieved",
              "response",
              "context",
            ]),
            trust: z.enum([
              "application instruction",
              "untrusted data",
              "authored example",
              "context",
            ]),
            source: z.string().min(1).max(80),
            text: z.string().min(1).max(8000),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    questions: z
      .array(
        z
          .object({
            id: slug,
            prompt: z.string().min(1).max(1000),
            choices: z
              .array(
                z
                  .object({
                    id: slug,
                    text: z.string().min(1).max(500),
                    explanation: z.string().min(1).max(1000),
                  })
                  .strict(),
              )
              .min(2)
              .max(4),
            correctChoiceId: slug,
            evidenceIds: z.array(slug).min(1).max(6),
          })
          .strict(),
      )
      .min(1)
      .max(8),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (
      new Set(s.evidence.map((e) => e.id)).size !== s.evidence.length ||
      new Set(s.questions.map((q) => q.id)).size !== s.questions.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Distinct evidence and question IDs required",
      });
    for (const ids of [
      ...(s.hints ?? []).map((h) => h.evidenceIds),
      ...(s.rubric?.criteria ?? []).map((c) => c.evidenceIds),
    ])
      if (
        new Set(ids).size !== ids.length ||
        ids.some((id) => !s.evidence.some((e) => e.id === id))
      )
        ctx.addIssue({
          code: "custom",
          message: "Invalid hint/rubric evidence references",
        });
    for (const q of s.questions)
      if (
        new Set(q.choices.map((c) => c.id)).size !== q.choices.length ||
        !q.choices.some((c) => c.id === q.correctChoiceId) ||
        q.evidenceIds.some((id) => !s.evidence.some((e) => e.id === id))
      )
        ctx.addIssue({
          code: "custom",
          message: "Invalid authored key or evidence reference",
        });
  });
export type SentinelScenario = z.infer<typeof sentinelScenario>;
export const sentinelAnswers = z
  .record(slug, slug)
  .refine((a) => Object.keys(a).length <= 8, "At most eight answers");
export const sentinelResult = z
  .object({
    policy: z.literal(sentinelPolicy),
    correct: z.number().int().min(0).max(8),
    total: z.number().int().min(1).max(8),
    summary: z.string().max(4000),
    items: z
      .array(
        z
          .object({
            questionId: slug,
            selectedChoiceId: slug,
            correctChoiceId: slug,
            correct: z.boolean(),
            explanation: z.string().max(4000),
            evidenceIds: z.array(slug).max(6),
          })
          .strict(),
      )
      .min(1)
      .max(8),
  })
  .strict();
const context = {
  id: z.uuid(),
  caseId: z.uuid(),
  revision: z.number().int().min(1).max(101),
};
export const sentinelAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      id: z.uuid(),
      scenarioId: slug,
      scenarioVersion: z.number().int().min(1).max(100),
    })
    .strict(),
  z
    .object({
      action: z.enum(["save", "submit"]),
      ...context,
      answers: sentinelAnswers,
    })
    .strict(),
  z.object({ action: z.literal("abandon"), ...context }).strict(),
]);
export const sentinelQuery = z
  .object({
    id: z.uuid().optional(),
    page: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();

export const sentinelHintAction = z
  .object({
    id: z.uuid(),
    caseId: z.uuid(),
    scenarioVersion: z.number().int().min(1).max(100),
    tier: z.number().int().min(1).max(3),
  })
  .strict();
