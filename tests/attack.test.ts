import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { expect, it, vi, afterEach } from "vitest";
vi.mock("../src/lib/feed-network", async (original) => ({
  ...(await original<typeof import("../src/lib/feed-network")>()),
  fetchPublicFeed: vi.fn(),
}));
import { fetchPublicFeed, SourceHttpError } from "../src/lib/feed-network";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { normalizeAttack } from "../src/services/attack-normalization";
import {
  fetchAttack,
  importAttack,
  listAttack,
  listAttackLinks,
  saveAttackLink,
} from "../src/services/attack";
import { ATTACK_SOURCE, ATTACK_RELEASE } from "../src/lib/attack";
import { demonstrationAttack } from "./fixtures/attack";
const now = new Date("2026-12-01T12:00:00Z");
afterEach(() => vi.clearAllMocks());
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
it("validates STIX identity, domain, release, parent/tactic references and safe original links", () => {
  const source = demonstrationAttack(),
    result = normalizeAttack(source);
  expect(result.rows).toHaveLength(3);
  expect(result.rows.find((r) => r.id === "T1059.001")).toMatchObject({
    parentId: "T1059",
    tactics: '["TA0002"]',
    release: ATTACK_RELEASE,
  });
  for (const mutate of [
    (b: typeof source) => {
      b.objects[0].x_mitre_version = "999";
    },
    (b: typeof source) => {
      b.objects.push(b.objects[2]);
    },
    (b: typeof source) => {
      b.objects.splice(2, 1);
    },
    (b: typeof source) => {
      b.objects[1].x_mitre_shortname = "missing";
    },
    (b: typeof source) => {
      b.objects[2].external_references![0].url =
        "https://attacker.example/T1059";
    },
    (b: typeof source) => {
      b.objects[2].x_mitre_domains = ["mobile-attack"];
    },
  ]) {
    const changed = structuredClone(source);
    mutate(changed);
    expect(() => normalizeAttack(changed)).toThrow();
  }
});
it("uses only the fixed bounded pinned transport and rejects an altered release checksum", async () => {
  vi.mocked(fetchPublicFeed).mockResolvedValue(
    JSON.stringify(demonstrationAttack()),
  );
  await expect(fetchAttack()).rejects.toThrow("digest mismatch");
  expect(fetchPublicFeed).toHaveBeenCalledWith(
    ATTACK_SOURCE,
    [ATTACK_SOURCE],
    60000,
    64 * 1024 * 1024,
  );
});
it("imports atomically, persists cooldowns and preserves references/links after invalid and rate-limited responses", async () => {
  const { client, database } = await fixture();
  try {
    const fetcher = vi.fn(async () => demonstrationAttack());
    let time = now;
    const clock = () => time;
    expect((await importAttack(database, fetcher, clock)).outcome).toBe("ok");
    const first = await listAttack({}, database);
    expect(first.total).toBe(3);
    expect(first.catalog?.release).toBe("20.1");
    await expect(importAttack(database, fetcher, clock)).rejects.toMatchObject({
      status: 429,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    time = new Date(now.getTime() + 86400000);
    expect(
      (await importAttack(database, async () => ({}), clock)).outcome,
    ).toBe("error");
    expect((await listAttack({}, database)).items).toEqual(first.items);
    time = new Date(time.getTime() + 86400000);
    await importAttack(
      database,
      async () => {
        throw new SourceHttpError(429, "259200");
      },
      clock,
    );
    expect(
      Date.parse((await listAttack({}, database)).catalog!.nextAttemptAt!),
    ).toBeGreaterThanOrEqual(time.getTime() + 86400000);
  } finally {
    client.close();
  }
});
it("fences expired or replaced import owners without applying stale results", async () => {
  const { client, database } = await fixture();
  try {
    let time = now;
    await expect(
      importAttack(
        database,
        async () => {
          time = new Date(now.getTime() + 120001);
          return demonstrationAttack();
        },
        () => time,
      ),
    ).rejects.toThrow("ownership expired");
    expect((await listAttack({}, database)).total).toBe(0);
  } finally {
    client.close();
  }
});
it("searches literal metadata and filters kind, tactic, revoked/deprecated data with pagination beyond 100", async () => {
  const { client, database } = await fixture();
  try {
    const normalized = normalizeAttack(demonstrationAttack());
    await database.insert(schema.attackEntries).values(normalized.rows);
    const row = normalized.rows.find((r) => r.id === "T1059")!;
    for (let i = 0; i < 103; i++)
      await database.insert(schema.attackEntries).values({
        ...row,
        id: "T" + (2000 + i),
        stixId: "attack-pattern--" + crypto.randomUUID(),
        name: "Synthetic " + i,
        revoked: i === 0,
      });
    expect((await listAttack({ query: "%' OR 1=1 --" }, database)).total).toBe(
      0,
    );
    expect(
      (await listAttack({ kind: "subtechnique", tactic: "TA0002" }, database))
        .total,
    ).toBe(1);
    expect((await listAttack({ page: 6 }, database)).items.length).toBe(5);
    expect((await listAttack({ inactive: true }, database)).total).toBe(106);
  } finally {
    client.close();
  }
});
it("requires actual research and existing active IDs, explicit confirmation and evidence rationale; fences stale source and mapping revisions", async () => {
  const { client, database } = await fixture();
  try {
    await importAttack(
      database,
      async () => demonstrationAttack(),
      () => now,
    );
    const target = { targetKind: "cve", targetId: "CVE-2099-99999" };
    await expect(listAttackLinks(target, database)).rejects.toMatchObject({
      status: 404,
    });
    await database
      .insert(schema.cveRecords)
      .values({ id: target.targetId, snapshot: "stored synthetic content" });
    const context = await listAttackLinks(target, database);
    const input = {
      ...target,
      action: "link",
      attackId: "T1059.001",
      sourceToken: context.sourceToken,
      revision: 0,
      assessment: "hypothesis",
      rationale: "<script>literal hypothesis</script>",
      confirmed: true,
    };
    await expect(
      saveAttackLink({ ...input, confirmed: false }, database),
    ).rejects.toThrow();
    await expect(
      saveAttackLink({ ...input, attackId: "T9999" }, database),
    ).rejects.toMatchObject({ status: 400 });
    await saveAttackLink(input, database, now);
    await expect(saveAttackLink(input, database)).rejects.toThrow(
      "another view",
    );
    expect((await listAttackLinks(target, database)).items[0]).toMatchObject({
      assessment: "hypothesis",
      revision: 1,
      sourceChanged: false,
    });
    await database
      .update(schema.cveRecords)
      .set({ snapshot: "changed synthetic source" })
      .where(eq(schema.cveRecords.id, target.targetId));
    expect(
      (await listAttackLinks(target, database)).items[0].sourceChanged,
    ).toBe(true);
    await expect(
      saveAttackLink({ ...input, revision: 1 }, database),
    ).rejects.toThrow("Research changed");
    const current = await listAttackLinks(target, database);
    await saveAttackLink(
      {
        ...input,
        revision: 1,
        sourceToken: current.sourceToken,
        assessment: "supported",
      },
      database,
    );
    await database
      .update(schema.attackEntries)
      .set({ revoked: true })
      .where(eq(schema.attackEntries.id, "T1059"));
    await expect(
      saveAttackLink(
        { ...input, sourceToken: current.sourceToken, attackId: "T1059" },
        database,
      ),
    ).rejects.toThrow("revoked");
    expect((await listAttackLinks(target, database)).items[0].assessment).toBe(
      "supported",
    );
  } finally {
    client.close();
  }
});
it("retains note links and flags changed note revisions without sending private content externally", async () => {
  const { client, database } = await fixture();
  try {
    await importAttack(
      database,
      async () => demonstrationAttack(),
      () => now,
    );
    const id = crypto.randomUUID(),
      target = { targetKind: "note", targetId: id };
    await database.insert(schema.notes).values({
      id,
      title: "Synthetic note",
      body: "private synthetic evidence",
      tags: "",
      createdAt: now.toISOString(),
      revision: 1,
    });
    const read = await listAttackLinks(target, database);
    await saveAttackLink(
      {
        ...target,
        action: "link",
        attackId: "TA0002",
        sourceToken: read.sourceToken,
        revision: 0,
        assessment: "supported",
        rationale: "User evidence explanation",
        confirmed: true,
      },
      database,
    );
    await database
      .update(schema.notes)
      .set({ revision: 2 })
      .where(eq(schema.notes.id, id));
    expect(
      (await listAttackLinks(target, database)).items[0].sourceChanged,
    ).toBe(true);
    expect(fetchPublicFeed).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("rolls back a catalog write failure without leaving a partial reference set", async () => {
  const { client, database } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER synthetic_catalog_failure BEFORE INSERT ON attack_entries WHEN NEW.id='T1059' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      importAttack(
        database,
        async () => demonstrationAttack(),
        () => now,
      ),
    ).rejects.toThrow();
    expect((await listAttack({}, database)).total).toBe(0);
  } finally {
    client.close();
  }
});
it("rejects a replaced import owner and preserves the newer coordination row", async () => {
  const { client, database } = await fixture();
  try {
    await expect(
      importAttack(
        database,
        async () => {
          await database
            .update(schema.attackCatalogState)
            .set({
              owner: "newer-worker",
              expiresAt: new Date(now.getTime() + 120000).toISOString(),
            })
            .where(eq(schema.attackCatalogState.id, "enterprise"));
          return demonstrationAttack();
        },
        () => now,
      ),
    ).rejects.toThrow("ownership expired");
    expect(
      (await database.select().from(schema.attackCatalogState))[0].owner,
    ).toBe("newer-worker");
    expect((await listAttack({}, database)).total).toBe(0);
  } finally {
    client.close();
  }
});
it("bounds reference copies and the per-research mapping count without deleting existing assessments", async () => {
  expect(() =>
    normalizeAttack({
      ...demonstrationAttack(),
      objects: Array(40001).fill({}),
    }),
  ).toThrow();
  const { client, database } = await fixture();
  try {
    const rows = normalizeAttack(demonstrationAttack()).rows;
    await database.insert(schema.attackEntries).values(rows);
    const template = rows.find((r) => r.id === "T1059")!;
    const added = Array.from({ length: 50 }, (_, i) => ({
      ...template,
      id: "T" + (2000 + i),
      stixId: "attack-pattern--" + crypto.randomUUID(),
    }));
    for (const row of added)
      await database.insert(schema.attackEntries).values(row);
    const target = { targetKind: "cve", targetId: "CVE-2099-99999" };
    await database.insert(schema.cveRecords).values({ id: target.targetId });
    const { sourceToken } = await listAttackLinks(target, database);
    await database.insert(schema.attackLinks).values(
      added.map((entry) => ({
        ...target,
        attackId: entry.id,
        sourceToken,
        revision: 1,
        assessment: "hypothesis",
        rationale: "Synthetic capped mapping",
        release: "20.1",
        updatedAt: now.toISOString(),
      })),
    );
    await expect(
      saveAttackLink(
        {
          ...target,
          action: "link",
          attackId: "T1059",
          sourceToken,
          revision: 0,
          assessment: "hypothesis",
          rationale: "Beyond cap",
          confirmed: true,
        },
        database,
      ),
    ).rejects.toThrow("50 per target");
    expect((await listAttackLinks(target, database)).items).toHaveLength(50);
  } finally {
    client.close();
  }
});
