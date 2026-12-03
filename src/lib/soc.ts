import { socLogManifest } from "./soc-logs";
import { z } from "zod";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
export const socPolicy = "soc-evidence-v1" as const;
export const socScenario = z
  .object({
    id: slug,
    version: z.number().int().min(1).max(100),
    policy: z.literal(socPolicy),
    title: z.string().min(1).max(200),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]),
    description: z.string().max(2000),
    objectives: z.array(z.string().min(1).max(200)).min(1).max(6),
    scope: z.string().min(1).max(2000),
    logDataset: socLogManifest.optional(),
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
    groundTruth: z.string().min(1).max(4000),
    evidence: z
      .array(
        z
          .object({
            id: slug,
            at: z.iso.datetime(),
            source: z.string().min(1).max(80),
            text: z.string().min(1).max(600),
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
    for (const h of s.hints ?? [])
      if (
        new Set(h.evidenceIds).size !== h.evidenceIds.length ||
        h.evidenceIds.some((id) => !s.evidence.some((e) => e.id === id))
      )
        ctx.addIssue({
          code: "custom",
          message: "Invalid hint evidence reference",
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
export type SocScenario = z.infer<typeof socScenario>;
export const socAnswers = z
  .record(slug, slug)
  .refine((a) => Object.keys(a).length <= 8, "At most eight answers");
export const socResult = z
  .object({
    policy: z.literal(socPolicy),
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
export const socAction = z.discriminatedUnion("action", [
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
      answers: socAnswers,
    })
    .strict(),
  z.object({ action: z.literal("abandon"), ...context }).strict(),
]);
export const socQuery = z
  .object({
    id: z.uuid().optional(),
    page: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();

export const socHintAction = z
  .object({
    id: z.uuid(),
    caseId: z.uuid(),
    scenarioVersion: z.number().int().min(1).max(100),
    tier: z.number().int().min(1).max(3),
  })
  .strict();
