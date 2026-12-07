import { z } from "zod";
import { noteInput } from "./notebook";
import { recallDocument, recallTag } from "./recall";
export const defensiveLearningEngine = "reviewed-defensive-study-v1" as const;
export const defensiveSourceKind = z.enum([
  "vulnlab-case",
  "vulnlab-notebook",
  "vulnlab-report",
  "sentinel-case",
  "sentinel-evaluation",
  "soc-case",
  "soc-investigation",
  "soc-report",
  "phishguard-analysis",
  "phishguard-report",
]);
export const defensiveSelection = z
  .object({ kind: defensiveSourceKind, id: z.uuid() })
  .strict();
export const defensiveSource = z
  .object({
    kind: defensiveSourceKind,
    id: z.uuid(),
    title: z.string().max(200),
    version: z.string().max(300),
    assessment: z.enum([
      "authored-key",
      "self-assessment",
      "analyst",
      "heuristic-with-analyst-notes",
      "heuristic",
    ]),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export const defensiveDraft = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("notebook"),
      title: noteInput.shape.title,
      body: z
        .string()
        .min(1)
        .max(10000)
        .refine((v) => !!v.trim()),
      tags: noteInput.shape.tags,
    })
    .strict(),
  z
    .object({
      kind: z.literal("review"),
      title: z.string().trim().min(1).max(200),
      dueDay: z.iso.date(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("card"),
      deckId: z.uuid(),
      deckRevision: z.number().int().min(1).max(500),
      prompt: z.string().trim().min(1).max(4000),
      answer: z.string().trim().min(1).max(4000),
      explanation: z.string().max(3000),
      tags: z.array(recallTag).max(10),
    })
    .strict(),
]);
export const defensiveTarget = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("notebook"),
      title: noteInput.shape.title,
      body: noteInput.shape.body,
      tags: noteInput.shape.tags,
    })
    .strict(),
  z
    .object({
      kind: z.literal("review"),
      title: z.string().min(1).max(200),
      dueDay: z.iso.date(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("card"),
      deckId: z.uuid(),
      deckRevision: z.number().int().min(1).max(500),
      deckTitle: z.string().max(200),
      document: recallDocument,
    })
    .strict()
    .refine((v) => v.document.kind === "card"),
]);
export const defensiveSnapshot = z
  .object({
    version: z.literal(1),
    engine: z.literal(defensiveLearningEngine),
    source: defensiveSource,
    target: defensiveTarget,
    notice: z.string().max(1000),
  })
  .strict();
export const defensiveAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("preview"),
      selection: defensiveSelection,
      draft: defensiveDraft,
    })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      id: z.uuid(),
      selection: defensiveSelection,
      draft: defensiveDraft,
      previewHash: z.string().regex(/^[a-f0-9]{64}$/),
      reviewed: z.literal(true),
    })
    .strict(),
]);
export const defensiveQuery = z
  .object({
    kind: defensiveSourceKind.default("soc-case"),
    page: z.coerce.number().int().min(1).max(50).default(1),
    deckPage: z.coerce.number().int().min(1).max(50).default(1),
    connectionPage: z.coerce.number().int().min(1).max(25).default(1),
  })
  .strict();
export type DefensiveSelection = z.infer<typeof defensiveSelection>;
export type DefensiveDraft = z.infer<typeof defensiveDraft>;
export type DefensiveSource = z.infer<typeof defensiveSource>;

export const defensiveSourceLabels = {
  "vulnlab-case": "Completed authored VulnLab case",
  "vulnlab-notebook": "Saved VulnLab findings notebook",
  "vulnlab-report": "Saved VulnLab private report",
  "sentinel-case": "Completed authored Sentinel case",
  "sentinel-evaluation": "Saved Sentinel self-assessment",
  "soc-case": "Completed authored SOC case",
  "soc-investigation": "Saved SOC analyst investigation",
  "soc-report": "Saved SOC private report",
  "phishguard-analysis": "Saved PhishGuard heuristic analysis",
  "phishguard-report": "Saved PhishGuard private report",
};
