import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { mkdtemp, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import * as analyzer from "../src/services/phishguard";
import { updateSoc } from "../src/services/soc";
import { phishguardExample } from "../src/lib/phishguard";
import {
  updatePhishguardHistory,
  readPhishguardHistory,
  readPhishguardAnalysis,
  readPhishguardReport,
} from "../src/services/phishguard-history";
const now = new Date("2026-12-04T16:00:00.000Z");
const source = { ...phishguardExample, sanitized: true as const };
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
async function preview(
  database: ReturnType<typeof drizzle<typeof schema>>,
  title = "Private study sample",
) {
  const p = await updatePhishguardHistory(
    { action: "preview", title, input: source },
    database,
    now,
  );
  if (!("snapshot" in p) || p.kind !== "analysis")
    throw Error("Expected analysis preview");
  return p;
}
async function save(
  database: ReturnType<typeof drizzle<typeof schema>>,
  title = "Private study sample",
) {
  const p = await preview(database, title);
  const action = {
    action: "save",
    id: crypto.randomUUID(),
    title,
    input: source,
    previewHash: p.previewHash,
    reviewed: true,
  };
  await updatePhishguardHistory(action, database, now);
  return { p, action };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("keeps reads/previews temporary, derives exact saved content server-side and requires matching renewed review", async () => {
  const { client, database } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    expect(
      (await readPhishguardHistory({}, database)).analyses.pagination.total,
    ).toBe(0);
    const p = await preview(database);
    expect(p.snapshot.input).toEqual(source);
    expect(p.snapshot.result).toEqual(analyzer.analyzePhishguard(source));
    expect(p.snapshot.retention).toBe("explicit-local-input-result-v1");
    expect(
      await database.select().from(schema.phishguardAnalyses),
    ).toHaveLength(0);
    const action = {
      action: "save",
      id: crypto.randomUUID(),
      title: p.snapshot.title,
      input: source,
      previewHash: p.previewHash,
      reviewed: true,
    };
    for (const changed of [
      { ...action, reviewed: false },
      { ...action, result: { summary: "safe" } },
      { ...action, input: { ...source, body: "Changed" } },
      { ...action, title: "Changed" },
      { ...action, previewHash: "0".repeat(64) },
    ])
      await expect(
        updatePhishguardHistory(changed, database, now),
      ).rejects.toThrow();
    expect(
      await database.select().from(schema.phishguardAnalyses),
    ).toHaveLength(0);
    await updatePhishguardHistory(action, database, now);
    await updatePhishguardHistory(
      action,
      database,
      new Date("2026-12-05T00:00:00Z"),
    );
    expect(
      await database.select().from(schema.phishguardAnalyses),
    ).toHaveLength(1);
    const read = await readPhishguardAnalysis({ id: action.id }, database);
    expect(read.analysis.snapshot).toEqual(p.snapshot);
    expect(read.analysis.createdAt).toBe(now.toISOString());
    await expect(
      updatePhishguardHistory(
        { ...action, title: "Changed reuse" },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    expect(fetcher).not.toHaveBeenCalled();
    for (const table of [
      "sessions",
      "soc_cases",
      "notes",
      "recall_schedules",
      "daily_briefings",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
  } finally {
    client.close();
  }
});
it("creates reviewed immutable reports only from the selected saved analysis, with exact notes/hash fences and private JSON metadata", async () => {
  const { client, database } = await fixture();
  try {
    const { action, p } = await save(database);
    const body = {
      analysisId: action.id,
      title: "Private handoff",
      notes: "Analyst **notes** <img src=x>. Unknowns remain.",
    };
    const rp = await updatePhishguardHistory(
      { action: "report-preview", ...body },
      database,
      now,
    );
    if (!("snapshot" in rp) || rp.kind !== "report")
      throw Error("Expected report preview");
    expect(rp.snapshot.analysis).toEqual(p.snapshot);
    expect(rp.snapshot.analysisHash).toBe(p.previewHash);
    expect(await database.select().from(schema.phishguardReports)).toHaveLength(
      0,
    );
    const report = {
      action: "report",
      id: crypto.randomUUID(),
      ...body,
      previewHash: rp.previewHash,
      reviewed: true,
    };
    for (const changed of [
      { ...report, reviewed: false },
      { ...report, notes: "Different" },
      { ...report, title: "Different" },
      { ...report, analysisId: crypto.randomUUID() },
    ])
      await expect(
        updatePhishguardHistory(changed, database, now),
      ).rejects.toThrow();
    await updatePhishguardHistory(report, database, now);
    await updatePhishguardHistory(report, database, now);
    const read = await readPhishguardReport({ id: report.id }, database);
    expect(read.format).toBe("gapsound-phishguard-report");
    expect(read.report.snapshot).toEqual(rp.snapshot);
    await save(database, "Another explicit save");
    expect(await readPhishguardReport({ id: report.id }, database)).toEqual(
      read,
    );
    expect(JSON.stringify(read)).not.toContain("Another explicit save");
    expect(Buffer.byteLength(JSON.stringify(read))).toBeLessThan(147456);
    await expect(
      updatePhishguardHistory(
        { ...report, notes: "Conflicting retry" },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("reads frozen records and builds reports without rerunning current heuristics; replays do not reanalyze", async () => {
  const { client, database } = await fixture();
  try {
    const { action } = await save(database);
    const before = await readPhishguardAnalysis({ id: action.id }, database);
    const spy = vi
      .spyOn(analyzer, "analyzePhishguard")
      .mockImplementation(() => {
        throw Error("New rule implementation unavailable");
      });
    expect(await readPhishguardAnalysis({ id: action.id }, database)).toEqual(
      before,
    );
    await updatePhishguardHistory(action, database, now);
    const report = await updatePhishguardHistory(
      {
        action: "report-preview",
        analysisId: action.id,
        title: "Frozen source report",
        notes: "",
      },
      database,
      now,
    );
    expect(
      "snapshot" in report &&
        report.kind === "report" &&
        report.snapshot.analysis,
    ).toEqual(before.analysis.snapshot);
    expect(spy).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("bounds paginated history by sequence through backward clocks, preserves drafts on capacity and replays at capacity", async () => {
  const { client, database } = await fixture();
  try {
    const { action } = await save(database);
    const [row] = await database.select().from(schema.phishguardAnalyses);
    const ids = [action.id];
    for (let i = 1; i < 200; i++) {
      const id = crypto.randomUUID();
      ids.push(id);
      await database.insert(schema.phishguardAnalyses).values({
        ...row,
        seq: undefined,
        id,
        createdAt: "2026-01-01T00:00:00.000Z",
        requestHash: "0".repeat(64),
      });
    }
    const first = await readPhishguardHistory({}, database),
      last = await readPhishguardHistory({ page: 10 }, database);
    expect(first.analyses.items).toHaveLength(20);
    expect(last.analyses.items).toHaveLength(20);
    expect(first.analyses.items[0].id).toBe(ids[199]);
    expect(last.analyses.items.at(-1)?.id).toBe(action.id);
    expect(first.analyses.pagination).toEqual({
      page: 1,
      totalPages: 10,
      total: 200,
    });
    const p = await preview(database, "Capacity sample");
    await expect(
      updatePhishguardHistory(
        {
          ...action,
          id: crypto.randomUUID(),
          title: "Capacity sample",
          previewHash: p.previewHash,
        },
        database,
        now,
      ),
    ).rejects.toThrow("capacity");
    await updatePhishguardHistory(action, database, now);
    const reportBase = {
      action: "report-preview",
      analysisId: action.id,
      title: "Report cap",
      notes: "",
    };
    const rp = await updatePhishguardHistory(reportBase, database, now);
    if (!("previewHash" in rp)) throw Error();
    const firstReport = {
      action: "report",
      id: crypto.randomUUID(),
      analysisId: action.id,
      title: "Report cap",
      notes: "",
      previewHash: rp.previewHash,
      reviewed: true,
    };
    await updatePhishguardHistory(firstReport, database, now);
    const [reportRow] = await database.select().from(schema.phishguardReports);
    for (let i = 1; i < 20; i++)
      await database.insert(schema.phishguardReports).values({
        ...reportRow,
        seq: undefined,
        id: crypto.randomUUID(),
        requestHash: "0".repeat(64),
      });
    await expect(
      updatePhishguardHistory(
        { ...firstReport, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("for this analysis");
    for (let i = 20; i < 200; i++) {
      const analysisId = ids[Math.floor(i / 20)];
      const snapshot = JSON.stringify({
        ...JSON.parse(reportRow.snapshot),
        analysisId,
      });
      await database.insert(schema.phishguardReports).values({
        ...reportRow,
        seq: undefined,
        id: crypto.randomUUID(),
        analysisId,
        snapshot,
        snapshotHash: createHash("sha256").update(snapshot).digest("hex"),
        requestHash: "0".repeat(64),
      });
    }
    const page = await readPhishguardHistory({ reportPage: 10 }, database);
    expect(page.reports.items).toHaveLength(20);
    expect(page.reports.pagination.total).toBe(200);
    await expect(
      updatePhishguardHistory(
        { ...firstReport, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("retained-record capacity");
    await updatePhishguardHistory(firstReport, database, now);
    expect(await database.select().from(schema.phishguardReports)).toHaveLength(
      200,
    );
  } finally {
    client.close();
  }
});
it("rolls back failed inserts, retains exact action identity and rejects invalid query/field/byte/SQL bounds", async () => {
  const { client, database } = await fixture();
  try {
    const p = await preview(database);
    const action = {
      action: "save",
      id: crypto.randomUUID(),
      title: p.snapshot.title,
      input: source,
      previewHash: p.previewHash,
      reviewed: true,
    };
    await client.execute(
      "CREATE TRIGGER fail_phishguard AFTER INSERT ON phishguard_analyses BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END",
    );
    await expect(
      updatePhishguardHistory(action, database, now),
    ).rejects.toThrow();
    expect(
      await database.select().from(schema.phishguardAnalyses),
    ).toHaveLength(0);
    await client.execute("DROP TRIGGER fail_phishguard");
    await updatePhishguardHistory(action, database, now);
    for (const q of [
      { page: 0 },
      { page: 11 },
      { reportPage: 11 },
      { extra: true },
    ])
      await expect(readPhishguardHistory(q, database)).rejects.toThrow();
    await expect(
      readPhishguardAnalysis({ id: "bad" }, database),
    ).rejects.toThrow();
    await expect(
      readPhishguardAnalysis({ id: crypto.randomUUID() }, database),
    ).rejects.toThrow("no longer exists");
    await expect(
      readPhishguardReport({ id: crypto.randomUUID() }, database),
    ).rejects.toThrow("no longer exists");
    await expect(
      updatePhishguardHistory(
        {
          action: "preview",
          title: "Large",
          input: { ...source, body: "界".repeat(9000) },
        },
        database,
        now,
      ),
    ).rejects.toThrow("24,000");
    const [row] = await database.select().from(schema.phishguardAnalyses);
    await expect(
      database.insert(schema.phishguardAnalyses).values({
        ...row,
        seq: undefined,
        id: crypto.randomUUID(),
        snapshot: "x".repeat(131073),
      }),
    ).rejects.toThrow();
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
  } finally {
    client.close();
  }
});
it("fails closed on corrupted saved content while a separately frozen report remains readable", async () => {
  const { client, database } = await fixture();
  try {
    const { action } = await save(database);
    const rp = await updatePhishguardHistory(
      {
        action: "report-preview",
        analysisId: action.id,
        title: "Preserved report",
        notes: "",
      },
      database,
      now,
    );
    if (!("previewHash" in rp)) throw Error();
    const id = crypto.randomUUID();
    await updatePhishguardHistory(
      {
        action: "report",
        id,
        analysisId: action.id,
        title: "Preserved report",
        notes: "",
        previewHash: rp.previewHash,
        reviewed: true,
      },
      database,
      now,
    );
    const report = await readPhishguardReport({ id }, database);
    await database
      .update(schema.phishguardAnalyses)
      .set({ snapshot: "{}" })
      .where(eq(schema.phishguardAnalyses.id, action.id));
    await expect(
      readPhishguardAnalysis({ id: action.id }, database),
    ).rejects.toThrow("invalid");
    await expect(
      updatePhishguardHistory(
        {
          action: "report-preview",
          analysisId: action.id,
          title: "Another",
          notes: "",
        },
        database,
        now,
      ),
    ).rejects.toThrow("invalid");
    expect(await readPhishguardReport({ id }, database)).toEqual(report);
    await database
      .update(schema.phishguardReports)
      .set({ title: "Wrong identity" })
      .where(eq(schema.phishguardReports.id, id));
    await expect(readPhishguardReport({ id }, database)).rejects.toThrow(
      "identity",
    );
  } finally {
    client.close();
  }
});
it("upgrades a genuine pre-history database additively without backfill or changing retained SOC snapshots", async () => {
  const directory = await mkdtemp(join(tmpdir(), "gapsound-pre-phishguard-")),
    client = createClient({ url: ":memory:" });
  try {
    for (const file of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(file) && file.slice(0, 4) < "0028")
        await copyFile(join("migrations", file), join(directory, file));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema });
    const id = crypto.randomUUID();
    await updateSoc(
      {
        action: "start",
        id,
        scenarioId: "suspicious-sign-in",
        scenarioVersion: 1,
      },
      database,
      now,
    );
    const before = (await client.execute("SELECT * FROM soc_cases")).rows;
    expect(await migrateDatabase(client)).toEqual([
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
    expect(
      (await readPhishguardHistory({}, database)).analyses.pagination.total,
    ).toBe(0);
    expect(await migrateDatabase(client)).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-phishguard-")
    )
      throw Error("Unexpected synthetic migration directory");
    await rm(target, { recursive: true, force: true });
  }
});
