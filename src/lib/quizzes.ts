import { z } from "zod";
import { recallTag, reference } from "./recall";
const common = {
  id: z.uuid(),
  prompt: z.string().trim().min(1).max(2000),
  guide: z.string().trim().min(1).max(2000),
};
export const quizGradingPolicy = "authored-key-v1" as const;
export const quizQuestion = z.discriminatedUnion("kind", [
  z
    .object({
      ...common,
      kind: z.literal("choice"),
      choices: z
        .array(
          z
            .object({
              id: z.uuid(),
              text: z.string().trim().min(1).max(400),
              explanation: z.string().trim().min(1).max(600),
            })
            .strict(),
        )
        .min(2)
        .max(6),
      correctChoiceId: z.uuid(),
    })
    .strict()
    .refine(
      (q) =>
        new Set(q.choices.map((c) => c.id)).size === q.choices.length &&
        q.choices.some((c) => c.id === q.correctChoiceId),
      "Use distinct choices and a key that exists",
    ),
  z
    .object({
      ...common,
      kind: z.enum(["short-answer", "interview", "code-review"]),
      code: z.string().max(4000),
    })
    .strict()
    .refine(
      (q) =>
        q.kind === "code-review" ? q.code.trim().length > 0 : q.code === "",
      "Only code-review questions contain static code",
    ),
]);
export const quizDocument = z
  .object({
    version: z.literal(1),
    title: z.string().trim().min(1).max(200),
    description: z.string().max(2000),
    tags: z.array(recallTag).max(10),
    references: z.array(reference).max(5),
    questions: z.array(quizQuestion).min(1).max(20),
  })
  .strict()
  .refine(
    (q) =>
      new Set(q.questions.map((x) => x.id)).size === q.questions.length &&
      new Set(q.tags).size === q.tags.length &&
      new Set(q.references).size === q.references.length,
    "Question IDs, tags and references must be distinct",
  );
export type QuizDocument = z.infer<typeof quizDocument>;
export type QuizQuestion = z.infer<typeof quizQuestion>;
export const quizAnswer = z
  .object({ choiceId: z.uuid().nullable(), text: z.string().max(4000) })
  .strict();
export const selfRating = z.enum(["needs-work", "partial", "confident"]);
export const quizAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      id: z.uuid(),
      document: quizDocument,
      reviewed: z.literal(true),
    })
    .strict(),
  z.object({ action: z.literal("starter"), id: z.uuid() }).strict(),
  z
    .object({
      action: z.literal("edit"),
      id: z.uuid(),
      revision: z.number().int().min(1).max(500),
      document: quizDocument,
      reviewed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.enum(["archive", "restore"]),
      id: z.uuid(),
      revision: z.number().int().min(1).max(500),
    })
    .strict(),
]);
const current = {
  id: z.uuid(),
  attemptId: z.uuid(),
  revision: z.number().int().min(1).max(201),
  ordinal: z.number().int().min(0).max(19),
};
export const quizAttemptAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      id: z.uuid(),
      quizId: z.uuid(),
      quizRevision: z.number().int().min(1).max(500),
    })
    .strict(),
  z
    .object({
      action: z.enum(["save-answer", "submit"]),
      ...current,
      answer: quizAnswer,
    })
    .strict(),
  z
    .object({ action: z.literal("assess"), ...current, rating: selfRating })
    .strict(),
  z
    .object({ action: z.enum(["advance", "skip", "abandon"]), ...current })
    .strict(),
]);
export const quizQuery = z.object({
  query: z.string().trim().max(200).default(""),
  state: z.enum(["active", "archived", "all"]).default("active"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const storedAnswer = z
  .object({
    answer: quizAnswer,
    status: z.enum(["draft", "submitted", "assessed", "skipped"]),
    correct: z.boolean().nullable(),
    selfRating: selfRating.nullable(),
    updatedAt: z.iso.datetime(),
    submittedAt: z.iso.datetime().nullable(),
    assessedAt: z.iso.datetime().nullable(),
  })
  .strict();
export const quizEventPayload = z
  .object({ before: storedAnswer.nullable(), after: storedAnswer.nullable() })
  .strict();
