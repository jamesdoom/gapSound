import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { mkdtemp, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readSoc, updateSoc, revealSocHint } from "../src/services/soc";
import { socCatalog } from "../src/lib/soc-scenarios";
import { socScenario, socHintAction } from "../src/lib/soc";
const now = new Date("2026-12-03T22:00:00.000Z");
async function fixture(index = 2) {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema });
  const scenario = socCatalog()[index],
    id = crypto.randomUUID();
  await updateSoc(
    {
      action: "start",
      id,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
    },
    database,
    now,
  );
  return { client, database, scenario, id };
}
const hint = (caseId: string, tier = 1) => ({
  id: crypto.randomUUID(),
  caseId,
  scenarioVersion: 1,
  tier,
});
afterEach(() => vi.unstubAllGlobals());
it("validates original progression content and every authored key/reference while preserving the legacy scenario bytes", () => {
  const catalog = socCatalog();
  expect(catalog.map((s) => s.difficulty)).toEqual([
    "beginner",
    "beginner",
    "intermediate",
    "advanced",
  ]);
  expect(catalog.slice(0, 2).every((s) => !s.hints)).toBe(true);
  for (const s of catalog.slice(2)) {
    expect(s.version).toBe(1);
    expect(s.logDataset).toBeUndefined();
    expect(s.hints).toHaveLength(3);
    expect(s.evidence).toHaveLength(8);
    expect(Buffer.byteLength(JSON.stringify(s))).toBeLessThan(32768);
    expect(
      socScenario.safeParse({
        ...s,
        hints: [
          { ...s.hints![0], evidenceIds: ["foreign"] },
          ...s.hints!.slice(1),
        ],
      }).success,
    ).toBe(false);
    expect(
      socScenario.safeParse({ ...s, hints: s.hints!.slice(1) }).success,
    ).toBe(false);
    for (const q of s.questions) {
      expect(q.choices.filter((c) => c.id === q.correctChoiceId)).toHaveLength(
        1,
      );
      expect(
        q.evidenceIds.every((id) => s.evidence.some((e) => e.id === id)),
      ).toBe(true);
      expect(q.choices.every((c) => c.explanation.length > 30)).toBe(true);
    }
  }
  // Fixed hashes protect the two previously released scenario snapshots.
  expect(
    catalog
      .slice(0, 2)
      .map((s) => createHash("sha256").update(JSON.stringify(s)).digest("hex")),
  ).toEqual([
    "5401dd1234c3613ad6209a6c06c2d16feb961187ed4264e464c69dc11375fecb",
    "37c8be25faa042a7ab88a0f191837723cced75a24ddb208c0857444b86c3e0d1",
  ]);
});
it("reveals only an explicit next hint, preserves answer/context revisions, and retries exactly without network calls", async () => {
  const { client, database, scenario, id } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const before = (await database.select().from(schema.socCases))[0];
    const view = (await readSoc({ id }, database)).view!;
    expect(view.hints).toEqual({ total: 3, revealed: [] });
    const publicText = JSON.stringify(await readSoc({ id }, database));
    expect(publicText).not.toContain(scenario.hints![0].text);
    expect(publicText).not.toContain("correctChoiceId");
    expect(publicText).not.toContain("explanation");
    await expect(revealSocHint(hint(id, 2), database, now)).rejects.toThrow(
      "progress changed",
    );
    const action = hint(id);
    await revealSocHint(action, database, now);
    await revealSocHint(action, database, new Date("2026-12-04T00:00:00Z"));
    expect(await database.select().from(schema.socHintReveals)).toHaveLength(1);
    expect((await database.select().from(schema.socCases))[0]).toEqual(before);
    const after = (await readSoc({ id }, database)).view!;
    expect(after.hints.revealed[0]).toMatchObject({
      ...scenario.hints![0],
      tier: 1,
      createdAt: now.toISOString(),
    });
    expect(JSON.stringify(after)).not.toContain(scenario.hints![1].text);
    await expect(
      revealSocHint({ ...action, tier: 2 }, database, now),
    ).rejects.toThrow("identifier");
    await expect(revealSocHint(hint(id), database, now)).rejects.toThrow(
      "progress changed",
    );
    // An answer save still accepts the original revision after an independent hint reveal.
    await updateSoc(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: { join: "ip" },
      },
      database,
      now,
    );
    await revealSocHint(hint(id, 2), database, now);
    await revealSocHint(hint(id, 3), database, now);
    expect((await readSoc({ id }, database)).view).toMatchObject({
      revision: 2,
      answers: { join: "ip" },
      hints: { total: 3 },
    });
    expect((await readSoc({ id }, database)).view!.hints.revealed).toHaveLength(
      3,
    );
    expect(fetcher).not.toHaveBeenCalled();
    for (const table of [
      "sessions",
      "recall_schedules",
      "scheduled_reviews",
      "soc_workspaces",
      "soc_reports",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
  } finally {
    client.close();
  }
});
it("grades every choice reproducibly for both difficulties, retains frozen explanations and never deducts hint points", async () => {
  for (const index of [2, 3]) {
    const { client, database, scenario, id } = await fixture(index);
    try {
      for (const tier of [1, 2, 3])
        await revealSocHint(hint(id, tier), database, now);
      const answers = Object.fromEntries(
        scenario.questions.map((q) => [q.id, q.correctChoiceId]),
      );
      const submit = {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers,
      };
      await updateSoc(submit, database, now);
      await updateSoc(submit, database, now);
      const completed = (await readSoc({ id }, database)).view!;
      expect(completed.result).toMatchObject({
        correct: scenario.questions.length,
        total: scenario.questions.length,
        summary: scenario.groundTruth,
      });
      for (const question of scenario.questions) {
        expect(
          completed.scenario.questions.find((q) => q.id === question.id)
            ?.choices,
        ).toEqual(question.choices);
        expect(
          completed.result!.items.find((q) => q.questionId === question.id)
            ?.evidenceIds,
        ).toEqual(question.evidenceIds);
      }
      expect((await readSoc({}, database)).catalog[index].progress).toEqual({
        completed: 1,
        ended: 0,
      });
      const frozen = await database.select().from(schema.socCases);
      await expect(revealSocHint(hint(id), database, now)).rejects.toThrow(
        "context changed",
      );
      expect(await database.select().from(schema.socCases)).toEqual(frozen);
      // Every distractor has a frozen explanation and produces the corresponding false item.
      for (const question of scenario.questions)
        for (const choice of question.choices.filter(
          (c) => c.id !== question.correctChoiceId,
        )) {
          const next = crypto.randomUUID();
          await updateSoc(
            {
              action: "start",
              id: next,
              scenarioId: scenario.id,
              scenarioVersion: 1,
            },
            database,
            now,
          );
          await updateSoc(
            {
              action: "submit",
              id: crypto.randomUUID(),
              caseId: next,
              revision: 1,
              answers: { ...answers, [question.id]: choice.id },
            },
            database,
            now,
          );
          const result = (await readSoc({ id: next }, database)).view!.result!;
          expect(result.correct).toBe(scenario.questions.length - 1);
          expect(
            result.items.find((i) => i.questionId === question.id),
          ).toMatchObject({
            correct: false,
            selectedChoiceId: choice.id,
            correctChoiceId: question.correctChoiceId,
          });
          expect(
            result.items.find((i) => i.questionId === question.id)!.explanation,
          ).toContain(choice.explanation);
        }
      expect((await readSoc({ id }, database)).view).toEqual(completed);
    } finally {
      client.close();
    }
  }
});
it("keeps ended cases ungraded and counts only matching catalog versions as completed", async () => {
  const { client, database, id } = await fixture();
  try {
    const action = hint(id);
    await revealSocHint(action, database, now);
    await updateSoc(
      { action: "abandon", id: crypto.randomUUID(), caseId: id, revision: 1 },
      database,
      now,
    );
    await revealSocHint(action, database, now); // receipt remains replayable after closure
    const ended = (await readSoc({ id }, database)).view!;
    expect(ended.result).toBeNull();
    expect(ended.hints.revealed).toHaveLength(1);
    expect(JSON.stringify(ended)).not.toContain("explanation");
    expect((await readSoc({}, database)).catalog[2].progress).toEqual({
      completed: 0,
      ended: 1,
    });
    await expect(revealSocHint(hint(id, 2), database, now)).rejects.toThrow(
      "context changed",
    );
    await database
      .update(schema.socCases)
      .set({ scenarioVersion: 2 })
      .where(eq(schema.socCases.id, id));
    // Catalog counts use exact versions, even though inspecting a corrupt identity fails closed.
    expect((await readSoc({}, database)).catalog[2].progress).toEqual({
      completed: 0,
      ended: 0,
    });
  } finally {
    client.close();
  }
});
it("fails closed for legacy/no-hint cases, unavailable versions, invalid IDs, extra fields and corrupted hint sequences", async () => {
  const { client, database, id } = await fixture(0);
  try {
    await expect(revealSocHint(hint(id), database, now)).rejects.toThrow(
      "no progressive hints",
    );
    await expect(
      revealSocHint({ ...hint(id), scenarioVersion: 2 }, database, now),
    ).rejects.toThrow("context changed");
    await expect(
      revealSocHint(hint(crypto.randomUUID()), database, now),
    ).rejects.toThrow("no longer exists");
    for (const input of [
      { ...hint(id), tier: 0 },
      { ...hint(id), tier: 4 },
      { ...hint(id), answers: {} },
      { ...hint(id), caseId: "bad" },
    ])
      expect(socHintAction.safeParse(input).success).toBe(false);
    await client.execute({
      sql: "INSERT INTO soc_hint_reveals VALUES(?,?,?,?,?)",
      args: [crypto.randomUUID(), id, 2, "0".repeat(64), now.toISOString()],
    });
    await expect(readSoc({ id }, database)).rejects.toThrow(
      "sequence is invalid",
    );
  } finally {
    client.close();
  }
});
it("rolls back failed reveals, serializes competing next-tier reveals and enforces SQL identity/tier bounds", async () => {
  const { client, database, id } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER fail_hint BEFORE INSERT ON soc_hint_reveals BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END",
    );
    const action = hint(id);
    await expect(revealSocHint(action, database, now)).rejects.toThrow();
    expect(await database.select().from(schema.socHintReveals)).toHaveLength(0);
    expect((await readSoc({ id }, database)).view!.revision).toBe(1);
    await client.execute("DROP TRIGGER fail_hint");
    const outcomes = await Promise.allSettled([
      revealSocHint(action, database, now),
      revealSocHint(hint(id), database, now),
    ]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await database.select().from(schema.socHintReveals)).toHaveLength(1);
    for (const tier of [0, 4])
      await expect(
        client.execute({
          sql: "INSERT INTO soc_hint_reveals VALUES(?,?,?,?,?)",
          args: [
            crypto.randomUUID(),
            id,
            tier,
            "0".repeat(64),
            now.toISOString(),
          ],
        }),
      ).rejects.toThrow();
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});

it("reads retained unavailable scenario versions and grades their frozen keys/hints rather than the current catalog", async () => {
  const { client, database, id, scenario } = await fixture();
  try {
    const prior = {
      ...scenario,
      version: 2,
      groundTruth: "Retained version-specific explanation.",
      hints: scenario.hints!.map((h, i) => ({
        ...h,
        text: "Retained hint " + (i + 1),
      })),
      questions: scenario.questions.map((q, i) =>
        i === 0 ? { ...q, correctChoiceId: q.choices[1].id } : q,
      ),
    };
    await database
      .update(schema.socCases)
      .set({ scenarioVersion: 2, snapshot: JSON.stringify(prior) })
      .where(eq(schema.socCases.id, id));
    await revealSocHint({ ...hint(id), scenarioVersion: 2 }, database, now);
    expect((await readSoc({ id }, database)).view!.hints.revealed[0].text).toBe(
      "Retained hint 1",
    );
    await updateSoc(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: Object.fromEntries(
          prior.questions.map((q) => [q.id, q.correctChoiceId]),
        ),
      },
      database,
      now,
    );
    const result = (await readSoc({ id }, database)).view!.result!;
    expect(result.summary).toBe(prior.groundTruth);
    expect(result.correct).toBe(prior.questions.length);
    expect(result.items[0].correctChoiceId).toBe(
      prior.questions[0].choices[1].id,
    );
    expect(
      (await readSoc({ id }, database)).catalog[2].progress.completed,
    ).toBe(0);
  } finally {
    client.close();
  }
});
it("upgrades a genuine pre-hint case database without rewriting old snapshots/results and adds no retroactive reveals", async () => {
  const directory = await mkdtemp(join(tmpdir(), "gapsound-pre-hints-"));
  const client = createClient({ url: ":memory:" });
  try {
    for (const file of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(file) && file.slice(0, 4) < "0027")
        await copyFile(join("migrations", file), join(directory, file));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema }),
      scenario = socCatalog()[0],
      id = crypto.randomUUID();
    await updateSoc(
      { action: "start", id, scenarioId: scenario.id, scenarioVersion: 1 },
      database,
      now,
    );
    await updateSoc(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: Object.fromEntries(
          scenario.questions.map((q) => [q.id, q.correctChoiceId]),
        ),
      },
      database,
      now,
    );
    const before = (await client.execute("SELECT * FROM soc_cases")).rows;
    expect(await migrateDatabase(client)).toEqual([
      "0027",
      "0028",
      "0029",
      "0030",
      "0031",
      "0032",
      "0033",
      "0034",
      "0035",
    ]);
    expect((await client.execute("SELECT * FROM soc_cases")).rows).toEqual(
      before,
    );
    const view = (await readSoc({ id }, database)).view!;
    expect(view.hints).toEqual({ total: 0, revealed: [] });
    expect(view.result!.correct).toBe(4);
    expect(await database.select().from(schema.socHintReveals)).toHaveLength(0);
    expect(await migrateDatabase(client)).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-hints-")
    )
      throw Error("Unexpected synthetic migration directory");
    await rm(target, { recursive: true, force: true });
  }
});
