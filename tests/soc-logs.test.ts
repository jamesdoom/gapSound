import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, readdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { readSoc, updateSoc } from "../src/services/soc";
import { readSocLogs } from "../src/services/soc-logs";
import { packagedSocLogs, socLogDigest } from "../src/lib/soc-log-data";
import {
  normalizeSocLogs,
  rawSocLog,
  socLogQuery,
  socLogSet,
} from "../src/lib/soc-logs";
const now = new Date("2026-12-03T19:00:00.000Z");
const start = () => ({
  action: "start",
  id: crypto.randomUUID(),
  scenarioId: "harbor-lantern-logs",
  scenarioVersion: 1,
});
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    action = start();
  await updateSoc(action, database, now);
  return { client, database, id: action.id };
}
afterEach(() => vi.unstubAllGlobals());
it("normalizes all six strict formats deterministically with unique identities and documentation addresses", () => {
  const set = packagedSocLogs();
  expect(set.records).toHaveLength(155);
  expect([...new Set(set.records.map((r) => r.kind))].sort()).toEqual([
    "authentication",
    "cloud",
    "dns",
    "endpoint",
    "firewall",
    "http",
  ]);
  expect(socLogDigest(packagedSocLogs())).toBe(socLogDigest(set));
  expect(set.records.find((r) => r.id === "auth-4")).toMatchObject({
    at: "2026-01-07T09:01:00.000Z",
    evidenceIds: ["e4"],
  });
  const raw = {
    id: "offset",
    kind: "http",
    at: "2026-03-08T01:30:00-05:00",
    asset: "web.example",
    evidenceIds: [],
    actor: "synthetic",
    sourceIp: "192.0.2.8",
    method: "GET",
    path: "/health",
    status: 200,
  };
  const normalized = normalizeSocLogs("offsets", 1, [
    raw,
    { ...raw, id: "later", at: "2026-03-08T03:30:00-04:00" },
  ]);
  expect(normalized.records.map((r) => r.at)).toEqual([
    "2026-03-08T06:30:00.000Z",
    "2026-03-08T07:30:00.000Z",
  ]);
  for (const changed of [
    { ...raw, at: "2026-03-08T01:30:00" },
    { ...raw, at: "2026-03-08T01:30:00.0001Z" },
    { ...raw, sourceIp: "127.0.0.1" },
    { ...raw, sourceIp: "8.8.8.8" },
    { ...raw, unexpected: "x" },
    { ...raw, kind: "shell" },
    { ...raw, status: 900 },
  ])
    expect(rawSocLog.safeParse(changed).success).toBe(false);
  expect(
    rawSocLog.safeParse({
      id: "dns",
      kind: "dns",
      at: now.toISOString(),
      asset: "resolver.example",
      evidenceIds: [],
      actor: "synthetic",
      query: "test.example",
      answer: "192.0.2.2",
      rcode: "NXDOMAIN",
    }).success,
  ).toBe(false);
  expect(() => normalizeSocLogs("duplicates", 1, [raw, raw])).toThrow();
  expect(() =>
    normalizeSocLogs(
      "many",
      1,
      Array.from({ length: 501 }, (_, i) => ({ ...raw, id: "event-" + i })),
    ),
  ).toThrow();
  const crowded = {
    ...set,
    records: Array.from({ length: 51 }, (_, i) => ({
      ...set.records[0],
      id: "asset-" + i,
      asset: `host-${i}.example`,
    })),
  };
  expect(socLogSet.safeParse(crowded).success).toBe(false);
});
it("captures immutable data atomically and reads only bounded metadata/events without keys, writes or network calls", async () => {
  const { client, database, id } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const before = await client.execute("SELECT total_changes() AS n"),
      state = await readSoc({ id }, database);
    const logs = await readSocLogs({ caseId: id }, database);
    const after = await client.execute("SELECT total_changes() AS n");
    expect(before.rows).toEqual(after.rows);
    expect(logs.manifest?.total).toBe(155);
    expect(logs.items).toHaveLength(20);
    expect(logs.pagination).toEqual({ page: 1, totalPages: 8, total: 155 });
    expect(logs.facets.kinds).toHaveLength(6);
    expect(logs.facets.assets.length).toBeLessThanOrEqual(50);
    expect(JSON.stringify(logs)).not.toContain("correctChoiceId");
    expect(JSON.stringify(state.view)).not.toContain("groundTruth");
    expect(fetcher).not.toHaveBeenCalled();
    const [saved] = await database.select().from(schema.socLogSnapshots);
    expect(saved.sha256).toBe(logs.manifest!.sha256);
    expect(saved.snapshot).toBe(JSON.stringify(packagedSocLogs()));
    await updateSoc(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: { conclusion: "investigate" },
      },
      database,
      now,
    );
    await readSocLogs(
      { caseId: id, query: "RILEY", kind: "authentication" },
      database,
    );
    expect((await readSoc({ id }, database)).view!.revision).toBe(2);
    expect((await readSoc({ id }, database)).view!.answers).toEqual({
      conclusion: "investigate",
    });
  } finally {
    client.close();
  }
});
it("combines literal text, type, exact asset/outcome and inclusive normalized UTC boundaries", async () => {
  const { client, database, id } = await fixture();
  try {
    expect(
      (await readSocLogs({ caseId: id, query: "RILEY" }, database)).pagination
        .total,
    ).toBe(4);
    expect(
      (
        await readSocLogs(
          { caseId: id, kind: "firewall", outcome: "blocked" },
          database,
        )
      ).pagination.total,
    ).toBe(4);
    expect(
      (
        await readSocLogs(
          {
            caseId: id,
            asset: "status.harbor-lantern.example",
            query: "/health",
          },
          database,
        )
      ).pagination.total,
    ).toBe(30);
    expect(
      (await readSocLogs({ caseId: id, query: "HTTP ACCESS" }, database))
        .pagination.total,
    ).toBe(30);
    const exact = await readSocLogs(
      {
        caseId: id,
        from: "2026-01-07T10:06:00+01:00",
        to: "2026-01-07T09:06:00Z",
      },
      database,
    );
    expect(exact.pagination.total).toBe(5);
    expect(exact.items.map((r) => r.id)).toEqual([
      "cloud-01",
      "dns-01",
      "endpoint-01",
      "firewall-01",
      "http-01",
    ]);
    expect(exact.filters.from).toBe("2026-01-07T09:06:00.000Z");
    for (const query of ["%", "' OR 1=1 --", ".*", "https://evil.example"])
      expect(
        (await readSocLogs({ caseId: id, query }, database)).pagination.total,
      ).toBe(0);
    expect(
      (
        await readSocLogs(
          { caseId: id, kind: "http", outcome: "blocked" },
          database,
        )
      ).items,
    ).toEqual([]);
  } finally {
    client.close();
  }
});
it("reaches every captured event beyond 100 with stable timestamp/ID ordering in both directions", async () => {
  const { client, database, id } = await fixture();
  try {
    for (const sort of ["oldest", "newest"]) {
      const ids: string[] = [];
      for (let page = 1; page <= 8; page++)
        ids.push(
          ...(
            await readSocLogs({ caseId: id, sort, page }, database)
          ).items.map((r) => r.id),
        );
      expect(ids).toHaveLength(155);
      expect(new Set(ids).size).toBe(155);
      const expected = [...packagedSocLogs().records].sort((a, b) => {
        const n = a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
        return (
          (sort === "oldest" ? n : -n) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        );
      });
      expect(ids).toEqual(expected.map((r) => r.id));
    }
    expect(
      (await readSocLogs({ caseId: id, page: 25 }, database)).pagination.page,
    ).toBe(8);
  } finally {
    client.close();
  }
});
it("refuses malformed/time-reversed queries and reports missing cases without mutation", async () => {
  const { client, database, id } = await fixture();
  try {
    for (const input of [
      { caseId: "bad" },
      { caseId: id, page: 26 },
      { caseId: id, kind: "unknown" },
      { caseId: id, query: "x".repeat(121) },
      { caseId: id, from: "2026-01-07T09:00:00" },
      { caseId: id, from: "2026-01-07T10:00:00Z", to: "2026-01-07T09:00:00Z" },
      { caseId: id, extra: true },
    ])
      expect(socLogQuery.safeParse(input).success).toBe(false);
    await expect(
      readSocLogs({ caseId: crypto.randomUUID() }, database),
    ).rejects.toThrow("no longer");
    expect(await database.select().from(schema.socActions)).toHaveLength(1);
  } finally {
    client.close();
  }
});
it("fails closed on missing, corrupt or mismatched captures while preserving case answers/results", async () => {
  const { client, database, id } = await fixture();
  try {
    const [original] = await database.select().from(schema.socLogSnapshots);
    const before = await readSoc({ id }, database);
    for (const update of [
      { sha256: "0".repeat(64) },
      { datasetVersion: 2 },
      { snapshot: "not json" },
      {
        snapshot: JSON.stringify({
          ...packagedSocLogs(),
          records: packagedSocLogs().records.slice(1),
        }),
      },
    ]) {
      await database
        .update(schema.socLogSnapshots)
        .set(update)
        .where(eq(schema.socLogSnapshots.caseId, id));
      await expect(readSocLogs({ caseId: id }, database)).rejects.toThrow(
        "integrity",
      );
      await database
        .update(schema.socLogSnapshots)
        .set(original)
        .where(eq(schema.socLogSnapshots.caseId, id));
    }
    await expect(
      database
        .update(schema.socLogSnapshots)
        .set({ snapshot: "x".repeat(262145) }),
    ).rejects.toThrow();
    await database
      .delete(schema.socLogSnapshots)
      .where(eq(schema.socLogSnapshots.caseId, id));
    await expect(readSocLogs({ caseId: id }, database)).rejects.toThrow(
      "integrity",
    );
    expect(await readSoc({ id }, database)).toEqual(before);
  } finally {
    client.close();
  }
});
it("rolls back a new case and receipt if its captured log insert fails", async () => {
  const client = createClient({ url: ":memory:" });
  try {
    await migrateDatabase(client);
    const database = drizzle(client, { schema });
    await client.execute(
      "CREATE TRIGGER reject_log_capture BEFORE INSERT ON soc_log_snapshots BEGIN SELECT RAISE(FAIL,'synthetic capture failure'); END",
    );
    await expect(updateSoc(start(), database, now)).rejects.toThrow();
    expect(await database.select().from(schema.socCases)).toHaveLength(0);
    expect(await database.select().from(schema.socActions)).toHaveLength(0);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("upgrades genuine pre-log cases without rewriting snapshots/answers/results or backfilling new evidence", async () => {
  const client = createClient({ url: ":memory:" });
  try {
    const previous = mkdtempSync(join(tmpdir(), "gapsound-pre-logs-"));
    for (const file of readdirSync("migrations").filter(
      (f) => /^\d{4}_.+\.sql$/.test(f) && f.slice(0, 4) <= "0024",
    ))
      copyFileSync(join("migrations", file), join(previous, file));
    await migrateDatabase(client, previous);
    const database = drizzle(client, { schema });
    const legacy = { ...start(), scenarioId: "suspicious-sign-in" };
    await updateSoc(legacy, database, now);
    await updateSoc(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: legacy.id,
        revision: 1,
        answers: {
          conclusion: "investigate",
          evidence: "e4-e5",
          benign: "runbook",
          limits: "unknown",
        },
      },
      database,
      now,
    );
    const active = { ...start(), scenarioId: "suspicious-sign-in" };
    await updateSoc(active, database, now);
    await updateSoc(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: active.id,
        revision: 1,
        answers: { limits: "unknown" },
      },
      database,
      now,
    );
    const before = await client.execute("SELECT * FROM soc_cases ORDER BY seq");
    expect(await migrateDatabase(client)).toEqual([
      "0025",
      "0026",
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
    expect(
      (await client.execute("SELECT * FROM soc_cases ORDER BY seq")).rows,
    ).toEqual(before.rows);
    expect(await migrateDatabase(client)).toEqual([]);
    for (const id of [legacy.id, active.id])
      expect(await readSocLogs({ caseId: id }, database)).toMatchObject({
        available: false,
        manifest: null,
        items: [],
      });
    expect(await database.select().from(schema.socLogSnapshots)).toHaveLength(
      0,
    );
    expect(
      (await readSoc({ id: legacy.id }, database)).view!.result!.correct,
    ).toBe(4);
  } finally {
    client.close();
  }
});
