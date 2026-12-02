import { z } from "zod";
export const reviewPolicy = "gapsound-sm2-v1" as const;
export const ratingLabels = [
  "0 — No recall",
  "1 — Incorrect; recognized the answer",
  "2 — Incorrect; answer seemed familiar",
  "3 — Correct with serious difficulty",
  "4 — Correct after hesitation",
  "5 — Correct without difficulty",
] as const;
export const scheduleState = z
  .object({
    ease: z.number().min(1.3).max(3),
    intervalDays: z.number().int().min(0).max(3650),
    repetitions: z.number().int().min(0).max(1000000),
    lapses: z.number().int().min(0).max(1000000),
    dueAt: z.iso.datetime().nullable(),
    lastReviewedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type ScheduleState = z.infer<typeof scheduleState>;
export const initialSchedule = (): ScheduleState => ({
  ease: 2.5,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
  dueAt: null,
  lastReviewedAt: null,
});
export function advanceSchedule(
  input: ScheduleState,
  q: number,
  anchor: string,
): ScheduleState {
  const before = scheduleState.parse(input);
  z.number().int().min(0).max(5).parse(q);
  z.iso.datetime().parse(anchor);
  if (
    before.lastReviewedAt &&
    Date.parse(anchor) < Date.parse(before.lastReviewedAt)
  )
    throw Error("Clock precedes the last review");
  const ease =
    Math.round(
      Math.min(
        3,
        Math.max(1.3, before.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)),
      ) * 100,
    ) / 100;
  const repetitions = q < 3 ? 0 : Math.min(1000000, before.repetitions + 1),
    intervalDays =
      q < 3 || repetitions === 1
        ? 1
        : repetitions === 2
          ? 6
          : Math.min(3650, Math.ceil(before.intervalDays * before.ease));
  return scheduleState.parse({
    ease,
    intervalDays,
    repetitions,
    lapses: Math.min(1000000, before.lapses + (q < 3 ? 1 : 0)),
    dueAt: new Date(Date.parse(anchor) + intervalDays * 86400000).toISOString(),
    lastReviewedAt: anchor,
  });
}
const current = {
  id: z.uuid(),
  sessionId: z.uuid(),
  revision: z.number().int().min(1).max(1000),
  ordinal: z.number().int().min(0).max(139),
};
export const reviewAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      id: z.uuid(),
      deckId: z.uuid(),
      deckRevision: z.number().int().min(1).max(500),
    })
    .strict(),
  z
    .object({
      action: z.enum(["reveal", "skip", "practice", "abandon"]),
      ...current,
    })
    .strict(),
  z
    .object({
      action: z.literal("rate"),
      ...current,
      q: z.number().int().min(0).max(5),
    })
    .strict(),
  z
    .object({
      action: z.literal("correct"),
      id: z.uuid(),
      eventId: z.uuid(),
      scheduleRevision: z.number().int().positive().max(100000),
      q: z.number().int().min(0).max(5),
    })
    .strict(),
]);
export const eventPayload = z
  .object({
    q: z.number().int().min(0).max(5).nullable(),
    before: scheduleState.nullable(),
    after: scheduleState.nullable(),
    anchor: z.iso.datetime().nullable(),
    isNew: z.boolean(),
    baseEventId: z.uuid().nullable(),
  })
  .strict();
