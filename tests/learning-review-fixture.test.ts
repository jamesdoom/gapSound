import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { it, expect } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { seedLearningReview } from "../scripts/seed-learning-review";
import { readLearning } from "../src/services/learning";
import { readReview } from "../src/services/recall-review";
import { readQuizAttempts } from "../src/services/quizzes";
it("prepares only explicit synthetic learning records with recoverable queues, hidden written guide and real historical denominators", async () => {
  const client = createClient({ url: ":memory:" });
  try {
    await migrateDatabase(client);
    const database = drizzle(client, { schema }),
      now = new Date("2026-12-03T16:00:00.000Z");
    expect(await database.select().from(schema.recallRecords)).toHaveLength(0);
    await seedLearningReview(database, now);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
    const metrics = await readLearning({ day: "2026-12-03" }, database, now);
    expect(metrics.counts).toMatchObject({
      activeCards: 2,
      newCards: 1,
      dueCards: 1,
      overdueCards: 1,
      activeQuizzes: 1,
      unfinishedQuizAttempts: 1,
    });
    expect(metrics.reviewTotals.grades).toBe(1);
    expect(metrics.ratings).toEqual([{ rating: 2, total: 1 }]);
    expect(metrics.answers).toMatchObject({
      choiceAnswered: 1,
      choiceCorrect: 1,
      writtenSubmitted: 0,
    });
    const review = (await readReview({}, database, now)).active!;
    expect(review.position).toBe(1);
    expect(review.current).toBeDefined();
    const quiz = (await readQuizAttempts({}, database)).active!;
    expect(quiz.position).toBe(1);
    expect(quiz.current?.question.guide).toBeNull();
    expect(quiz.current?.answer?.answer.text).toContain(
      "Synthetic saved draft",
    );
    expect(metrics.academy).toMatchObject({
      activeLabs: 1,
      completedLabs: 0,
      attempts: 0,
    });
  } finally {
    client.close();
  }
});
