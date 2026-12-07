import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { mkdtemp, readdir, copyFile, rm } from "node:fs/promises";
import { join, resolve, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateSoc } from "../src/services/soc";
import { socCatalog } from "../src/lib/soc-scenarios";
import { emptySocWorkspace } from "../src/lib/soc-workspace";
import {
  readSocWorkspace,
  updateSocWorkspace,
} from "../src/services/soc-workspace";
import { updatePhishguardHistory } from "../src/services/phishguard-history";
import { updateRecall, readRecall, exportRecall } from "../src/services/recall";
import { saveNote, exportNotes } from "../src/services/notebook";
import { updateReview } from "../src/services/reviews";
import {
  readDefensiveLearning,
  readDefensiveConnection,
  updateDefensiveLearning,
} from "../src/services/defensive-learning";
import type {
  DefensiveSelection,
  DefensiveDraft,
} from "../src/lib/defensive-learning";
const now = new Date("2026-12-04T18:00:00.000Z");
const note: DefensiveDraft = {
  kind: "notebook",
  title: "Authored study",
  body: "My manually written **learning** note.",
  tags: "SOC, learning",
};
async function fixture(directory = "migrations") {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client, directory);
  const database = drizzle(client, { schema }),
    caseId = crypto.randomUUID(),
    deckId = crypto.randomUUID();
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
    {
      action: "submit",
      id: crypto.randomUUID(),
      caseId,
      revision: 1,
      answers: Object.fromEntries(
        socCatalog()[0].questions.map((q) => [q.id, q.correctChoiceId]),
      ),
    },
    database,
    now,
  );
  const workspace = await readSocWorkspace({ caseId }, database),
    document = {
      ...emptySocWorkspace(),
      notes: "PRIVATE_SOC_NOTES",
      findings: "Private findings",
      unknowns: "Private unknowns",
    };
  await updateSocWorkspace(
    {
      action: "save",
      id: crypto.randomUUID(),
      caseId,
      caseRevision: workspace.context.caseRevision,
      sourceToken: workspace.context.sourceToken,
      revision: 0,
      document,
    },
    database,
    now,
  );
  const report = await updateSocWorkspace(
    {
      action: "report",
      id: crypto.randomUUID(),
      caseId,
      caseRevision: workspace.context.caseRevision,
      sourceToken: workspace.context.sourceToken,
      revision: 1,
      title: "SOC source report",
      reviewed: true,
    },
    database,
    now,
  );
  const input = {
    headers: "From: desk@harbor-lantern.example",
    body: "PRIVATE_EMAIL_SOURCE_BODY password",
    sanitized: true,
  };
  const p = await updatePhishguardHistory(
    { action: "preview", title: "Saved source analysis", input },
    database,
    now,
  );
  if (!("previewHash" in p)) throw Error();
  const analysisId = crypto.randomUUID();
  await updatePhishguardHistory(
    {
      action: "save",
      id: analysisId,
      title: "Saved source analysis",
      input,
      previewHash: p.previewHash,
      reviewed: true,
    },
    database,
    now,
  );
  const rp = await updatePhishguardHistory(
    {
      action: "report-preview",
      analysisId,
      title: "Saved heuristic report",
      notes: "PRIVATE_PHISH_REPORT_NOTES",
    },
    database,
    now,
  );
  if (!("previewHash" in rp)) throw Error();
  const phishReport = crypto.randomUUID();
  await updatePhishguardHistory(
    {
      action: "report",
      id: phishReport,
      analysisId,
      title: "Saved heuristic report",
      notes: "PRIVATE_PHISH_REPORT_NOTES",
      previewHash: rp.previewHash,
      reviewed: true,
    },
    database,
    now,
  );
  await updateRecall(
    {
      action: "create",
      id: deckId,
      deckId: null,
      deckRevision: null,
      document: { kind: "deck", title: "Study deck", description: "Original" },
    },
    database,
    now,
  );
  const selections: DefensiveSelection[] = [
    { kind: "soc-case", id: caseId },
    { kind: "soc-investigation", id: caseId },
    { kind: "soc-report", id: report.reportId! },
    { kind: "phishguard-analysis", id: analysisId },
    { kind: "phishguard-report", id: phishReport },
  ];
  return { client, database, caseId, deckId, selections };
}
async function prepare(
  database: ReturnType<typeof drizzle<typeof schema>>,
  selection: DefensiveSelection,
  draft: DefensiveDraft = note,
) {
  const p = await updateDefensiveLearning(
    { action: "preview", selection, draft },
    database,
    now,
  );
  if (!("snapshot" in p)) throw Error();
  return p;
}
async function save(
  database: ReturnType<typeof drizzle<typeof schema>>,
  selection: DefensiveSelection,
  draft: DefensiveDraft = note,
) {
  const p = await prepare(database, selection, draft);
  const action = {
    action: "save",
    id: crypto.randomUUID(),
    selection,
    draft,
    previewHash: p.previewHash,
    reviewed: true,
  };
  await updateDefensiveLearning(action, database, now);
  return { p, action };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("previews all five saved source types without copying source bodies, keys, notes or creating study records", async () => {
  const { client, database, selections } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    for (const selection of selections) {
      const list = await readDefensiveLearning(
        { kind: selection.kind },
        database,
      );
      expect(list.sources.items.some((s) => s.id === selection.id)).toBe(true);
      const p = await prepare(database, selection);
      expect(p.snapshot.source.kind).toBe(selection.kind);
      expect(p.snapshot.source.fingerprint).toMatch(/^[a-f0-9]{64}$/);
      const text = JSON.stringify(p);
      for (const hidden of [
        "PRIVATE_EMAIL_SOURCE_BODY",
        "PRIVATE_SOC_NOTES",
        "PRIVATE_PHISH_REPORT_NOTES",
        "correctChoiceId",
        "groundTruth",
      ])
        expect(text).not.toContain(hidden);
      expect(
        p.snapshot.target.kind === "notebook" && p.snapshot.target.body,
      ).toContain("Source fingerprint:");
    }
    expect(
      await database.select().from(schema.defensiveLearningConnections),
    ).toHaveLength(0);
    expect(await database.select().from(schema.notes)).toHaveLength(0);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("atomically creates all destination types from all source types, preserving original source data and training/schedule state", async () => {
  const { client, database, selections, deckId } = await fixture();
  try {
    const before = await database.select().from(schema.socCases),
      phishBefore = await database.select().from(schema.phishguardAnalyses);
    for (const selection of selections)
      for (const draft of [
        note,
        {
          kind: "review",
          title: "Manually authored concept",
          dueDay: "2026-12-10",
        },
        {
          kind: "card",
          deckId,
          deckRevision: 1,
          prompt: "My question?",
          answer: "My answer",
          explanation: "My explanation",
          tags: ["soc"],
        },
      ] as DefensiveDraft[]) {
        const { p, action } = await save(database, selection, draft);
        await updateDefensiveLearning(action, database, now);
        const connection = await readDefensiveConnection(
          { id: action.id },
          database,
        );
        expect(connection.connection.snapshot).toEqual(p.snapshot);
        expect(connection.current.changed).toBe(false);
        if (draft.kind === "card") {
          const card = await readRecall(action.id, 1, database);
          expect(
            card.record.document.kind === "card" &&
              card.record.document.explanation,
          ).toContain(selection.id);
          expect(
            card.record.document.kind === "card" && card.record.document.answer,
          ).toBe("My answer");
        }
      }
    expect(
      await database.select().from(schema.defensiveLearningConnections),
    ).toHaveLength(15);
    expect(await database.select().from(schema.notes)).toHaveLength(5);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      5,
    );
    expect(await database.select().from(schema.socCases)).toEqual(before);
    expect(await database.select().from(schema.phishguardAnalyses)).toEqual(
      phishBefore,
    );
    for (const table of [
      "sessions",
      "recall_schedules",
      "recall_review_sessions",
      "recall_quiz_attempts",
    ])
      expect(
        (await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n,
      ).toBe(0);
    expect(
      (await exportNotes({}, undefined, database, now)).items.some((n) =>
        n.body.includes("Defensive study provenance"),
      ),
    ).toBe(true);
    expect(
      JSON.stringify(await exportRecall(deckId, undefined, database)),
    ).toContain("Defensive study provenance");
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("requires exact reviewed content, rejects source/deck changes, and preserves retry receipts after subsequent changes", async () => {
  const { client, database, selections, caseId, deckId } = await fixture();
  try {
    const selection = selections[1],
      p = await prepare(database, selection),
      action = {
        action: "save",
        id: crypto.randomUUID(),
        selection,
        draft: note,
        previewHash: p.previewHash,
        reviewed: true,
      };
    for (const bad of [
      { ...action, reviewed: false },
      { ...action, source: p.snapshot.source },
      { ...action, draft: { ...note, title: "Changed" } },
      { ...action, previewHash: "0".repeat(64) },
    ])
      await expect(
        updateDefensiveLearning(bad, database, now),
      ).rejects.toThrow();
    await updateDefensiveLearning(action, database, now);
    const current = await readSocWorkspace({ caseId }, database);
    await updateSocWorkspace(
      {
        action: "save",
        id: crypto.randomUUID(),
        caseId,
        revision: 1,
        caseRevision: current.context.caseRevision,
        sourceToken: current.context.sourceToken,
        document: {
          ...current.current.snapshot.document,
          notes: "New journal revision",
        },
      },
      database,
      now,
    );
    await expect(
      updateDefensiveLearning(
        { ...action, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("preview changed");
    await updateDefensiveLearning(action, database, now);
    await expect(
      updateDefensiveLearning(
        { ...action, draft: { ...note, title: "Conflict" } },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    const card: DefensiveDraft = {
      kind: "card",
      deckId,
      deckRevision: 1,
      prompt: "Q?",
      answer: "A",
      explanation: "",
      tags: [],
    };
    const cp = await prepare(database, selections[0], card);
    await updateRecall(
      {
        action: "edit",
        id: deckId,
        deckId: null,
        deckRevision: null,
        revision: 1,
        document: { kind: "deck", title: "Updated deck", description: "" },
      },
      database,
      now,
    );
    await expect(
      updateDefensiveLearning(
        {
          action: "save",
          id: crypto.randomUUID(),
          selection: selections[0],
          draft: card,
          previewHash: cp.previewHash,
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow("deck changed");
  } finally {
    client.close();
  }
});
it("keeps immutable provenance when targets are edited/completed/archived and sources later become unavailable", async () => {
  const { client, database, selections, deckId } = await fixture();
  try {
    const n = await save(database, selections[3]);
    const frozen = (
      await readDefensiveConnection({ id: n.action.id }, database)
    ).connection;
    await saveNote(
      {
        action: "note",
        id: n.action.id,
        revision: 0,
        title: "Edited target",
        body: "Edited body",
        tags: "",
      },
      database,
      now,
    );
    const changed = await readDefensiveConnection(
      { id: n.action.id },
      database,
    );
    expect(changed.current.changed).toBe(true);
    expect(changed.connection).toEqual(frozen);
    const r = await save(database, selections[3], {
      kind: "review",
      title: "Concept",
      dueDay: "2026-12-10",
    });
    await expect(
      save(database, selections[3], {
        kind: "review",
        title: "Concept",
        dueDay: "2026-12-11",
      }),
    ).rejects.toThrow("pending review");
    await updateReview({ action: "complete", id: r.action.id }, database, now);
    expect(
      (await readDefensiveConnection({ id: r.action.id }, database)).current
        .state,
    ).toBe("manually completed");
    await save(database, selections[3], {
      kind: "review",
      title: "Concept",
      dueDay: "2026-12-12",
    });
    const c = await save(database, selections[0], {
      kind: "card",
      deckId,
      deckRevision: 1,
      prompt: "Q",
      answer: "A",
      explanation: "",
      tags: [],
    });
    await updateRecall(
      {
        action: "archive",
        id: deckId,
        deckId: null,
        deckRevision: null,
        revision: 1,
      },
      database,
      now,
    );
    expect(
      (await readDefensiveConnection({ id: c.action.id }, database)).current
        .changed,
    ).toBe(true);
    await database
      .update(schema.phishguardAnalyses)
      .set({ snapshot: "{}" })
      .where(eq(schema.phishguardAnalyses.id, selections[3].id));
    expect(
      (await readDefensiveConnection({ id: n.action.id }, database)).connection,
    ).toEqual(frozen);
    await expect(prepare(database, selections[3])).rejects.toThrow("invalid");
  } finally {
    client.close();
  }
});
it("rolls back target/tag/card-history creation if provenance fails and refuses retroactive attachment to manual targets", async () => {
  const { client, database, selections, deckId } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER fail_study BEFORE INSERT ON defensive_learning_connections BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END",
    );
    for (const draft of [
      note,
      {
        kind: "card",
        deckId,
        deckRevision: 1,
        prompt: "Q",
        answer: "A",
        explanation: "",
        tags: [],
      },
    ] as DefensiveDraft[])
      await expect(save(database, selections[0], draft)).rejects.toThrow();
    expect(await database.select().from(schema.notes)).toHaveLength(0);
    expect(await database.select().from(schema.noteTags)).toHaveLength(0);
    expect(await database.select().from(schema.recallRecords)).toHaveLength(1);
    expect(await database.select().from(schema.recallVersions)).toHaveLength(1);
    await client.execute("DROP TRIGGER fail_study");
    const id = crypto.randomUUID();
    await database.insert(schema.notes).values({
      id,
      title: "Manual",
      body: "Original",
      tags: "",
      createdAt: now.toISOString(),
    });
    const p = await prepare(database, selections[0]);
    await expect(
      updateDefensiveLearning(
        {
          action: "save",
          id,
          selection: selections[0],
          draft: note,
          previewHash: p.previewHash,
          reviewed: true,
        },
        database,
        now,
      ),
    ).rejects.toThrow("retroactively");
    expect((await database.select().from(schema.notes))[0].body).toBe(
      "Original",
    );
  } finally {
    client.close();
  }
});
it("paginates beyond 20 and preserves records/replays at the 500-connection cap and UTF-8/SQL bounds", async () => {
  const { client, database, selections } = await fixture();
  try {
    const { action } = await save(database, selections[0]);
    const [row] = await database
        .select()
        .from(schema.defensiveLearningConnections),
      [target] = await database.select().from(schema.notes);
    for (let i = 1; i < 500; i++) {
      const id = crypto.randomUUID();
      await database.insert(schema.notes).values({ ...target, id });
      await database.insert(schema.defensiveLearningConnections).values({
        ...row,
        seq: undefined,
        id,
        noteId: id,
        createdAt: "2026-01-01T00:00:00.000Z",
        requestHash: "0".repeat(64),
      });
    }
    const last = await readDefensiveLearning({ connectionPage: 25 }, database);
    expect(last.connections.items).toHaveLength(20);
    expect(last.connections.items.at(-1)?.id).toBe(action.id);
    expect(last.connections.pagination.total).toBe(500);
    await expect(save(database, selections[0])).rejects.toThrow("capacity");
    await updateDefensiveLearning(action, database, now);
    await expect(
      prepare(database, selections[0], { ...note, body: "界".repeat(9000) }),
    ).rejects.toThrow("UTF-8");
    const id = crypto.randomUUID();
    await database.insert(schema.notes).values({ ...target, id });
    await expect(
      database
        .insert(schema.defensiveLearningConnections)
        .values({ ...row, seq: undefined, id, noteId: null }),
    ).rejects.toThrow();
    await expect(
      database.insert(schema.defensiveLearningConnections).values({
        ...row,
        seq: undefined,
        id,
        noteId: id,
        snapshot: "x".repeat(65537),
      }),
    ).rejects.toThrow();
    for (const q of [
      { page: 51 },
      { deckPage: 51 },
      { connectionPage: 26 },
      { kind: "url" },
    ])
      await expect(readDefensiveLearning(q, database)).rejects.toThrow();
    expect(
      (await client.execute("PRAGMA quick_check")).rows[0].quick_check,
    ).toBe("ok");
  } finally {
    client.close();
  }
});
it("upgrades a genuine pre-connection database without backfill or changing existing source records", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gapsound-pre-study-")),
    client = createClient({ url: ":memory:" });
  try {
    for (const name of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(name) && name.slice(0, 4) < "0029")
        await copyFile(join("migrations", name), join(dir, name));
    await migrateDatabase(client, dir);
    const database = drizzle(client, { schema }),
      id = crypto.randomUUID();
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
      (await readDefensiveLearning({}, database)).connections.pagination.total,
    ).toBe(0);
    expect(await migrateDatabase(client)).toEqual([]);
  } finally {
    client.close();
    const target = resolve(dir);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-study-")
    )
      throw Error("Unexpected synthetic migration directory");
    await rm(target, { recursive: true, force: true });
  }
});

it("widens the existing study ledger atomically without changing old copies, hashes, receipts, IDs or sequence ordering", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gapsound-pre-study-"));
  let client: Awaited<ReturnType<typeof fixture>>["client"] | undefined;
  try {
    for (const file of await readdir("migrations"))
      if (/^\d{4}_.+\.sql$/.test(file) && file.slice(0, 4) < "0035")
        await copyFile(join("migrations", file), join(dir, file));
    const f = await fixture(dir);
    client = f.client;
    for (const selection of f.selections) await save(f.database, selection);
    const before = (
      await client.execute(
        "SELECT * FROM defensive_learning_connections ORDER BY seq",
      )
    ).rows;
    const exports = [];
    for (const row of before)
      exports.push(await readDefensiveConnection({ id: row.id }, f.database));
    expect(await migrateDatabase(client)).toEqual(["0035"]);
    expect(await migrateDatabase(client)).toEqual([]);
    expect(
      (
        await client.execute(
          "SELECT * FROM defensive_learning_connections ORDER BY seq",
        )
      ).rows,
    ).toEqual(before);
    const afterExports = [];
    for (const row of before)
      afterExports.push(
        await readDefensiveConnection({ id: row.id }, f.database),
      );
    expect(afterExports).toEqual(exports);
    const next = await save(f.database, f.selections[0], {
      ...note,
      title: "Next retained copy",
    });
    const row = (
      await client.execute({
        sql: "SELECT seq FROM defensive_learning_connections WHERE id=?",
        args: [next.action.id],
      })
    ).rows[0];
    expect(Number(row.seq)).toBeGreaterThan(Number(before.at(-1)!.seq));
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client?.close();
    const target = resolve(dir);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("gapsound-pre-study-")
    )
      throw Error("Unsafe fixture cleanup");
    await rm(target, { recursive: true, force: true });
  }
});
