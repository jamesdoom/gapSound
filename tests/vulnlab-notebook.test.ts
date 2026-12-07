import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { expect, it, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { mkdtemp, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { updateVulnLab, revealVulnLabHint } from "../src/services/vulnlab";
import {
  readVulnLabNotebook,
  readVulnLabNotebookVersion,
  readVulnLabReport,
  updateVulnLabNotebook,
} from "../src/services/vulnlab-notebook";
import {
  emptyVulnLabNotebook,
  vulnLabNotebookSnapshot,
  vulnLabNotebookAction,
  type VulnLabNotebookDocument,
} from "../src/lib/vulnlab-notebook";
const now = new Date("2026-12-07T18:00:00.000Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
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
    now,
  );
  return { client, database, id };
}
type Data = Awaited<ReturnType<typeof readVulnLabNotebook>>;
const ctx = (d: Data) => ({
  caseId: d.context.caseId,
  caseRevision: d.context.caseRevision,
  sourceToken: d.context.sourceToken,
  revision: d.current.revision,
});
const document = (): VulnLabNotebookDocument => ({
  ...emptyVulnLabNotebook(),
  notes: "Private **review** notes",
  findings: "The shown read lacks ownership scoping.",
  remediation:
    "WHERE id = ? AND account_id = ?; // proposed text, never applied",
  unknowns: "Other deployed controls and effects are unknown.",
  references: [
    {
      id: crypto.randomUUID(),
      evidenceId: "handler",
      startLine: 3,
      endLine: 5,
      annotation: "Selected read boundary",
    },
  ],
});
async function save(
  database: Awaited<ReturnType<typeof fixture>>["database"],
  id: string,
  doc = document(),
) {
  const d = await readVulnLabNotebook({ caseId: id }, database);
  const request = {
    action: "save",
    id: crypto.randomUUID(),
    ...ctx(d),
    document: doc,
  };
  await updateVulnLabNotebook(request, database, now);
  return request;
}
async function preview(
  database: Awaited<ReturnType<typeof fixture>>["database"],
  id: string,
  title = "Private remediation review",
) {
  const d = await readVulnLabNotebook({ caseId: id }, database);
  const request = { action: "preview", ...ctx(d), title };
  const result = await updateVulnLabNotebook(request, database, now);
  if (!("preview" in result) || !result.preview) throw Error("Missing preview");
  return { request, value: result.preview };
}
afterEach(() => vi.unstubAllGlobals());
it("reads without storing, saves exact line excerpts/version history and keeps case answers, hints and training state untouched", async () => {
  const { client, database, id } = await fixture();
  try {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const d = await readVulnLabNotebook({ caseId: id }, database);
    expect(d.current.revision).toBe(0);
    expect(d.sources.map((s) => s.id)).toEqual(["handler", "session"]);
    expect(await database.select().from(schema.vulnLabNotebooks)).toEqual([]);
    const before = (await client.execute("SELECT * FROM vulnlab_cases")).rows,
      request = await save(database, id);
    await updateVulnLabNotebook(request, database, now); // committed retry
    const first = await readVulnLabNotebook({ caseId: id }, database);
    expect(first.current.revision).toBe(1);
    expect(first.current.snapshot.excerpts[0]).toMatchObject({
      evidenceId: "handler",
      startLine: 3,
      endLine: 5,
      source: "invoice-route.ts (fictional excerpt)",
    });
    expect(first.current.snapshot.excerpts[0].text).toContain(
      "SELECT id, account_id, total",
    );
    expect(first.current.snapshot.excerpts[0].text).not.toContain("res.json");
    await save(database, id, { ...request.document, notes: "Edited notes" });
    expect(
      (await readVulnLabNotebookVersion({ caseId: id, version: 1 }, database))
        .snapshot.document.notes,
    ).toBe(request.document.notes);
    expect(
      (await readVulnLabNotebook({ caseId: id }, database)).current.snapshot
        .document.notes,
    ).toBe("Edited notes");
    expect((await client.execute("SELECT * FROM vulnlab_cases")).rows).toEqual(
      before,
    );
    expect(await database.select().from(schema.vulnLabHintReveals)).toEqual([]);
    expect(await database.select().from(schema.sessions)).toEqual([]);
    expect(network).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("rejects forged/stale notebook data and invalid code ranges and enforces UTF-8 bounds atomically", async () => {
  const { client, database, id } = await fixture();
  try {
    const state = await readVulnLabNotebook({ caseId: id }, database),
      doc = document(),
      request = {
        action: "save",
        id: crypto.randomUUID(),
        ...ctx(state),
        document: doc,
      };
    for (const references of [
      [{ ...doc.references[0], evidenceId: "requirements" }],
      [{ ...doc.references[0], endLine: 100 }],
      [{ ...doc.references[0], startLine: 5, endLine: 3 }],
      [doc.references[0], doc.references[0]],
    ])
      await expect(
        updateVulnLabNotebook(
          {
            ...request,
            id: crypto.randomUUID(),
            document: { ...doc, references },
          },
          database,
          now,
        ),
      ).rejects.toThrow();
    expect(
      vulnLabNotebookAction.safeParse({
        ...request,
        excerpts: [{ text: "forged" }],
      }).success,
    ).toBe(false);
    await expect(
      updateVulnLabNotebook(
        {
          ...request,
          document: {
            ...doc,
            notes: "界".repeat(4000),
            remediation: "界".repeat(4000),
          },
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await updateVulnLabNotebook(request, database, now);
    await expect(
      updateVulnLabNotebook(
        { ...request, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("context changed");
    await expect(
      updateVulnLabNotebook(
        { ...request, document: { ...doc, notes: "different" } },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    expect(
      (await readVulnLabNotebook({ caseId: id }, database)).current.revision,
    ).toBe(1);
  } finally {
    client.close();
  }
});
it("previews only saved notes, requires renewed exact review and retains immutable private reports without automatic keys or scores", async () => {
  const { client, database, id } = await fixture();
  try {
    const request = await save(database, id),
      p = await preview(database, id);
    expect(await database.select().from(schema.vulnLabReports)).toEqual([]);
    expect(JSON.stringify(p.value)).not.toContain('"correctChoiceId"');
    expect(JSON.stringify(p.value)).not.toContain('"groundTruth"');
    expect(JSON.stringify(p.value)).not.toContain('"result"');
    const report = {
      ...p.request,
      action: "report",
      id: crypto.randomUUID(),
      reviewed: true,
      previewToken: p.value.previewToken,
    };
    await expect(
      updateVulnLabNotebook(
        { ...report, title: "Changed after preview" },
        database,
        now,
      ),
    ).rejects.toThrow("reviewed report changed");
    expect(
      vulnLabNotebookAction.safeParse({ ...report, reviewed: false }).success,
    ).toBe(false);
    await updateVulnLabNotebook(report, database, now);
    await updateVulnLabNotebook(report, database, now);
    const frozen = await readVulnLabReport(
      { caseId: id, reportId: report.id },
      database,
    );
    expect(frozen.report.snapshot.notebook.document).toEqual(request.document);
    await save(database, id, {
      ...request.document,
      notes: "Later private edit",
      references: [],
    });
    expect(
      await readVulnLabReport({ caseId: id, reportId: report.id }, database),
    ).toEqual(frozen);
    await expect(
      updateVulnLabNotebook(
        { ...report, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("context changed");
    expect(await database.select().from(schema.vulnLabReports)).toHaveLength(1);
  } finally {
    client.close();
  }
});
it("requires a new saved context after case progression while preserving historical notebooks and reports", async () => {
  const { client, database, id } = await fixture();
  try {
    const saved = await save(database, id),
      p = await preview(database, id);
    await updateVulnLab(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: { boundary: "ownership" },
      },
      database,
      now,
    );
    await expect(
      updateVulnLabNotebook(p.request, database, now),
    ).rejects.toThrow("context changed");
    const updated = await readVulnLabNotebook({ caseId: id }, database);
    expect(updated.current.snapshot.document).toEqual(saved.document);
    await expect(
      updateVulnLabNotebook(
        { action: "preview", ...ctx(updated), title: "Review" },
        database,
        now,
      ),
    ).rejects.toThrow("Save the notebook");
    await updateVulnLabNotebook(
      {
        action: "save",
        id: crypto.randomUUID(),
        ...ctx(updated),
        document: saved.document,
      },
      database,
      now,
    );
    const fresh = await preview(database, id);
    expect(fresh.value.report.notebookRevision).toBe(2);
    expect(
      (await readVulnLabNotebookVersion({ caseId: id, version: 1 }, database))
        .snapshot.contextAtSave.caseRevision,
    ).toBe(1);
  } finally {
    client.close();
  }
});
it("rolls back journal/version/report writes when receipts fail and fails closed on corrupt selected excerpts", async () => {
  const { client, database, id } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER reject_notebook BEFORE INSERT ON vulnlab_notebook_actions BEGIN SELECT RAISE(ABORT,'synthetic receipt fault'); END",
    );
    await expect(save(database, id)).rejects.toThrow();
    expect(
      await database.select().from(schema.vulnLabNotebookVersions),
    ).toEqual([]);
    expect(await database.select().from(schema.vulnLabNotebooks)).toEqual([]);
    await client.execute("DROP TRIGGER reject_notebook");
    await save(database, id);
    const p = await preview(database, id);
    await client.execute(
      "CREATE TRIGGER reject_report BEFORE INSERT ON vulnlab_notebook_actions WHEN NEW.kind='report' BEGIN SELECT RAISE(ABORT,'synthetic receipt fault'); END",
    );
    await expect(
      updateVulnLabNotebook(
        {
          ...p.request,
          action: "report",
          id: crypto.randomUUID(),
          reviewed: true,
          previewToken: p.value.previewToken,
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect(await database.select().from(schema.vulnLabReports)).toEqual([]);
    const [row] = await database.select().from(schema.vulnLabNotebookVersions),
      snapshot = JSON.parse(row.snapshot);
    snapshot.excerpts[0].text = "changed source";
    const text = JSON.stringify(snapshot);
    await database
      .update(schema.vulnLabNotebookVersions)
      .set({
        snapshot: text,
        snapshotHash: createHash("sha256").update(text).digest("hex"),
      })
      .where(eq(schema.vulnLabNotebookVersions.caseId, id));
    await expect(
      readVulnLabNotebook({ caseId: id }, database),
    ).rejects.toMatchObject({ status: 503 });
    expect(
      await database.select().from(schema.vulnLabNotebookVersions),
    ).toHaveLength(1);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("paginates immutable notebook versions and reports, caps retained work and permits exact replay at capacity", async () => {
  const { client, database, id } = await fixture();
  try {
    const doc = document(),
      first = await save(database, id, doc);
    for (let i = 2; i <= 50; i++)
      await save(database, id, { ...doc, notes: "revision " + i });
    const state = await readVulnLabNotebook(
      { caseId: id, historyPage: 5 },
      database,
    );
    expect(state.history.pagination).toEqual({
      page: 5,
      totalPages: 5,
      total: 50,
    });
    expect(state.history.items[9].revision).toBe(1);
    await expect(save(database, id, doc)).rejects.toMatchObject({
      status: 429,
    });
    await updateVulnLabNotebook(first, database, now);
    expect(
      (await readVulnLabNotebook({ caseId: id }, database)).current.revision,
    ).toBe(50);
    for (let i = 0; i < 20; i++) {
      const p = await preview(database, id, "Report " + i);
      await updateVulnLabNotebook(
        {
          ...p.request,
          action: "report",
          id: crypto.randomUUID(),
          reviewed: true,
          previewToken: p.value.previewToken,
        },
        database,
        now,
      );
    }
    const reports = await readVulnLabNotebook(
      { caseId: id, reportPage: 2 },
      database,
    );
    expect(reports.reports.items).toHaveLength(10);
    expect(reports.reports.pagination.total).toBe(20);
    const p = await preview(database, id);
    await expect(
      updateVulnLabNotebook(
        {
          ...p.request,
          action: "report",
          id: crypto.randomUUID(),
          reviewed: true,
          previewToken: p.value.previewToken,
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
  } finally {
    client.close();
  }
});

it("enforces the global 1,000-version bound independently of one case's limit", async () => {
  const { client, database, id } = await fixture();
  try {
    for (let i = 0; i < 20; i++) {
      const caseId = i === 0 ? id : crypto.randomUUID();
      if (i)
        await updateVulnLab(
          {
            action: "start",
            id: caseId,
            scenarioId: "invoice-ownership",
            scenarioVersion: 2,
          },
          database,
          now,
        );
      const d = await readVulnLabNotebook({ caseId }, database),
        snapshot = vulnLabNotebookSnapshot.parse({
          version: 1,
          contextAtSave: d.context,
          document: emptyVulnLabNotebook(),
          excerpts: [],
        }),
        text = JSON.stringify(snapshot),
        snapshotHash = createHash("sha256").update(text).digest("hex");
      await database.insert(schema.vulnLabNotebookVersions).values(
        Array.from({ length: 50 }, (_, n) => ({
          caseId,
          revision: n + 1,
          snapshot: text,
          snapshotHash,
          savedAt: now.toISOString(),
        })),
      );
      await database.insert(schema.vulnLabNotebooks).values({
        caseId,
        revision: 50,
        snapshot: text,
        snapshotHash,
        savedAt: now.toISOString(),
      });
      await updateVulnLab(
        { action: "abandon", id: crypto.randomUUID(), caseId, revision: 1 },
        database,
        now,
      );
    }
    const target = crypto.randomUUID();
    await updateVulnLab(
      {
        action: "start",
        id: target,
        scenarioId: "invoice-ownership",
        scenarioVersion: 1,
      },
      database,
      now,
    );
    await expect(save(database, target)).rejects.toMatchObject({ status: 429 });
    expect(
      (await readVulnLabNotebook({ caseId: target }, database)).current
        .revision,
    ).toBe(0);
    expect(
      (
        await client.execute(
          "SELECT count(*) AS n FROM vulnlab_notebook_versions",
        )
      ).rows[0].n,
    ).toBe(1000);
  } finally {
    client.close();
  }
});
it("enforces the global 500-report bound while preserving coherent reports from other cases", async () => {
  const { client, database, id } = await fixture();
  let firstReport = "";
  try {
    for (let i = 0; i < 25; i++) {
      const caseId = i === 0 ? id : crypto.randomUUID();
      if (i)
        await updateVulnLab(
          {
            action: "start",
            id: caseId,
            scenarioId: "invoice-ownership",
            scenarioVersion: 2,
          },
          database,
          now,
        );
      await save(database, caseId);
      const p = await preview(database, caseId),
        text = JSON.stringify(p.value.report),
        snapshotHash = createHash("sha256").update(text).digest("hex");
      const rows = Array.from({ length: 20 }, () => ({
        id: crypto.randomUUID(),
        caseId,
        notebookRevision: 1,
        title: p.value.report.title,
        snapshot: text,
        snapshotHash,
        createdAt: now.toISOString(),
      }));
      if (i === 0) firstReport = rows[0].id;
      await database.insert(schema.vulnLabReports).values(rows);
      await updateVulnLab(
        { action: "abandon", id: crypto.randomUUID(), caseId, revision: 1 },
        database,
        now,
      );
    }
    expect(
      (await readVulnLabReport({ caseId: id, reportId: firstReport }, database))
        .report.notebookRevision,
    ).toBe(1);
    const target = crypto.randomUUID();
    await updateVulnLab(
      {
        action: "start",
        id: target,
        scenarioId: "invoice-ownership",
        scenarioVersion: 1,
      },
      database,
      now,
    );
    await save(database, target);
    const p = await preview(database, target);
    await expect(
      updateVulnLabNotebook(
        {
          ...p.request,
          action: "report",
          id: crypto.randomUUID(),
          reviewed: true,
          previewToken: p.value.previewToken,
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      (await readVulnLabNotebook({ caseId: target }, database)).reports
        .pagination.total,
    ).toBe(0);
    expect(
      (await client.execute("SELECT count(*) AS n FROM vulnlab_reports"))
        .rows[0].n,
    ).toBe(500);
  } finally {
    client.close();
  }
});
it("upgrades genuine pre-notebook cases without modifying answers, hints, snapshots or grades and creates no notebook on reads", async () => {
  const directory = await mkdtemp(
      join(tmpdir(), "gapsound-pre-vulnlab-notebook-"),
    ),
    client = createClient({ url: ":memory:" });
  try {
    for (const name of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) < "0032")
        await copyFile(join("migrations", name), join(directory, name));
    await migrateDatabase(client, directory);
    const database = drizzle(client, { schema }),
      id = crypto.randomUUID();
    await updateVulnLab(
      {
        action: "start",
        id,
        scenarioId: "invoice-ownership",
        scenarioVersion: 2,
      },
      database,
      now,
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
      now,
    );
    await revealVulnLabHint(
      { id: crypto.randomUUID(), caseId: id, scenarioVersion: 2, tier: 1 },
      database,
      now,
    );
    const cases = (await client.execute("SELECT * FROM vulnlab_cases")).rows,
      hints = (await client.execute("SELECT * FROM vulnlab_hint_reveals")).rows;
    expect(await migrateDatabase(client)).toEqual([
      "0032",
      "0033",
      "0034",
      "0035",
    ]);
    expect((await client.execute("SELECT * FROM vulnlab_cases")).rows).toEqual(
      cases,
    );
    expect(
      (await client.execute("SELECT * FROM vulnlab_hint_reveals")).rows,
    ).toEqual(hints);
    expect(
      (await readVulnLabNotebook({ caseId: id }, database)).current.revision,
    ).toBe(0);
    expect(await database.select().from(schema.vulnLabNotebooks)).toEqual([]);
    expect(await migrateDatabase(client)).toEqual([]);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
    const target = resolve(directory);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-vulnlab-notebook-")
    )
      throw Error("Unexpected fixture directory");
    await rm(target, { recursive: true, force: true });
  }
});
