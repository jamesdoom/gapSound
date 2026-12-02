import { z } from "zod";
const sourceId = z.string().min(1).max(64);
export const notebookSnapshot = z
  .object({
    id: sourceId,
    title: z.string().max(200),
    revision: z.number().int().nonnegative(),
  })
  .strict();
export const sessionSnapshot = z
  .object({
    id: sourceId,
    startedAt: z.iso.datetime(),
    endedAt: z.iso.datetime(),
    seconds: z.number().int().nonnegative().safe(),
  })
  .strict();
export const journalDocument = z
  .object({
    notes: z.string().max(4000),
    hints: z.string().max(2000),
    solution: z.string().max(4000),
    concepts: z.array(z.string().trim().min(1).max(200)).max(10),
    notebook: notebookSnapshot.nullable(),
  })
  .strict();
export type JournalDocument = z.infer<typeof journalDocument>;
export const emptyJournal = (): JournalDocument => ({
  notes: "",
  hints: "",
  solution: "",
  concepts: [],
  notebook: null,
});
export const attemptSnapshot = z
  .object({
    lab: z
      .object({
        id: z.uuid(),
        revision: z.number().int().positive(),
        title: z.string().max(200),
        topic: z.string().max(50),
        url: z.string().max(1000),
        difficulty: z.string().max(30),
        status: z.string().max(30),
      })
      .strict(),
    session: sessionSnapshot.nullable(),
  })
  .strict();
const context = {
  labId: z.uuid(),
  labRevision: z.number().int().min(1).max(500),
};
export const academyStudyAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("journal"),
      ...context,
      revision: z.number().int().min(0).max(500),
      notes: journalDocument.shape.notes,
      hints: journalDocument.shape.hints,
      solution: journalDocument.shape.solution,
      concepts: journalDocument.shape.concepts,
      notebookId: sourceId.nullable(),
      notebookRevision: z
        .number()
        .int()
        .nonnegative()
        .max(2147483647)
        .nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("attempt"),
      ...context,
      id: z.uuid(),
      startedAt: z.iso.datetime(),
      endedAt: z.iso.datetime(),
      outcome: z.enum(["solved", "not-solved", "paused"]),
      reflection: z.string().max(2000),
      sessionId: sourceId.nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("schedule-review"),
      ...context,
      id: z.uuid(),
      journalRevision: z.number().int().min(1).max(500),
      concept: z.string().trim().min(1).max(200),
      dueDay: z.iso.date(),
    })
    .strict(),
]);
export const academyStudyQuery = z.object({
  labId: z.uuid(),
  page: z.coerce.number().int().min(1).max(10).default(1),
  historyPage: z.coerce.number().int().min(1).max(25).default(1),
  reviewPage: z.coerce.number().int().min(1).max(10).default(1),
});
export const studyOptionsQuery = z.object({
  labId: z.uuid(),
  kind: z.enum(["notes", "sessions"]),
  query: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
