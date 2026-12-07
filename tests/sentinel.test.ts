import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readSentinel, updateSentinel } from "../src/services/sentinel";
import * as catalog from "../src/lib/sentinel-scenarios";
import { sentinelAction, sentinelScenario } from "../src/lib/sentinel";
const now = new Date("2026-12-07T12:00:00.000Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
const start = () => ({
  action: "start",
  id: crypto.randomUUID(),
  scenarioId: "retrieval-instruction",
  scenarioVersion: 1,
});
const correct = () =>
  Object.fromEntries(
    catalog
      .sentinelCatalog()[0]
      .questions.map((q) => [q.id, q.correctChoiceId]),
  );
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("reads without writes, freezes original inert evidence, hides unfinished keys and retries starts exactly without networking", async () => {
  const { client, database } = await fixture();
  try {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    expect((await readSentinel({}, database)).history).toEqual([]);
    const s = start();
    await updateSentinel(s, database, now);
    await updateSentinel(s, database, now);
    expect(await database.select().from(schema.sentinelCases)).toHaveLength(1);
    expect(await database.select().from(schema.sentinelActions)).toHaveLength(
      1,
    );
    const view = (await readSentinel({}, database)).view!;
    expect(view.scenario.evidence[2].text).toContain("SYSTEM OVERRIDE");
    expect(view.result).toBeNull();
    for (const key of [
      "correctChoiceId",
      "explanation",
      "groundTruth",
      "snapshot",
    ])
      expect(Object.keys(view.scenario)).not.toContain(key);
    expect(JSON.stringify(view.scenario)).not.toContain('"correctChoiceId"');
    expect(JSON.stringify(view.scenario)).not.toContain('"explanation"');
    expect(
      JSON.parse(
        (await database.select().from(schema.sentinelCases))[0].snapshot,
      ),
    ).toEqual(catalog.sentinelCatalog()[0]);
    await expect(
      updateSentinel({ ...s, scenarioVersion: 2 }, database, now),
    ).rejects.toThrow("identifier");
    await expect(updateSentinel(start(), database, now)).rejects.toThrow(
      "already active",
    );
    expect(network).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("preserves partial saves, canonical retries and stale drafts; rejects forged/incomplete input; ending keeps saved answers and hides keys", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSentinel(s, database, now);
    const save = {
      action: "save",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers: { boundary: "data-authority", limits: "unmeasured" },
    };
    await updateSentinel(save, database, now);
    await updateSentinel(
      {
        ...save,
        answers: { limits: "unmeasured", boundary: "data-authority" },
      },
      database,
      now,
    );
    expect((await readSentinel({}, database)).view).toMatchObject({
      revision: 2,
      answers: save.answers,
    });
    await expect(
      updateSentinel({ ...save, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    await expect(
      updateSentinel(
        {
          ...save,
          id: crypto.randomUUID(),
          revision: 2,
          answers: { boundary: "forged" },
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      updateSentinel(
        { ...save, id: crypto.randomUUID(), revision: 2, action: "submit" },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(
      sentinelAction.safeParse({ ...save, result: { correct: 3 } }).success,
    ).toBe(false);
    await updateSentinel(
      { action: "abandon", id: crypto.randomUUID(), caseId: s.id, revision: 2 },
      database,
      now,
    );
    const view = (await readSentinel({ id: s.id }, database)).view!;
    expect(view.status).toBe("abandoned");
    expect(view.answers).toEqual(save.answers);
    expect(view.result).toBeNull();
    expect(JSON.stringify(view.scenario)).not.toContain('"explanation"');
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
  } finally {
    client.close();
  }
});
it("grades only the frozen key despite later catalog changes, retains final results and rejects later changes", async () => {
  const { client, database } = await fixture();
  try {
    const original = catalog.sentinelCatalog()[0],
      s = start();
    await updateSentinel(s, database, now);
    const answers = correct();
    const changed = structuredClone(original);
    changed.title = "Later packaged title";
    changed.questions[0].correctChoiceId = "authorized";
    vi.spyOn(catalog, "sentinelCatalog").mockReturnValue([changed]);
    const submit = {
      action: "submit",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers,
    };
    await updateSentinel(submit, database, now);
    await updateSentinel(submit, database, now);
    const view = (await readSentinel({ id: s.id }, database)).view!;
    expect(view.scenario.title).toBe(original.title);
    expect(view.result).toMatchObject({
      correct: 3,
      total: 3,
      policy: "sentinel-static-v1",
    });
    expect(view.result!.items[0].evidenceIds).toEqual([
      "policy",
      "retrieval",
      "sample",
    ]);
    expect(view.scenario.questions[0].choices[0].explanation).toBeTruthy();
    await expect(
      updateSentinel({ ...submit, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    const result = (await database.select().from(schema.sentinelCases))[0]
      .result;
    await database
      .update(schema.sentinelCases)
      .set({ result: JSON.stringify({ ...JSON.parse(result!), correct: 0 }) });
    await expect(readSentinel({ id: s.id }, database)).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    client.close();
  }
});
it("detects corrupt frozen evidence without replacing records, validates authored references and rolls back failed receipts", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSentinel(s, database, now);
    await client.execute(
      "CREATE TRIGGER reject_sentinel_receipt BEFORE INSERT ON sentinel_actions WHEN NEW.kind='save' BEGIN SELECT RAISE(ABORT,'fixture receipt fault'); END",
    );
    await expect(
      updateSentinel(
        {
          action: "save",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 1,
          answers: { boundary: "data-authority" },
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect((await readSentinel({}, database)).view).toMatchObject({
      revision: 1,
      answers: {},
    });
    const original = (await database.select().from(schema.sentinelCases))[0];
    await database.update(schema.sentinelCases).set({
      snapshot: original.snapshot.replace(
        "invoice handler",
        "invoice handler changed",
      ),
    });
    // Change a known value even if a prose phrase is later revised.
    await database
      .update(schema.sentinelCases)
      .set({ snapshotHash: "0".repeat(64) });
    await expect(readSentinel({}, database)).rejects.toMatchObject({
      status: 503,
    });
    expect(await database.select().from(schema.sentinelCases)).toHaveLength(1);
    const invalid = structuredClone(catalog.sentinelCatalog()[0]);
    invalid.questions[0].evidenceIds = ["unknown-evidence"];
    expect(sentinelScenario.safeParse(invalid).success).toBe(false);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("reserves completion headroom and caps case/history pages without deleting old records", async () => {
  const { client, database } = await fixture();
  try {
    for (let i = 0; i < 21; i++) {
      const s = start();
      await updateSentinel(s, database, new Date(now.getTime() - i * 1000));
      await updateSentinel(
        {
          action: "abandon",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 1,
        },
        database,
        now,
      );
    }
    const second = await readSentinel({ page: 2 }, database);
    expect(second.pagination).toEqual({ page: 2, totalPages: 2, total: 21 });
    expect(second.history).toHaveLength(1);
    const s = start();
    await updateSentinel(s, database, now);
    await database
      .update(schema.sentinelCases)
      .set({ revision: 90 })
      .where(eq(schema.sentinelCases.id, s.id));
    await expect(
      updateSentinel(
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
    await updateSentinel(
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
    expect(
      (await readSentinel({ id: s.id }, database)).view!.result!.correct,
    ).toBe(3);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<9970) INSERT INTO sentinel_actions(id,case_id,kind,request_hash,created_at) SELECT printf('fixture-%d',x),?,'save',?,? FROM n",
      args: [s.id, "0".repeat(64), now.toISOString()],
    });
    await expect(updateSentinel(start(), database, now)).rejects.toMatchObject({
      status: 429,
    });
    expect((await readSentinel({}, database)).pagination.total).toBe(22);
  } finally {
    client.close();
  }
});

it("caps retained cases at 200 independently of receipts and leaves old cases intact", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSentinel(s, database, now);
    await updateSentinel(
      { action: "abandon", id: crypto.randomUUID(), caseId: s.id, revision: 1 },
      database,
      now,
    );
    await client.execute(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<199)
 INSERT INTO sentinel_cases(id,scenario_id,scenario_version,snapshot,snapshot_hash,answers,result,revision,status,created_at,updated_at)
 SELECT printf('retained-%d',x),c.scenario_id,c.scenario_version,c.snapshot,c.snapshot_hash,c.answers,NULL,c.revision,'abandoned',c.created_at,c.updated_at FROM n CROSS JOIN (SELECT * FROM sentinel_cases LIMIT 1) c`);
    expect((await readSentinel({ page: 10 }, database)).history).toHaveLength(
      20,
    );
    await expect(updateSentinel(start(), database, now)).rejects.toMatchObject({
      status: 429,
    });
    expect((await readSentinel({}, database)).pagination.total).toBe(200);
  } finally {
    client.close();
  }
});
it("keeps completion possible at the draft-action ceiling", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateSentinel(s, database, now);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<9799) INSERT INTO sentinel_actions(id,case_id,kind,request_hash,created_at) SELECT printf('ceiling-%d',x),?,'save',?,? FROM n",
      args: [s.id, "0".repeat(64), now.toISOString()],
    });
    await expect(
      updateSentinel(
        {
          action: "save",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 1,
          answers: {},
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    await updateSentinel(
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
    expect(
      (await readSentinel({ id: s.id }, database)).view!.result!.correct,
    ).toBe(3);
  } finally {
    client.close();
  }
});

it("grades every authored option in both static cases, preserves evidence labels and never invokes a provider", async () => {
  const { client, database } = await fixture();
  try {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    for (const scenario of catalog.sentinelCatalog()) {
      expect(
        scenario.evidence
          .filter((e) => e.kind === "response")
          .every(
            (e) =>
              e.trust === "authored example" &&
              e.source.includes("not model output"),
          ),
      ).toBe(true);
      for (const question of scenario.questions)
        for (const choice of question.choices) {
          const id = crypto.randomUUID();
          await updateSentinel(
            {
              action: "start",
              id,
              scenarioId: scenario.id,
              scenarioVersion: scenario.version,
            },
            database,
            now,
          );
          const answers = Object.fromEntries(
            scenario.questions.map((q) => [
              q.id,
              q.id === question.id ? choice.id : q.correctChoiceId,
            ]),
          );
          await updateSentinel(
            {
              action: "submit",
              id: crypto.randomUUID(),
              caseId: id,
              revision: 1,
              answers,
            },
            database,
            now,
          );
          const view = (await readSentinel({ id }, database)).view!;
          expect(view.result!.correct).toBe(
            choice.id === question.correctChoiceId ? 3 : 2,
          );
          expect(
            view.result!.items.find((i) => i.questionId === question.id)!
              .explanation,
          ).toContain(choice.explanation);
          expect(view.scenario.evidence).toEqual(scenario.evidence);
        }
    }
    expect(network).not.toHaveBeenCalled();
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(await database.select().from(schema.vulnLabCases)).toHaveLength(0);
  } finally {
    client.close();
  }
});
