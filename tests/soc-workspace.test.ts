import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateSoc, readSoc } from "../src/services/soc";
import {
  readSocWorkspace,
  readSocWorkspaceVersion,
  readSocReport,
  updateSocWorkspace,
} from "../src/services/soc-workspace";
import {
  emptySocWorkspace,
  socWorkspaceAction,
  socWorkspaceDocument,
  type SocWorkspaceDocument,
} from "../src/lib/soc-workspace";
const now = new Date("2026-12-03T20:00:00.000Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    id = crypto.randomUUID();
  await updateSoc(
    {
      action: "start",
      id,
      scenarioId: "harbor-lantern-logs",
      scenarioVersion: 1,
    },
    database,
    now,
  );
  return { client, database, id };
}
const document = (): SocWorkspaceDocument => ({
  ...emptySocWorkspace(),
  notes: "Private analyst **notes**",
  severity: "medium",
  severityReason: "Author-supplied sign-in evidence warrants review.",
  findings: "Success and authenticated denial require investigation.",
  unknowns: "Data access and attribution are unknown.",
  nextSteps: "Review appropriate follow-on telemetry.",
  bookmarks: [
    { kind: "curated", id: "e1", note: "First attempt" },
    { kind: "curated", id: "e4", note: "Success" },
    { kind: "log", id: "auth-4", note: "Captured copy" },
  ],
  timeline: [
    {
      id: crypto.randomUUID(),
      reference: { kind: "log", id: "auth-4" },
      annotation: "Later success",
    },
    {
      id: crypto.randomUUID(),
      reference: { kind: "curated", id: "e1" },
      annotation: "Earlier failure",
    },
  ],
});
async function saveInput(
  database: typeof import("../src/db").db,
  id: string,
  doc = document(),
) {
  const data = await readSocWorkspace({ caseId: id }, database);
  return {
    action: "save",
    id: crypto.randomUUID(),
    caseId: id,
    caseRevision: data.context.caseRevision,
    sourceToken: data.context.sourceToken,
    revision: data.current.revision,
    document: doc,
  };
}
async function reportInput(
  database: typeof import("../src/db").db,
  id: string,
) {
  const data = await readSocWorkspace({ caseId: id }, database);
  return {
    action: "report",
    id: crypto.randomUUID(),
    caseId: id,
    caseRevision: data.context.caseRevision,
    sourceToken: data.context.sourceToken,
    revision: data.current.revision,
    title: "Private incident handoff",
    reviewed: true,
  };
}
afterEach(() => vi.unstubAllGlobals());
it("reads empty workspaces and paginated frozen sources without creating records, revealing keys or fetching", async () => {
  const { client, database, id } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const before = await client.execute("SELECT total_changes() AS n");
    const data = await readSocWorkspace({ caseId: id }, database),
      logs = await readSocWorkspace(
        { caseId: id, source: "log", sourcePage: 8 },
        database,
      );
    expect(data.current.revision).toBe(0);
    expect(data.current.snapshot.document).toEqual(emptySocWorkspace());
    expect(data.candidates.items).toHaveLength(7);
    expect(logs.candidates.items).toHaveLength(15);
    expect(logs.candidates.pagination.total).toBe(155);
    expect((await client.execute("SELECT total_changes() AS n")).rows).toEqual(
      before.rows,
    );
    for (const table of [
      "soc_workspaces",
      "soc_workspace_versions",
      "soc_reports",
      "soc_workspace_actions",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
    expect(JSON.stringify(data)).not.toContain("correctChoiceId");
    expect(JSON.stringify(data)).not.toContain("groundTruth");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("saves immutable analyst versions and exact retries independently from authored case progress", async () => {
  const { client, database, id } = await fixture();
  try {
    const before = await readSoc({ id }, database),
      first = await saveInput(database, id);
    const receipt = await updateSocWorkspace(first, database, now);
    await updateSocWorkspace(first, database, now);
    expect(receipt).toMatchObject({ revision: 1, reportId: null });
    expect(
      await database.select().from(schema.socWorkspaceVersions),
    ).toHaveLength(1);
    const data = await readSocWorkspace({ caseId: id }, database);
    expect(
      data.current.snapshot.evidence.map((e) => e.kind + ":" + e.id),
    ).toEqual(["curated:e1", "curated:e4", "log:auth-4"]);
    expect(data.current.snapshot.document.notes).toBe(first.document.notes);
    expect(await readSoc({ id }, database)).toEqual(before);
    await expect(
      updateSocWorkspace({ ...first, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("progress changed");
    await expect(
      updateSocWorkspace(
        { ...first, document: { ...first.document, notes: "different" } },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    const second = await saveInput(database, id, {
      ...first.document,
      notes: "Later private notes",
      bookmarks: [],
      timeline: [],
    });
    await updateSocWorkspace(second, database, now);
    expect(
      (await readSocWorkspaceVersion({ caseId: id, version: 1 }, database))
        .snapshot.document.notes,
    ).toBe(first.document.notes);
    expect(
      (await readSocWorkspace({ caseId: id }, database)).current.revision,
    ).toBe(2);
    expect(await updateSocWorkspace(first, database, now)).toEqual(receipt);
    for (const table of [
      "sessions",
      "recall_schedules",
      "scheduled_reviews",
      "daily_briefings",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
  } finally {
    client.close();
  }
});
it("fences changed case progress and source context while preserving drafts/history", async () => {
  const { client, database, id } = await fixture();
  try {
    const draft = await saveInput(database, id);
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
    await expect(updateSocWorkspace(draft, database, now)).rejects.toThrow(
      "progress changed",
    );
    expect(
      (await readSocWorkspace({ caseId: id }, database)).current.revision,
    ).toBe(0);
    const fresh = await saveInput(database, id);
    await expect(
      updateSocWorkspace(
        { ...fresh, sourceToken: "0".repeat(64) },
        database,
        now,
      ),
    ).rejects.toThrow("progress changed");
    await updateSocWorkspace(fresh, database, now);
    expect(
      (await readSocWorkspace({ caseId: id }, database)).current.snapshot
        .contextAtSave.caseRevision,
    ).toBe(2);
  } finally {
    client.close();
  }
});
it("creates reviewed immutable reports from saved work, sorts the selected timeline and excludes unselected/full source data", async () => {
  const { client, database, id } = await fixture();
  try {
    const doc = document();
    await updateSocWorkspace(await saveInput(database, id, doc), database, now);
    const input = await reportInput(database, id);
    const receipt = await updateSocWorkspace(input, database, now);
    await updateSocWorkspace(input, database, now);
    const report = await readSocReport(
      { caseId: id, reportId: receipt.reportId },
      database,
    );
    expect(report.report.snapshot.timeline.map((t) => t.reference.id)).toEqual([
      "e1",
      "auth-4",
    ]);
    expect(report.report.snapshot.investigation.document.notes).toBe(doc.notes);
    expect(report.report.snapshot.context.status).toBe("active");
    expect(report.report.snapshot.investigation.evidence).toHaveLength(3);
    expect(JSON.stringify(report)).not.toContain("correctChoiceId");
    expect(JSON.stringify(report)).not.toContain("groundTruth");
    expect(JSON.stringify(report)).not.toContain("svc-monitor@");
    expect(
      new TextEncoder().encode(JSON.stringify(report)).length,
    ).toBeLessThan(131072);
    await updateSocWorkspace(
      await saveInput(database, id, { ...doc, notes: "Changed after report" }),
      database,
      now,
    );
    await updateSoc(
      { action: "abandon", id: crypto.randomUUID(), caseId: id, revision: 1 },
      database,
      now,
    );
    expect(
      await readSocReport({ caseId: id, reportId: receipt.reportId }, database),
    ).toEqual(report);
    await database
      .update(schema.socLogSnapshots)
      .set({ snapshot: "corrupt" })
      .where(eq(schema.socLogSnapshots.caseId, id));
    expect(
      await readSocReport({ caseId: id, reportId: receipt.reportId }, database),
    ).toEqual(report);
    expect(
      (await readSocWorkspaceVersion({ caseId: id, version: 1 }, database))
        .snapshot.evidence,
    ).toEqual(report.report.snapshot.investigation.evidence);
    await expect(
      updateSocWorkspace(await saveInput(database, id, doc), database, now),
    ).rejects.toThrow("integrity");
    const next = await reportInput(database, id);
    const created = await updateSocWorkspace(next, database, now);
    expect(
      (
        await readSocReport(
          { caseId: id, reportId: created.reportId },
          database,
        )
      ).report.snapshot.context.status,
    ).toBe("abandoned");
  } finally {
    client.close();
  }
});
it("rejects unreviewed/unsaved/incomplete reporting and forged, duplicate or foreign evidence references", async () => {
  const { client, database, id } = await fixture();
  try {
    const input = await saveInput(database, id);
    expect(socWorkspaceAction.safeParse({ ...input, score: 10 }).success).toBe(
      false,
    );
    expect(
      socWorkspaceDocument.safeParse({ ...input.document, severityReason: "" })
        .success,
    ).toBe(false);
    for (const doc of [
      {
        ...input.document,
        bookmarks: [...input.document.bookmarks, input.document.bookmarks[0]],
      },
      {
        ...input.document,
        timeline: [...input.document.timeline, input.document.timeline[0]],
      },
      {
        ...input.document,
        timeline: [
          {
            id: crypto.randomUUID(),
            reference: { kind: "curated", id: "e7" },
            annotation: "Not bookmarked",
          },
        ],
      },
    ])
      expect(socWorkspaceDocument.safeParse(doc).success).toBe(false);
    for (const bookmark of [
      { kind: "log", id: "e4", note: "" },
      { kind: "curated", id: "auth-4", note: "" },
      { kind: "curated", id: "missing", note: "" },
    ])
      await expect(
        updateSocWorkspace(
          {
            ...input,
            document: {
              ...input.document,
              bookmarks: [bookmark],
              timeline: [],
            },
          },
          database,
          now,
        ),
      ).rejects.toThrow("frozen case");
    expect(
      socWorkspaceAction.safeParse({
        ...(await reportInput(database, id)),
        reviewed: false,
      }).success,
    ).toBe(false);
    await updateSocWorkspace(
      await saveInput(database, id, emptySocWorkspace()),
      database,
      now,
    );
    await expect(
      updateSocWorkspace(await reportInput(database, id), database, now),
    ).rejects.toThrow("findings");
    await expect(
      readSocReport(
        { caseId: crypto.randomUUID(), reportId: crypto.randomUUID() },
        database,
      ),
    ).rejects.toThrow("no longer");
    await expect(
      readSocWorkspaceVersion({ caseId: id, version: 2 }, database),
    ).rejects.toThrow("no longer");
  } finally {
    client.close();
  }
});
it("rolls current/version/report changes back if an action receipt cannot commit", async () => {
  const { client, database, id } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER fail_workspace_receipt BEFORE INSERT ON soc_workspace_actions BEGIN SELECT RAISE(FAIL,'synthetic receipt failure'); END",
    );
    const first = await saveInput(database, id);
    await expect(updateSocWorkspace(first, database, now)).rejects.toThrow();
    expect(await database.select().from(schema.socWorkspaces)).toHaveLength(0);
    expect(
      await database.select().from(schema.socWorkspaceVersions),
    ).toHaveLength(0);
    await client.execute("DROP TRIGGER fail_workspace_receipt");
    await updateSocWorkspace(first, database, now);
    await client.execute(
      "CREATE TRIGGER fail_report_receipt BEFORE INSERT ON soc_workspace_actions WHEN NEW.kind='report' BEGIN SELECT RAISE(FAIL,'synthetic report receipt failure'); END",
    );
    await expect(
      updateSocWorkspace(await reportInput(database, id), database, now),
    ).rejects.toThrow();
    expect(await database.select().from(schema.socReports)).toHaveLength(0);
    expect(
      (await readSocWorkspace({ caseId: id }, database)).current.revision,
    ).toBe(1);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("bounds UTF-8 documents and SQL snapshots, detects malformed history and validates pages", async () => {
  const { client, database, id } = await fixture();
  try {
    const doc = {
      ...emptySocWorkspace(),
      notes: "界".repeat(4000),
      findings: "界".repeat(2000),
      unknowns: "界".repeat(2000),
      nextSteps: "界".repeat(2000),
    };
    await expect(
      updateSocWorkspace(await saveInput(database, id, doc), database, now),
    ).rejects.toThrow("byte bound");
    expect(
      (await readSocWorkspace({ caseId: id }, database)).current.revision,
    ).toBe(0);
    await updateSocWorkspace(await saveInput(database, id), database, now);
    await expect(
      database
        .update(schema.socWorkspaces)
        .set({ snapshot: "x".repeat(65537) }),
    ).rejects.toThrow();
    for (const q of [
      { caseId: id, sourcePage: 26 },
      { caseId: id, historyPage: 0 },
      { caseId: id, query: "x".repeat(121) },
    ])
      await expect(readSocWorkspace(q, database)).rejects.toThrow();
    const report = await updateSocWorkspace(
      await reportInput(database, id),
      database,
      now,
    );
    await expect(
      database.update(schema.socReports).set({ snapshot: "x".repeat(98305) }),
    ).rejects.toThrow();
    await database
      .update(schema.socReports)
      .set({ snapshot: "invalid" })
      .where(eq(schema.socReports.id, report.reportId!));
    await expect(
      readSocReport({ caseId: id, reportId: report.reportId }, database),
    ).rejects.toThrow("invalid");
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
  } finally {
    client.close();
  }
});
it("paginates immutable revisions/reports beyond twenty with sequence ordering across backward timestamps", async () => {
  const { client, database, id } = await fixture();
  try {
    for (let i = 0; i < 21; i++) {
      await updateSocWorkspace(
        await saveInput(database, id, { ...document(), notes: "Version " + i }),
        database,
        new Date(now.getTime() - i * 1000),
      );
      await updateSocWorkspace(
        { ...(await reportInput(database, id)), title: "Report " + i },
        database,
        new Date(now.getTime() - i * 1000),
      );
    }
    const page = await readSocWorkspace(
      { caseId: id, historyPage: 2, reportPage: 2 },
      database,
    );
    expect(page.history.items).toHaveLength(1);
    expect(page.history.items[0].revision).toBe(1);
    expect(page.reports.items).toHaveLength(1);
    expect(page.reports.items[0].title).toBe("Report 0");
    expect(
      (await readSocWorkspace({ caseId: id }, database)).reports.items[0].title,
    ).toBe("Report 20");
    expect(page.current.revision).toBe(21);
  } finally {
    client.close();
  }
});
it("enforces retained version/report/action ceilings without erasure and still replays existing receipts at capacity", async () => {
  const { client, database, id } = await fixture();
  try {
    await updateSoc(
      { action: "abandon", id: crypto.randomUUID(), caseId: id, revision: 1 },
      database,
      now,
    );
    const ids: string[] = [];
    let firstReceiptInput: Awaited<ReturnType<typeof saveInput>> | undefined;
    for (let i = 0; i < 11; i++) {
      const caseId = i === 0 ? id : crypto.randomUUID();
      if (i) {
        await updateSoc(
          {
            action: "start",
            id: caseId,
            scenarioId: "suspicious-sign-in",
            scenarioVersion: 1,
          },
          database,
          now,
        );
        await updateSoc(
          { action: "abandon", id: crypto.randomUUID(), caseId, revision: 1 },
          database,
          now,
        );
      }
      const input = await saveInput(database, caseId, {
        ...emptySocWorkspace(),
        findings: "Recorded finding",
        unknowns: "Recorded unknown",
      });
      await updateSocWorkspace(input, database, now);
      if (i === 0) firstReceiptInput = input;
      ids.push(caseId);
      const target = i === 0 ? 99 : i === 10 ? 1 : 100;
      if (target > 1) {
        await client.execute({
          sql: "WITH RECURSIVE n(x) AS (VALUES(2) UNION ALL SELECT x+1 FROM n WHERE x<?) INSERT INTO soc_workspace_versions(case_id,revision,snapshot,saved_at) SELECT case_id,x,snapshot,saved_at FROM soc_workspaces,n WHERE case_id=?",
          args: [target, caseId],
        });
        await database
          .update(schema.socWorkspaces)
          .set({ revision: target })
          .where(eq(schema.socWorkspaces.caseId, caseId));
      }
    }
    expect(
      (await client.execute("SELECT count(*) AS n FROM soc_workspace_versions"))
        .rows[0].n,
    ).toBe(1000);
    await expect(
      updateSocWorkspace(await saveInput(database, ids[0]), database, now),
    ).rejects.toThrow("capacity");
    await expect(
      updateSocWorkspace(await saveInput(database, ids[1]), database, now),
    ).rejects.toThrow("capacity");
    for (let i = 0; i < 10; i++) {
      const made = await updateSocWorkspace(
        await reportInput(database, ids[i]),
        database,
        now,
      );
      await client.execute({
        sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<99) INSERT INTO soc_reports(id,case_id,workspace_revision,title,snapshot,created_at) SELECT printf('11111111-1111-4111-8111-%012x',x+?),case_id,workspace_revision,title,snapshot,created_at FROM soc_reports,n WHERE id=?",
        args: [i * 1000, made.reportId!],
      });
    }
    expect(
      (await client.execute("SELECT count(*) AS n FROM soc_reports")).rows[0].n,
    ).toBe(1000);
    await expect(
      updateSocWorkspace(await reportInput(database, ids[10]), database, now),
    ).rejects.toThrow("report capacity");
    const n = Number(
      (await client.execute("SELECT count(*) AS n FROM soc_workspace_actions"))
        .rows[0].n,
    );
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<?) INSERT INTO soc_workspace_actions(id,case_id,kind,request_hash,revision,created_at) SELECT printf('99999999-9999-4999-8999-%012x',x),?,'save',?,99,? FROM n",
      args: [2000 - n, id, "0".repeat(64), now.toISOString()],
    });
    await expect(
      updateSocWorkspace(await saveInput(database, id), database, now),
    ).rejects.toThrow("action capacity");
    expect(
      await updateSocWorkspace(firstReceiptInput, database, now),
    ).toMatchObject({ revision: 1, reportId: null });
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
