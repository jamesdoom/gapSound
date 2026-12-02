import { z } from "zod";
import { safeUrl } from "./security";
export const recallTag = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9 ._+#/-]*$/i)
  .transform((s) => s.toLowerCase());
export const reference = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (s) => safeUrl(s) !== null,
    "Use a safe HTTPS reference without credentials",
  );
export const recallDocument = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("deck"),
      title: z.string().trim().min(1).max(200),
      description: z.string().max(2000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("card"),
      prompt: z.string().trim().min(1).max(4000),
      answer: z.string().trim().min(1).max(4000),
      explanation: z.string().max(4000),
      tags: z.array(recallTag).max(10),
      provenance: z.array(reference).max(5),
    })
    .strict(),
]);
export type RecallDocument = z.infer<typeof recallDocument>;
const identity = {
  id: z.uuid(),
  deckId: z.uuid().nullable(),
  deckRevision: z.number().int().min(1).max(500).nullable(),
};
export const recallAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      ...identity,
      document: recallDocument,
    })
    .strict(),
  z
    .object({
      action: z.literal("edit"),
      ...identity,
      revision: z.number().int().min(1).max(500),
      document: recallDocument,
    })
    .strict(),
  z
    .object({
      action: z.enum(["archive", "restore"]),
      ...identity,
      revision: z.number().int().min(1).max(500),
    })
    .strict(),
]);
export const recallQuery = z.object({
  kind: z.enum(["deck", "card"]).default("deck"),
  deckId: z.uuid().optional(),
  query: z.string().trim().max(200).default(""),
  tag: z.union([z.literal(""), recallTag]).default(""),
  state: z.enum(["active", "archived", "all"]).default("active"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const recallRecord = z
  .object({
    id: z.uuid(),
    kind: z.enum(["deck", "card"]),
    deckId: z.uuid().nullable(),
    revision: z.number().int().min(1).max(500),
    document: recallDocument,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    archivedAt: z.iso.datetime().nullable(),
  })
  .strict()
  .refine(
    (r) =>
      r.kind === r.document.kind &&
      (r.kind === "deck"
        ? r.deckId === null
        : r.deckId !== null && r.deckId !== r.id),
    "Inconsistent record type or parent",
  );
export type RecallRecord = z.infer<typeof recallRecord>;
export const exportCursor = z
  .object({
    deckId: z.uuid(),
    cutoff: z.number().int().positive().safe(),
    after: z.union([z.literal(""), z.uuid()]),
  })
  .strict();
