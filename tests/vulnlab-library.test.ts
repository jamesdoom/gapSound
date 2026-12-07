import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { createHash } from "node:crypto";
import { mkdtemp, copyFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";
import { vulnLabScenario, vulnLabHintAction } from "../src/lib/vulnlab";
import {
  readVulnLab,
  updateVulnLab,
  revealVulnLabHint,
} from "../src/services/vulnlab";
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
const start = (s = vulnLabCatalog()[2]) => ({
  action: "start",
  id: crypto.randomUUID(),
  scenarioId: s.id,
  scenarioVersion: s.version,
});
const answers = (s: ReturnType<typeof vulnLabCatalog>[number]) =>
  Object.fromEntries(s.questions.map((q) => [q.id, q.correctChoiceId]));
afterEach(() => vi.unstubAllGlobals());
it("preserves the original foundation bytes while covering every planned topic with bounded valid hints and distractor explanations", () => {
  const all = vulnLabCatalog();
  expect(all).toHaveLength(6);
  expect(
    createHash("sha256").update(JSON.stringify(all[0])).digest("hex"),
  ).toBe("0b01d0362ec4ee92b6d6974bde1c78d2b6f2a80fe5339280d4bb579efdf066fe");
  expect(all.map((s) => s.id)).toEqual([
    "invoice-ownership",
    "invoice-ownership",
    "quantity-boundary",
    "search-parameters",
    "comment-output",
    "diagnostic-redaction",
  ]);
  expect(all[0].hints).toBeUndefined();
  for (const s of all.slice(1)) {
    expect(s.hints).toHaveLength(3);
    expect(Buffer.byteLength(JSON.stringify(s))).toBeLessThan(32768);
    expect(vulnLabScenario.safeParse(s).success).toBe(true);
    for (const q of s.questions) {
      expect(q.choices).toHaveLength(3);
      for (const c of q.choices)
        expect(c.explanation.length).toBeGreaterThan(30);
    }
    const invalid = structuredClone(s);
    invalid.hints![0].evidenceIds = ["not-supplied"];
    expect(vulnLabScenario.safeParse(invalid).success).toBe(false);
  }
  expect(
    vulnLabHintAction.safeParse({
      id: crypto.randomUUID(),
      caseId: crypto.randomUUID(),
      scenarioVersion: 1,
      tier: 4,
    }).success,
  ).toBe(false);
});
it("reveals exactly three frozen hints with exact retries, version/tier fences and no answer, revision, grade or training changes", async () => {
  const { client, database } = await fixture();
  try {
    const net = vi.fn();
    vi.stubGlobal("fetch", net);
    const scenario = vulnLabCatalog()[2],
      s = start(scenario);
    await updateVulnLab(s, database);
    await updateVulnLab(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: s.id,
        revision: 1,
        answers: { finding: scenario.questions[0].choices[0].id },
      },
      database,
    );
    const before = (await client.execute("SELECT * FROM vulnlab_cases")).rows;
    let view = (await readVulnLab({}, database)).view!;
    expect(view.hints).toEqual({ total: 3, revealed: [] });
    expect(JSON.stringify(view)).not.toContain(scenario.hints![0].text);
    expect(JSON.stringify(view)).not.toContain('"correctChoiceId"');
    const request = {
      id: crypto.randomUUID(),
      caseId: s.id,
      scenarioVersion: 1,
      tier: 1,
    };
    await expect(
      revealVulnLabHint({ ...request, tier: 2 }, database),
    ).rejects.toThrow("progress changed");
    await expect(
      revealVulnLabHint({ ...request, scenarioVersion: 2 }, database),
    ).rejects.toThrow("context changed");
    await revealVulnLabHint(request, database);
    await revealVulnLabHint(request, database);
    await expect(
      revealVulnLabHint({ ...request, tier: 2 }, database),
    ).rejects.toThrow("identifier");
    view = (await readVulnLab({}, database)).view!;
    expect(view.hints.revealed.map((h) => h.text)).toEqual([
      scenario.hints![0].text,
    ]);
    expect(JSON.stringify(view)).not.toContain(scenario.hints![1].text);
    await revealVulnLabHint(
      { ...request, id: crypto.randomUUID(), tier: 2 },
      database,
    );
    await revealVulnLabHint(
      { ...request, id: crypto.randomUUID(), tier: 3 },
      database,
    );
    expect(
      await database.select().from(schema.vulnLabHintReveals),
    ).toHaveLength(3);
    expect((await client.execute("SELECT * FROM vulnlab_cases")).rows).toEqual(
      before,
    );
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(net).not.toHaveBeenCalled();
    await updateVulnLab(
      { action: "abandon", id: crypto.randomUUID(), caseId: s.id, revision: 2 },
      database,
    );
    await expect(
      revealVulnLabHint({ ...request, id: crypto.randomUUID() }, database),
    ).rejects.toThrow("context changed");
    await revealVulnLabHint(request, database); // Exact committed replay remains safe after ending.
    expect(
      (await readVulnLab({ id: s.id }, database)).view!.hints.revealed,
    ).toHaveLength(3);
  } finally {
    client.close();
  }
});
it("grades every authored option against its own frozen version and preserves independent per-version attempt counts", async () => {
  const { client, database } = await fixture();
  try {
    for (const scenario of vulnLabCatalog())
      for (const q of scenario.questions)
        for (const option of q.choices) {
          const s = start(scenario);
          await updateVulnLab(s, database);
          await updateVulnLab(
            {
              action: "submit",
              id: crypto.randomUUID(),
              caseId: s.id,
              revision: 1,
              answers: { ...answers(scenario), [q.id]: option.id },
            },
            database,
          );
          const view = (await readVulnLab({ id: s.id }, database)).view!;
          expect(view.result!.correct).toBe(
            option.id === q.correctChoiceId ? 4 : 3,
          );
          const item = view.result!.items.find((i) => i.questionId === q.id)!;
          expect(item.explanation).toContain(option.explanation);
          expect(item.evidenceIds).toEqual(q.evidenceIds);
          expect(view.result!.policy).toBe("vulnlab-static-v1");
          expect(view.hints.revealed).toEqual([]);
        }
    const state = await readVulnLab({}, database);
    expect(state.catalog.map((c) => c.progress.completed)).toEqual([
      12, 12, 12, 12, 12, 12,
    ]);
    expect(state.pagination.total).toBe(72);
  } finally {
    client.close();
  }
});
it("rejects inconsistent stored hint sequences and rolls back a failed reveal without touching answers", async () => {
  const { client, database } = await fixture();
  try {
    const s = start();
    await updateVulnLab(s, database);
    await client.execute(
      "CREATE TRIGGER reject_vulnlab_hint BEFORE INSERT ON vulnlab_hint_reveals BEGIN SELECT RAISE(ABORT,'synthetic hint failure'); END",
    );
    await expect(
      revealVulnLabHint(
        { id: crypto.randomUUID(), caseId: s.id, scenarioVersion: 1, tier: 1 },
        database,
      ),
    ).rejects.toThrow();
    expect((await readVulnLab({}, database)).view!.hints.revealed).toEqual([]);
    await client.execute("DROP TRIGGER reject_vulnlab_hint");
    await database.insert(schema.vulnLabHintReveals).values({
      id: crypto.randomUUID(),
      caseId: s.id,
      tier: 2,
      requestHash: "0".repeat(64),
      createdAt: new Date().toISOString(),
    });
    await expect(readVulnLab({}, database)).rejects.toMatchObject({
      status: 503,
    });
    expect(
      (await database.select().from(schema.vulnLabCases))[0],
    ).toMatchObject({ revision: 1, answers: "{}", result: null });
  } finally {
    client.close();
  }
});
it("upgrades genuine pre-hint VulnLab cases without rewriting frozen versions, answers or results or backfilling reveals", async () => {
  const directory = await mkdtemp(
    join(tmpdir(), "gapsound-pre-vulnlab-hints-"),
  );
  const client = createClient({ url: ":memory:" });
  try {
    for (const name of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) < "0031")
        await copyFile(join("migrations", name), join(directory, name));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema });
    const s = start(vulnLabCatalog()[0]);
    await updateVulnLab(s, database);
    await updateVulnLab(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: s.id,
        revision: 1,
        answers: answers(vulnLabCatalog()[0]),
      },
      database,
    );
    const active = start(vulnLabCatalog()[0]);
    await updateVulnLab(active, database);
    await updateVulnLab(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: active.id,
        revision: 1,
        answers: { boundary: "ownership" },
      },
      database,
    );
    const before = (
      await client.execute("SELECT * FROM vulnlab_cases ORDER BY seq")
    ).rows;
    expect(await migrateDatabase(client)).toEqual([
      "0031",
      "0032",
      "0033",
      "0034",
      "0035",
    ]);
    expect(
      (await client.execute("SELECT * FROM vulnlab_cases ORDER BY seq")).rows,
    ).toEqual(before);
    expect(await database.select().from(schema.vulnLabHintReveals)).toEqual([]);
    expect(
      (await readVulnLab({ id: s.id }, database)).view!.result!.correct,
    ).toBe(4);
    expect((await readVulnLab({}, database)).view!.hints).toEqual({
      total: 0,
      revealed: [],
    });
    await expect(
      revealVulnLabHint(
        {
          id: crypto.randomUUID(),
          caseId: active.id,
          scenarioVersion: 1,
          tier: 1,
        },
        database,
      ),
    ).rejects.toThrow("no progressive hints");
    expect(await migrateDatabase(client)).toEqual([]);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-vulnlab-hints-")
    )
      throw Error("Unexpected synthetic directory");
    await rm(target, { recursive: true, force: true });
  }
});
