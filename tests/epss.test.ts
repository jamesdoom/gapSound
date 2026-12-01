import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { lookupEpss, fetchEpss } from "../src/services/epss";
import { epssView, normalizeEpss, epssSourceUrl } from "../src/lib/epss";
import { epssPercent } from "../src/lib/epss-format";
import { SourceHttpError, fetchPublicFeed } from "../src/lib/feed-network";
vi.mock("../src/lib/feed-network", async (original) => ({
  ...(await original<typeof import("../src/lib/feed-network")>()),
  fetchPublicFeed: vi.fn(),
}));
afterEach(() => vi.clearAllMocks());
const id = "CVE-2099-99999",
  other = "CVE-2099-88888";
const initial = new Date("2026-12-01T15:00:00.000Z");
const response = (probability = "0.125", date = "2026-12-01", cve = id) => ({
  status: "OK",
  "status-code": 200,
  version: "1.0",
  total: 1,
  offset: 0,
  limit: 1,
  data: [{ cve, epss: probability, percentile: "0.9876", date }],
});
const empty = () => ({ ...response(), total: 0, data: [] });
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const db = drizzle(client, { schema });
  await db.insert(schema.cveRecords).values([
    { id, snapshot: "{}" },
    { id: other, snapshot: "{}" },
  ]);
  let now = initial;
  return {
    client,
    db,
    clock: () => now,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
  };
}
it("normalizes real zero/one, keeps probabilities separate from percentiles, and formats tiny nonzero values", () => {
  expect(normalizeEpss(response("0"), id, initial)).toMatchObject({
    probability: 0,
    percentile: 0.9876,
    scoreDate: "2026-12-01",
  });
  expect(normalizeEpss(response("1.000000000"), id, initial)?.probability).toBe(
    1,
  );
  expect(normalizeEpss(empty(), id, initial)).toBeNull();
  expect([0, 1, 0.125, 1e-12].map(epssPercent)).toEqual([
    "0%",
    "100%",
    "12.5%",
    "<0.000001%",
  ]);
  expect(epssPercent(0.999999999)).toBe(">99.999999%");
});
it.each([
  response("-0.1"),
  response("1.1"),
  response("NaN"),
  response(""),
  response("1e-1"),
  response("0.1", "2026-12-02"),
  response("0.1", "2026-02-30"),
  response("0.1", "2021-04-13"),
  response("0.1", "2026-12-01", other),
  { ...response(), data: [{ ...response().data[0], percentile: 2 }] },
  { ...response(), total: 0 },
  { ...response(), data: [response().data[0], response().data[0]] },
  { ...response(), status: "ERROR" },
])("rejects unsupported/incomplete EPSS responses %#", (raw) => {
  expect(() => normalizeEpss(raw, id, initial)).toThrow();
});
it("constructs only a fixed single-CVE endpoint and invokes the bounded pinned transport", async () => {
  vi.mocked(fetchPublicFeed).mockResolvedValue(JSON.stringify(response()));
  await fetchEpss(" cve-2099-99999 ");
  expect(fetchPublicFeed).toHaveBeenCalledWith(
    epssSourceUrl(id),
    [epssSourceUrl(id)],
    15000,
    131072,
  );
  await expect(fetchEpss("https://internal.local")).rejects.toThrow();
  expect(fetchPublicFeed).toHaveBeenCalledTimes(1);
});
it("caches last-good zero, persists cooldowns, and does not request unknown or arbitrary identifiers", async () => {
  const { client, db, clock, advance } = await fixture();
  try {
    const fetcher = vi.fn(async () => response("0"));
    await expect(
      lookupEpss(
        { action: "lookup", id: "CVE-2099-77777" },
        db,
        fetcher,
        clock,
      ),
    ).rejects.toThrow("Store a CVE");
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      (await lookupEpss({ action: "lookup", id }, db, fetcher, clock)).outcome,
    ).toBe("ok");
    expect(
      (await lookupEpss({ action: "lookup", id }, db, fetcher, clock)).outcome,
    ).toBe("cached");
    await expect(
      lookupEpss({ action: "lookup", id, refresh: true }, db, fetcher, clock),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      lookupEpss({ action: "lookup", id: other }, db, fetcher, clock),
    ).rejects.toMatchObject({ status: 429 });
    advance(3600000);
    await lookupEpss(
      { action: "lookup", id, refresh: true },
      db,
      fetcher,
      clock,
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [row] = await db.select().from(schema.epssRecords);
    expect(epssView(row, clock())).toMatchObject({
      probability: 0,
      percentile: 0.9876,
      stale: false,
    });
  } finally {
    client.close();
  }
});
it("empty data remains unknown and a later unavailable response preserves a prior dated score", async () => {
  const { client, db, clock, advance } = await fixture();
  try {
    await lookupEpss({ action: "lookup", id }, db, async () => empty(), clock);
    let [row] = await db.select().from(schema.epssRecords);
    expect(epssView(row, clock())).toMatchObject({
      probability: null,
      percentile: null,
      outcome: "unavailable",
    });
    advance(86400000);
    await lookupEpss(
      { action: "lookup", id },
      db,
      async () => response("0.25"),
      clock,
    );
    advance(3600000);
    await lookupEpss(
      { action: "lookup", id, refresh: true },
      db,
      async () => empty(),
      clock,
    );
    [row] = await db.select().from(schema.epssRecords);
    expect(epssView(row, clock())).toMatchObject({
      probability: 0.25,
      scoreDate: "2026-12-01",
      outcome: "unavailable",
    });
    expect(row.error).toContain("Missing data is unknown");
    advance(86400000);
    expect(epssView(row, clock())?.stale).toBe(true);
  } finally {
    client.close();
  }
});
it("persists provider Retry-After/backoff without erasing last-good data or exposing provider errors", async () => {
  const { client, db, clock, advance } = await fixture();
  try {
    await lookupEpss(
      { action: "lookup", id },
      db,
      async () => response(),
      clock,
    );
    advance(3600000);
    await lookupEpss(
      { action: "lookup", id, refresh: true },
      db,
      async () => {
        throw new SourceHttpError(429, "7200");
      },
      clock,
    );
    const [state] = await db.select().from(schema.epssLookupState),
      [row] = await db.select().from(schema.epssRecords);
    expect(state.nextAttemptAt).toBe("2026-12-01T18:00:00.000Z");
    expect(row.probability).toBe(0.125);
    expect(row.nextAttemptAt).toBe(state.nextAttemptAt);
    await expect(
      lookupEpss({ action: "lookup", id: other }, db, vi.fn(), clock),
    ).rejects.toMatchObject({ status: 429 });
    advance(7200000);
    await lookupEpss(
      { action: "lookup", id, refresh: true },
      db,
      async () => {
        throw Error("private-upstream-detail");
      },
      clock,
    );
    const [failed] = await db
      .select()
      .from(schema.epssRecords)
      .where(eq(schema.epssRecords.id, id));
    expect(failed.error).not.toContain("private-upstream-detail");
    expect(failed.probability).toBe(0.125);
    expect(
      (await db.select().from(schema.epssLookupState))[0].consecutiveFailures,
    ).toBe(2);
  } finally {
    client.close();
  }
});
it("fences expired responses and concurrent workers before they can replace newer scores", async () => {
  const { client, db, clock, advance } = await fixture();
  try {
    let release: (value: unknown) => void = () => {},
      started: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const pending = lookupEpss(
      { action: "lookup", id },
      db,
      () => {
        started();
        return new Promise((resolve) => {
          release = resolve;
        });
      },
      clock,
    );
    await ready;
    await expect(
      lookupEpss({ action: "lookup", id: other }, db, vi.fn(), clock),
    ).rejects.toMatchObject({ status: 429 });
    advance(7200000);
    await lookupEpss(
      { action: "lookup", id, refresh: true },
      db,
      async () => response("0.8"),
      clock,
    );
    release(response("0.1"));
    await expect(pending).rejects.toThrow("ownership expired or changed");
    expect((await db.select().from(schema.epssRecords))[0].probability).toBe(
      0.8,
    );
    expect(
      (await db.select().from(schema.epssLookupState))[0].owner,
    ).toBeNull();
  } finally {
    client.close();
  }
});
it("rechecks lease expiry when the completion transaction begins after a delayed write", async () => {
  const { client, db } = await fixture();
  try {
    // Claim, response validation and receipt occur on time; the write acquires its transaction after expiry.
    const clock = vi
      .fn()
      .mockReturnValueOnce(initial)
      .mockReturnValueOnce(initial)
      .mockReturnValueOnce(initial)
      .mockReturnValue(new Date(initial.getTime() + 31000));
    await expect(
      lookupEpss({ action: "lookup", id }, db, async () => response(), clock),
    ).rejects.toThrow("ownership expired");
    expect(
      (await db.select().from(schema.epssRecords))[0].probability,
    ).toBeNull();
  } finally {
    client.close();
  }
});
it("rejects regressing provider dates and corrupted stored provenance, and computes staleness on reads", async () => {
  const { client, db, clock, advance } = await fixture();
  try {
    await lookupEpss(
      { action: "lookup", id },
      db,
      async () => response(),
      clock,
    );
    advance(86400000);
    await lookupEpss(
      { action: "lookup", id },
      db,
      async () => response("0.4", "2026-12-02"),
      clock,
    );
    advance(3600000);
    expect(
      (
        await lookupEpss(
          { action: "lookup", id, refresh: true },
          db,
          async () => response("0.2"),
          clock,
        )
      ).outcome,
    ).toBe("error");
    const [row] = await db.select().from(schema.epssRecords);
    expect(row.scoreDate).toBe("2026-12-02");
    expect(row.probability).toBe(0.4);
    expect(
      epssView({ ...row, sourceUrl: "https://attacker.example" }, clock())
        ?.probability,
    ).toBeNull();
    advance(2 * 86400000);
    expect(epssView(row, clock())?.stale).toBe(true);
  } finally {
    client.close();
  }
});
it("bounds local lookup receipts and enforces complete numeric snapshots at the database layer", async () => {
  const { client, db, clock } = await fixture();
  try {
    await expect(
      db.insert(schema.epssRecords).values({ id: "partial", probability: 0 }),
    ).rejects.toThrow();
    for (let i = 0; i < 10000; i += 100)
      await db.insert(schema.epssRecords).values(
        Array.from({ length: 100 }, (_, j) => ({
          id: `CVE-2098-${10000 + i + j}`,
        })),
      );
    const fetcher = vi.fn();
    await expect(
      lookupEpss({ action: "lookup", id }, db, fetcher, clock),
    ).rejects.toThrow("10,000");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
