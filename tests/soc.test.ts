import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readSoc, updateSoc } from "../src/services/soc";
import { socCatalog } from "../src/lib/soc-scenarios";
import { socScenario, socAction } from "../src/lib/soc";
const now = new Date("2026-12-03T18:00:00.000Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
const start = () => ({
  action: "start",
  id: crypto.randomUUID(),
  scenarioId: "suspicious-sign-in",
  scenarioVersion: 1,
});
const correct = () =>
  Object.fromEntries(
    socCatalog()[0].questions.map((q) => [q.id, q.correctChoiceId]),
  );
afterEach(() => vi.unstubAllGlobals());
it("starts only explicitly, hides authored keys/feedback, freezes an original scenario and retries start exactly without fetching", async () => {
  const { client, database } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const empty = await readSoc({}, database);
    expect(empty.view).toBeNull();
    expect(empty.history).toEqual([]);
    expect(empty.catalog[0]).toMatchObject({
      difficulty: "beginner",
      version: 1,
      evidenceCount: 7,
      questions: 4,
    });
    expect(JSON.stringify(empty)).not.toContain("correctChoiceId");
    const s = start();
    await updateSoc(s, database, now);
    await updateSoc(s, database, now);
    expect(await database.select().from(schema.socCases)).toHaveLength(1);
    expect(await database.select().from(schema.socActions)).toHaveLength(1);
    const a = (await readSoc({}, database)).view!;
    expect(a.scenario.evidence).toHaveLength(7);
    expect(a.result).toBeNull();
    expect(JSON.stringify(a)).not.toContain("explanation");
    expect(JSON.stringify(a)).not.toContain("groundTruth");
    expect(JSON.stringify(a)).not.toContain("correctChoiceId");
    expect(
      JSON.parse((await database.select().from(schema.socCases))[0].snapshot),
    ).toEqual(socCatalog()[0]);
    await expect(
      updateSoc({ ...s, scenarioVersion: 2 }, database, now),
    ).rejects.toThrow("identifier");
    await expect(updateSoc(start(), database, now)).rejects.toThrow(
      "already active",
    );
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("persists partial answers, normalizes retry hashes, refuses foreign choices/incomplete submission and fences stale drafts", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSoc(s, database, now);
    const save = {
      action: "save",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers: { conclusion: "investigate", limits: "unknown" },
    };
    await updateSoc(save, database, now);
    await updateSoc(
      { ...save, answers: { limits: "unknown", conclusion: "investigate" } },
      database,
      now,
    );
    const view = (await readSoc({}, database)).view!;
    expect(view.revision).toBe(2);
    expect(view.answers).toEqual(save.answers);
    expect(view.result).toBeNull();
    await expect(
      updateSoc({ ...save, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    for (const answers of [
      { conclusion: "not-a-choice" },
      { unknown: "investigate" },
      { conclusion: "e4-e5" },
    ])
      await expect(
        updateSoc(
          { ...save, id: crypto.randomUUID(), revision: 2, answers },
          database,
          now,
        ),
      ).rejects.toThrow("frozen scenario");
    await expect(
      updateSoc(
        { ...save, action: "submit", id: crypto.randomUUID(), revision: 2 },
        database,
        now,
      ),
    ).rejects.toThrow("every");
    expect(await database.select().from(schema.socActions)).toHaveLength(2);
    for (const table of [
      "sessions",
      "recall_schedules",
      "scheduled_reviews",
      "daily_briefings",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
  } finally {
    client.close();
  }
});
it("stores immutable deterministic results, explains wrong/correct choices and retains ended cases without revealing the key", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSoc(s, database, now);
    const submit = {
      action: "submit",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers: { ...correct(), conclusion: "theft" },
    };
    await updateSoc(submit, database, now);
    await updateSoc(submit, database, now);
    const final = (await readSoc({ id: s.id }, database)).view!;
    expect(final.status).toBe("completed");
    expect(final.result).toMatchObject({
      correct: 3,
      total: 4,
      policy: "soc-evidence-v1",
    });
    expect(final.result!.items[0]).toMatchObject({
      correct: false,
      selectedChoiceId: "theft",
      correctChoiceId: "investigate",
    });
    expect(final.result!.items[0].explanation).toContain("No supplied record");
    expect(final.result!.summary).toContain("unauthorized");
    await expect(
      updateSoc({ ...submit, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    const next = start();
    await updateSoc(next, database, now);
    await updateSoc(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: next.id,
        revision: 1,
        answers: { limits: "none" },
      },
      database,
      now,
    );
    await updateSoc(
      {
        action: "abandon",
        id: crypto.randomUUID(),
        caseId: next.id,
        revision: 2,
      },
      database,
      now,
    );
    const ended = (await readSoc({ id: next.id }, database)).view!;
    expect(ended.answers).toEqual({ limits: "none" });
    expect(ended.result).toBeNull();
    expect(ended.status).toBe("abandoned");
    expect((await readSoc({ id: s.id }, database)).view).toEqual(final);
  } finally {
    client.close();
  }
});
it("grades the frozen version rather than the current packaged catalog and preserves stored results on later reads", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSoc(s, database, now);
    const changed = socCatalog()[0];
    changed.version = 2;
    changed.questions[0].correctChoiceId = "ignore";
    changed.groundTruth = "Different authored version for regression.";
    await database
      .update(schema.socCases)
      .set({ snapshot: JSON.stringify(changed), scenarioVersion: 2 })
      .where(eq(schema.socCases.id, s.id));
    await updateSoc(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: s.id,
        revision: 1,
        answers: correct(),
      },
      database,
      now,
    );
    const a = await readSoc({}, database);
    expect(a.catalog[0].version).toBe(1);
    const final = (await readSoc({ id: s.id }, database)).view!;
    expect(final.scenarioVersion).toBe(2);
    expect(final.result!.correct).toBe(3);
    expect(final.result!.summary).toBe(changed.groundTruth);
    expect((await readSoc({ id: s.id }, database)).view!.result).toEqual(
      JSON.parse((await database.select().from(schema.socCases))[0].result!),
    );
  } finally {
    client.close();
  }
});
it("rolls back case start and answer/result updates if their action receipt cannot commit", async () => {
  const { client, database } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER reject_start BEFORE INSERT ON soc_actions WHEN NEW.kind='start' BEGIN SELECT RAISE(FAIL,'fixture receipt failure'); END",
    );
    await expect(updateSoc(start(), database, now)).rejects.toThrow();
    expect(await database.select().from(schema.socCases)).toHaveLength(0);
    await client.execute("DROP TRIGGER reject_start");
    const s = start();
    await updateSoc(s, database, now);
    await client.execute(
      "CREATE TRIGGER reject_progress BEFORE INSERT ON soc_actions WHEN NEW.kind IN ('save','submit') BEGIN SELECT RAISE(FAIL,'fixture receipt failure'); END",
    );
    for (const action of ["save", "submit"])
      await expect(
        updateSoc(
          {
            action,
            id: crypto.randomUUID(),
            caseId: s.id,
            revision: 1,
            answers: correct(),
          },
          database,
          now,
        ),
      ).rejects.toThrow();
    const a = (await readSoc({}, database)).view!;
    expect(a.revision).toBe(1);
    expect(a.answers).toEqual({});
    expect(a.result).toBeNull();
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("reserves revision/action headroom for final submission and retains every record at capacity", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSoc(s, database, now);
    await database
      .update(schema.socCases)
      .set({ revision: 90 })
      .where(eq(schema.socCases.id, s.id));
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<9799) INSERT INTO soc_actions(id,case_id,kind,request_hash,created_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,'save',?,? FROM n",
      args: [s.id, "0".repeat(64), now.toISOString()],
    });
    await expect(
      updateSoc(
        {
          action: "save",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 90,
          answers: {},
        },
        database,
        now,
      ),
    ).rejects.toThrow("reserved");
    await updateSoc(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: s.id,
        revision: 90,
        answers: correct(),
      },
      database,
      now,
    );
    expect((await readSoc({ id: s.id }, database)).view!.status).toBe(
      "completed",
    );
    await expect(updateSoc(start(), database, now)).rejects.toThrow("capacity");
  } finally {
    client.close();
  }
});
it("caps retained cases at 200 and paginates beyond twenty using sequence order across backward clock timestamps", async () => {
  const { client, database } = await fixture();
  try {
    for (let i = 0; i < 21; i++) {
      const s = start(),
        time = new Date(now.getTime() - i * 1000);
      await updateSoc(s, database, time);
      await updateSoc(
        {
          action: "abandon",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 1,
        },
        database,
        time,
      );
    }
    const second = await readSoc({ page: 2 }, database);
    expect(second.pagination).toEqual({ page: 2, totalPages: 2, total: 21 });
    expect(second.history).toHaveLength(1);
    expect(second.history[0].createdAt).toBe(now.toISOString());
    const [row] = await database.select().from(schema.socCases).limit(1);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<179) INSERT INTO soc_cases(id,scenario_id,scenario_version,snapshot,answers,revision,status,created_at,updated_at) SELECT printf('11111111-1111-4111-8111-%012x',x),?,1,?,'{}',1,'abandoned',?,? FROM n",
      args: [
        row.scenarioId,
        row.snapshot,
        now.toISOString(),
        now.toISOString(),
      ],
    });
    await expect(updateSoc(start(), database, now)).rejects.toThrow("capacity");
    expect((await readSoc({ page: 10 }, database)).history).toHaveLength(20);
  } finally {
    client.close();
  }
});
it("validates question/evidence identities, strict actions and queries, and byte-bounded SQL snapshots", async () => {
  const { client, database } = await fixture();
  try {
    expect(socAction.safeParse({ ...start(), score: 4 }).success).toBe(false);
    const scenario = socCatalog()[0];
    scenario.questions[0].evidenceIds = ["absent"];
    expect(socScenario.safeParse(scenario).success).toBe(false);
    for (const input of [{ page: 0 }, { id: "not-uuid" }, { extra: 1 }])
      await expect(readSoc(input, database)).rejects.toThrow();
    await expect(
      readSoc({ id: crypto.randomUUID() }, database),
    ).rejects.toThrow("no longer");
    const s = start();
    await updateSoc(s, database, now);
    await expect(
      database.update(schema.socCases).set({ snapshot: "x".repeat(32769) }),
    ).rejects.toThrow();
    await expect(
      database.update(schema.socCases).set({ answers: "x".repeat(2049) }),
    ).rejects.toThrow();
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
  } finally {
    client.close();
  }
});
