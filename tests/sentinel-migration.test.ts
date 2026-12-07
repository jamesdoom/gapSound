import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdtemp, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { it, expect } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateVulnLab, readVulnLab } from "../src/services/vulnlab";
import { readSentinel, updateSentinel } from "../src/services/sentinel";

it("upgrades a genuine pre-Sentinel database without changing prior VulnLab cases and keeps reads write-free", async () => {
  const directory = await mkdtemp(join(tmpdir(), "gapsound-pre-sentinel-"));
  const client = createClient({ url: ":memory:" });
  try {
    for (const name of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) < "0033")
        await copyFile(join("migrations", name), join(directory, name));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema });
    const id = crypto.randomUUID();
    await updateVulnLab(
      {
        action: "start",
        id,
        scenarioId: "invoice-ownership",
        scenarioVersion: 2,
      },
      database,
    );
    await updateVulnLab(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: { boundary: "ownership" },
      },
      database,
    );
    const before = await readVulnLab({}, database);
    expect(await migrateDatabase(client)).toEqual(["0033", "0034", "0035"]);
    expect(await migrateDatabase(client)).toEqual([]);
    expect(await readVulnLab({}, database)).toEqual(before);
    expect((await readSentinel({}, database)).history).toEqual([]);
    expect(await database.select().from(schema.sentinelCases)).toHaveLength(0);
    expect(await database.select().from(schema.sentinelActions)).toHaveLength(
      0,
    );
    await updateSentinel(
      {
        action: "start",
        id: crypto.randomUUID(),
        scenarioId: "private-field-disclosure",
        scenarioVersion: 1,
      },
      database,
    );
    expect(await readVulnLab({}, database)).toEqual(before);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-sentinel-")
    )
      throw Error("Unsafe fixture cleanup");
    await rm(target, { recursive: true, force: true });
  }
});

it("preserves genuine pre-evaluation Sentinel snapshots, partial choices and receipts without backfilling rubrics or hints", async () => {
  const directory = await mkdtemp(join(tmpdir(), "gapsound-pre-sentinel-")),
    client = createClient({ url: ":memory:" });
  try {
    for (const name of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) < "0034")
        await copyFile(join("migrations", name), join(directory, name));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema }),
      id = crypto.randomUUID();
    await updateSentinel(
      {
        action: "start",
        id,
        scenarioId: "retrieval-instruction",
        scenarioVersion: 1,
      },
      database,
    );
    await updateSentinel(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: { boundary: "data-authority" },
      },
      database,
    );
    const before = (await client.execute("SELECT * FROM sentinel_cases")).rows,
      receipts = (await client.execute("SELECT * FROM sentinel_actions")).rows;
    expect(await migrateDatabase(client)).toEqual(["0034", "0035"]);
    expect(await migrateDatabase(client)).toEqual([]);
    expect((await client.execute("SELECT * FROM sentinel_cases")).rows).toEqual(
      before,
    );
    expect(
      (await client.execute("SELECT * FROM sentinel_actions")).rows,
    ).toEqual(receipts);
    expect(
      (await readSentinel({}, database)).view!.scenario.rubric,
    ).toBeUndefined();
    expect(
      await database.select().from(schema.sentinelHintReveals),
    ).toHaveLength(0);
    expect(
      await database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(0);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-sentinel-")
    )
      throw Error("Unsafe fixture cleanup");
    await rm(target, { recursive: true, force: true });
  }
});
