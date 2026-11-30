import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { ingest } from "../src/services/feeds";
import {
  claimFeedRefresh,
  FEED_LEASE_MS,
  releaseFeedRefresh,
} from "../src/services/feed-coordination";
const start = Date.parse("2026-11-30T16:00:00Z");
const healthy = (url: string) =>
  url.includes("cisa.gov")
    ? '{"vulnerabilities":[]}'
    : "<rss><channel><title>Synthetic fixture</title></channel></rss>";
async function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "gapsound-feed-lease-"));
  const url = "file:" + join(directory, "gapsound.db").replaceAll("\\", "/");
  const client = createClient({ url });
  await migrateDatabase(client);
  const other = createClient({ url });
  return {
    directory,
    client,
    other,
    first: drizzle(client, { schema }),
    second: drizzle(other, { schema }),
  };
}
it("atomically admits one database owner and fences a former owner's release", async () => {
  const f = await fixture();
  try {
    const owners = await Promise.all([
      claimFeedRefresh(f.first, new Date(start)),
      claimFeedRefresh(f.second, new Date(start)),
    ]);
    expect(owners.filter(Boolean)).toHaveLength(1);
    const old = owners.find(Boolean)!;
    expect(
      await claimFeedRefresh(f.second, new Date(start + FEED_LEASE_MS - 1)),
    ).toBeUndefined();
    const replacement = await claimFeedRefresh(
      f.second,
      new Date(start + FEED_LEASE_MS),
    );
    expect(replacement).toBeTruthy();
    await releaseFeedRefresh(f.first, old);
    expect(
      (await f.second.select().from(schema.feedRefreshState))[0].owner,
    ).toBe(replacement);
  } finally {
    f.client.close();
    f.other.close();
  }
});

it.each([false, true])(
  "discards an old worker's late result (failure: %s) without releasing its successor",
  async (failure) => {
    const f = await fixture();
    let now = start;
    let finishOld!: () => void,
      oldReady!: () => void,
      finishNew!: () => void,
      newReady!: () => void;
    const oldGate = new Promise<void>((resolve) => {
      finishOld = resolve;
    });
    const firstReady = new Promise<void>((resolve) => {
      oldReady = resolve;
    });
    const newGate = new Promise<void>((resolve) => {
      finishNew = resolve;
    });
    const secondReady = new Promise<void>((resolve) => {
      newReady = resolve;
    });
    const oldFetch = vi.fn(async () => {
      oldReady();
      await oldGate;
      if (failure) throw new Error("late failure");
      return "<rss><channel><item><title>Late data</title><link>https://example.com/late</link></item></channel></rss>";
    });
    const newFetch = vi.fn(async (url: string) => {
      if (url.includes("krebsonsecurity")) {
        newReady();
        await newGate;
      }
      return healthy(url);
    });
    const oldRun = ingest(
      f.first,
      oldFetch,
      () => new Date(now),
      () => 0,
    );
    let newRun: Promise<void> | undefined;
    try {
      await firstReady;
      const blocked = vi.fn();
      await ingest(f.second, blocked, () => new Date(now));
      expect(blocked).not.toHaveBeenCalled();
      now += FEED_LEASE_MS;
      newRun = ingest(
        f.second,
        newFetch,
        () => new Date(now),
        () => 0,
      );
      await secondReady;
      const owner = (await f.second.select().from(schema.feedRefreshState))[0]
        .owner;
      finishOld();
      await oldRun;
      expect(
        (await f.second.select().from(schema.feedRefreshState))[0].owner,
      ).toBe(owner);
      expect(oldFetch).toHaveBeenCalledOnce();
      expect(await f.second.select().from(schema.articles)).toEqual([]);
      const sans = (await f.second.select().from(schema.sources)).find(
        (s) => s.id === "sans",
      )!;
      expect(sans).toMatchObject({
        error: null,
        lastSuccess: null,
        consecutiveFailures: 0,
        lastAttempt: new Date(start).toISOString(),
      });
      finishNew();
      await newRun;
      expect(newFetch).toHaveBeenCalledTimes(3);
      expect(
        (await f.second.select().from(schema.feedRefreshState))[0].owner,
      ).toBeNull();
    } finally {
      finishOld();
      finishNew();
      await Promise.allSettled([oldRun, newRun]);
      f.client.close();
      f.other.close();
    }
  },
);

it("persists add-only jitter across reopen while keeping the publisher floor", async () => {
  const f = await fixture();
  try {
    await ingest(
      f.first,
      async () => {
        throw new Error("synthetic");
      },
      () => new Date(start),
      () => 1,
    );
    const rows = await f.second.select().from(schema.sources);
    expect(rows.find((s) => s.id === "sans")?.nextAttemptAt).toBe(
      new Date(start + 3960000).toISOString(),
    );
    expect(rows.find((s) => s.id === "krebs")?.nextAttemptAt).toBe(
      new Date(start + 990000).toISOString(),
    );
    f.client.close();
    const fetcher = vi.fn(async (url: string) => healthy(url));
    await ingest(f.second, fetcher, () => new Date(start + 900000));
    expect(fetcher).not.toHaveBeenCalled();
    await ingest(f.second, fetcher, () => new Date(start + 990000));
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally {
    f.client.close();
    f.other.close();
  }
});

it("coordinates actual processes, then recovers a killed refresh without bypassing its source cooldown", async () => {
  const f = await fixture();
  const env = { ...process.env, GAPSOUND_DATA_DIR: f.directory };
  const run = (now: number) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          "tests/fixtures/feed-process.ts",
          "run",
          String(now),
        ],
        { env, encoding: "utf8", timeout: 10000, windowsHide: true },
      ),
    ) as string[];
  const held = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "tests/fixtures/feed-process.ts",
      "hold",
      String(start),
    ],
    { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, timeout: 15000 },
  );
  const exited = new Promise<void>((resolve) =>
    held.once("exit", () => resolve()),
  );
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Fixture did not reach its fetch")),
        10000,
      );
      held.stdout.on("data", (chunk) => {
        if (String(chunk).includes("READY")) {
          clearTimeout(timer);
          resolve();
        }
      });
      held.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      held.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Held fixture exited early"));
      });
    });
    expect(run(start)).toEqual([]);
    held.kill();
    await exited;
    expect(run(start + FEED_LEASE_MS - 1)).toEqual([]);
    const recovered = run(start + FEED_LEASE_MS);
    expect(recovered).toHaveLength(3);
    expect(recovered.some((url) => url.includes("isc.sans"))).toBe(false);
    expect(run(start + 3600000)).toHaveLength(4);
    expect(
      (await f.second.select().from(schema.feedRefreshState))[0].owner,
    ).toBeNull();
  } finally {
    if (held.exitCode === null && held.signalCode === null) held.kill();
    await exited;
    f.client.close();
    f.other.close();
  }
}, 30000);
