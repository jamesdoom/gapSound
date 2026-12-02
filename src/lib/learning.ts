import { z } from "zod";
export const learningCounts = z
  .object({
    activeCards: z.number().int().nonnegative(),
    newCards: z.number().int().nonnegative(),
    dueCards: z.number().int().nonnegative(),
    overdueCards: z.number().int().nonnegative(),
    activeQuizzes: z.number().int().nonnegative(),
    unfinishedQuizAttempts: z.number().int().nonnegative(),
  })
  .strict();
export const learningQuery = z
  .object({
    day: z.iso.date(),
    page: z.coerce.number().int().min(1).max(500).default(1),
    topicPage: z.coerce.number().int().min(1).max(50000).default(1),
  })
  .strict();
