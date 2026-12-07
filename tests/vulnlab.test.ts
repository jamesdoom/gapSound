import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readVulnLab, updateVulnLab } from "../src/services/vulnlab";
import * as catalog from "../src/lib/vulnlab-scenarios";
import { vulnLabAction, vulnLabScenario } from "../src/lib/vulnlab";
const now = new Date("2026-12-07T12:00:00.000Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
const start = () => ({
  action: "start",
  id: crypto.randomUUID(),
  scenarioId: "invoice-ownership",
  scenarioVersion: 1,
});
const correct = () =>
  Object.fromEntries(
    catalog.vulnLabCatalog()[0].questions.map((q) => [q.id, q.correctChoiceId]),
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
    expect((await readVulnLab({}, database)).history).toEqual([]);
    const s = start();
    await updateVulnLab(s, database, now);
    await updateVulnLab(s, database, now);
    expect(await database.select().from(schema.vulnLabCases)).toHaveLength(1);
    expect(await database.select().from(schema.vulnLabActions)).toHaveLength(1);
    const view = (await readVulnLab({}, database)).view!;
    expect(view.scenario.evidence[0].text).toContain("WHERE id = ?");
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
        (await database.select().from(schema.vulnLabCases))[0].snapshot,
      ),
    ).toEqual(catalog.vulnLabCatalog()[0]);
    await expect(
      updateVulnLab({ ...s, scenarioVersion: 2 }, database, now),
    ).rejects.toThrow("identifier");
    await expect(updateVulnLab(start(), database, now)).rejects.toThrow(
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
    await updateVulnLab(s, database, now);
    const save = {
      action: "save",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers: { boundary: "ownership", limits: "unknown" },
    };
    await updateVulnLab(save, database, now);
    await updateVulnLab(
      { ...save, answers: { limits: "unknown", boundary: "ownership" } },
      database,
      now,
    );
    expect((await readVulnLab({}, database)).view).toMatchObject({
      revision: 2,
      answers: save.answers,
    });
    await expect(
      updateVulnLab({ ...save, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    await expect(
      updateVulnLab(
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
      updateVulnLab(
        { ...save, id: crypto.randomUUID(), revision: 2, action: "submit" },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(
      vulnLabAction.safeParse({ ...save, result: { correct: 4 } }).success,
    ).toBe(false);
    await updateVulnLab(
      { action: "abandon", id: crypto.randomUUID(), caseId: s.id, revision: 2 },
      database,
      now,
    );
    const view = (await readVulnLab({ id: s.id }, database)).view!;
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
    const original = catalog.vulnLabCatalog()[0],
      s = start();
    await updateVulnLab(s, database, now);
    const answers = correct();
    const changed = structuredClone(original);
    changed.title = "Later packaged title";
    changed.questions[0].correctChoiceId = "uuid";
    vi.spyOn(catalog, "vulnLabCatalog").mockReturnValue([changed]);
    const submit = {
      action: "submit",
      id: crypto.randomUUID(),
      caseId: s.id,
      revision: 1,
      answers,
    };
    await updateVulnLab(submit, database, now);
    await updateVulnLab(submit, database, now);
    const view = (await readVulnLab({ id: s.id }, database)).view!;
    expect(view.scenario.title).toBe(original.title);
    expect(view.result).toMatchObject({
      correct: 4,
      total: 4,
      policy: "vulnlab-static-v1",
    });
    expect(view.result!.items[0].evidenceIds).toEqual([
      "handler",
      "session",
      "model",
    ]);
    expect(view.scenario.questions[0].choices[0].explanation).toBeTruthy();
    await expect(
      updateVulnLab({ ...submit, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    const result = (await database.select().from(schema.vulnLabCases))[0]
      .result;
    await database
      .update(schema.vulnLabCases)
      .set({ result: JSON.stringify({ ...JSON.parse(result!), correct: 0 }) });
    await expect(readVulnLab({ id: s.id }, database)).rejects.toMatchObject({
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
    await updateVulnLab(s, database, now);
    await client.execute(
      "CREATE TRIGGER reject_vulnlab_receipt BEFORE INSERT ON vulnlab_actions WHEN NEW.kind='save' BEGIN SELECT RAISE(ABORT,'fixture receipt fault'); END",
    );
    await expect(
      updateVulnLab(
        {
          action: "save",
          id: crypto.randomUUID(),
          caseId: s.id,
          revision: 1,
          answers: { boundary: "ownership" },
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect((await readVulnLab({}, database)).view).toMatchObject({
      revision: 1,
      answers: {},
    });
    const original = (await database.select().from(schema.vulnLabCases))[0];
    await database.update(schema.vulnLabCases).set({
      snapshot: original.snapshot.replace(
        "invoice handler",
        "invoice handler changed",
      ),
    });
    // Change a known value even if a prose phrase is later revised.
    await database
      .update(schema.vulnLabCases)
      .set({ snapshotHash: "0".repeat(64) });
    await expect(readVulnLab({}, database)).rejects.toMatchObject({
      status: 503,
    });
    expect(await database.select().from(schema.vulnLabCases)).toHaveLength(1);
    const invalid = structuredClone(catalog.vulnLabCatalog()[0]);
    invalid.questions[0].evidenceIds = ["unknown-evidence"];
    expect(vulnLabScenario.safeParse(invalid).success).toBe(false);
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
      await updateVulnLab(s, database, new Date(now.getTime() - i * 1000));
      await updateVulnLab(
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
    const second = await readVulnLab({ page: 2 }, database);
    expect(second.pagination).toEqual({ page: 2, totalPages: 2, total: 21 });
    expect(second.history).toHaveLength(1);
    const s = start();
    await updateVulnLab(s, database, now);
    await database
      .update(schema.vulnLabCases)
      .set({ revision: 90 })
      .where(eq(schema.vulnLabCases.id, s.id));
    await expect(
      updateVulnLab(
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
    await updateVulnLab(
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
      (await readVulnLab({ id: s.id }, database)).view!.result!.correct,
    ).toBe(4);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<9970) INSERT INTO vulnlab_actions(id,case_id,kind,request_hash,created_at) SELECT printf('fixture-%d',x),?,'save',?,? FROM n",
      args: [s.id, "0".repeat(64), now.toISOString()],
    });
    await expect(updateVulnLab(start(), database, now)).rejects.toMatchObject({
      status: 429,
    });
    expect((await readVulnLab({}, database)).pagination.total).toBe(22);
  } finally {
    client.close();
  }
});

it("caps retained cases at 200 independently of receipts and leaves old cases intact", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateVulnLab(s, database, now);
    await updateVulnLab(
      { action: "abandon", id: crypto.randomUUID(), caseId: s.id, revision: 1 },
      database,
      now,
    );
    await client.execute(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<199)
 INSERT INTO vulnlab_cases(id,scenario_id,scenario_version,snapshot,snapshot_hash,answers,result,revision,status,created_at,updated_at)
 SELECT printf('retained-%d',x),c.scenario_id,c.scenario_version,c.snapshot,c.snapshot_hash,c.answers,NULL,c.revision,'abandoned',c.created_at,c.updated_at FROM n CROSS JOIN (SELECT * FROM vulnlab_cases LIMIT 1) c`);
    expect((await readVulnLab({ page: 10 }, database)).history).toHaveLength(
      20,
    );
    await expect(updateVulnLab(start(), database, now)).rejects.toMatchObject({
      status: 429,
    });
    expect((await readVulnLab({}, database)).pagination.total).toBe(200);
  } finally {
    client.close();
  }
});
it("keeps completion possible at the draft-action ceiling", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateVulnLab(s, database, now);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<9799) INSERT INTO vulnlab_actions(id,case_id,kind,request_hash,created_at) SELECT printf('ceiling-%d',x),?,'save',?,? FROM n",
      args: [s.id, "0".repeat(64), now.toISOString()],
    });
    await expect(
      updateVulnLab(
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
    await updateVulnLab(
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
      (await readVulnLab({ id: s.id }, database)).view!.result!.correct,
    ).toBe(4);
  } finally {
    client.close();
  }
});
