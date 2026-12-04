import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { it, expect, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { seedDefensiveReview } from "../scripts/seed-defensive-review";
import { readSoc } from "../src/services/soc";
import { readSocLogs } from "../src/services/soc-logs";
import {
  readPhishguardAnalysis,
  readPhishguardReport,
} from "../src/services/phishguard-history";
import { readDefensiveConnection } from "../src/services/defensive-learning";
it("prepares only passed-database synthetic defensive records with preserved unknowns, hidden active keys, captured logs and no training/rating mutations", async () => {
  const client = createClient({ url: ":memory:" });
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  try {
    await migrateDatabase(client);
    const database = drizzle(client, { schema }),
      now = new Date("2026-12-04T18:00:00.000Z");
    const fixture = await seedDefensiveReview(database, now);
    const active = (await readSoc({ id: fixture.activeCase }, database)).view!;
    expect(active.revision).toBe(1);
    expect(active.hints.revealed).toHaveLength(0);
    expect(active.scenario.difficulty).toBe("advanced");
    expect(JSON.stringify(active)).not.toContain("correctChoiceId");
    const completed = (await readSoc({ id: fixture.completedCase }, database))
      .view!;
    expect(completed.result!.correct).toBe(4);
    expect(
      (await readSocLogs({ caseId: fixture.completedCase }, database))
        .pagination.total,
    ).toBe(155);
    const analysis = await readPhishguardAnalysis(
      { id: fixture.analysis },
      database,
    );
    expect(analysis.analysis.snapshot.input.body).toContain(
      "SYNTHETIC_NATIVE_EMAIL_BODY",
    );
    expect(analysis.analysis.snapshot.result.limitations.join(" ")).toContain(
      "not independently verified",
    );
    expect(
      (await readPhishguardReport({ id: fixture.phishReport }, database)).report
        .snapshot.analysis,
    ).toEqual(analysis.analysis.snapshot);
    for (const id of fixture.connections) {
      const c = await readDefensiveConnection({ id }, database);
      expect(c.current.changed).toBe(false);
      expect(JSON.stringify(c)).not.toContain("SYNTHETIC_NATIVE_EMAIL_BODY");
    }
    for (const table of [
      "sessions",
      "recall_schedules",
      "recall_review_sessions",
      "recall_quiz_attempts",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
  } finally {
    client.close();
    vi.unstubAllGlobals();
  }
});
