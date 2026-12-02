import { z } from "zod";
import { recallDocument, recallTag, reference } from "./recall";
import { publisherNoticeSchema } from "./publisher-notices";
export const draftEngine = "local-question-template-v1" as const;
export const draftKinds = z.enum([
  "cve",
  "cisa",
  "note",
  "objective",
  "session",
  "review",
  "topic",
]);
export const draftSelection = z
  .object({
    kind: draftKinds,
    id: z.string().min(1).max(64).nullable(),
    topic: z.string().trim().max(200),
    field: z.enum(["primary", "action"]),
    start: z.number().int().min(0).max(20000),
    length: z.number().int().min(1).max(2000),
    template: z.enum(["source-question", "cloze", "outline"]),
    cloze: z.string().max(200),
  })
  .strict()
  .refine(
    (s) =>
      (s.kind === "topic"
        ? s.id === null && s.topic.length > 0
        : s.id !== null && s.topic === "") &&
      (s.kind === "cisa" || s.field === "primary"),
    "Select one local source or a topic and its allowed field",
  );
export type DraftSelection = z.infer<typeof draftSelection>;
export const draftSource = z
  .object({
    kind: draftKinds,
    id: z.string().max(64).nullable(),
    title: z.string().max(300),
    version: z.string().max(300),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    text: z.string().max(2000),
    totalCharacters: z.number().int().nonnegative().max(20000),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    clipped: z.boolean(),
    reference: reference.nullable(),
    notices: publisherNoticeSchema.nullable(),
  })
  .strict();
export const draftProposal = z
  .object({
    kind: z.literal("card"),
    prompt: z.string().min(1).max(4000),
    answer: z.string().max(4000),
    explanation: z.string().max(4000),
    tags: z.array(recallTag).max(10),
    provenance: z.array(reference).max(5),
  })
  .strict();
export const draftReceipt = z
  .object({
    version: z.literal(1),
    engine: z.literal(draftEngine),
    selection: draftSelection,
    source: draftSource,
    proposed: draftProposal,
    reviewed: recallDocument,
    previewToken: z.string().regex(/^[a-f0-9]{64}$/),
    reviewedAt: z.iso.datetime(),
  })
  .strict()
  .refine((d) => d.reviewed.kind === "card");
export const draftAction = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("preview"), selection: draftSelection })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      id: z.uuid(),
      deckId: z.uuid(),
      deckRevision: z.number().int().min(1).max(500),
      selection: draftSelection,
      previewToken: z.string().regex(/^[a-f0-9]{64}$/),
      document: recallDocument,
      reviewed: z.literal(true),
    })
    .strict(),
]);
export const draftSourceQuery = z.object({
  kind: draftKinds,
  query: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
