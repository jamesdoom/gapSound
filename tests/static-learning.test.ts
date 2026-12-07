import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateVulnLab } from "../src/services/vulnlab";
import { updateSentinel } from "../src/services/sentinel";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";
import { emptyVulnLabNotebook } from "../src/lib/vulnlab-notebook";
import { emptySentinelEvaluation } from "../src/lib/sentinel-evaluation";
import {
  readVulnLabNotebook,
  updateVulnLabNotebook,
} from "../src/services/vulnlab-notebook";
import {
  readSentinelEvaluation,
  saveSentinelEvaluation,
} from "../src/services/sentinel-evaluation";
import {
  readDefensiveLearning,
  updateDefensiveLearning,
  readDefensiveConnection,
} from "../src/services/defensive-learning";
import { readLearning } from "../src/services/learning";
import { updateRecall } from "../src/services/recall";
import type {
  DefensiveSelection,
  DefensiveDraft,
} from "../src/lib/defensive-learning";
const now = new Date("2026-12-07T19:00:00Z"),
  query = { day: "2026-12-07" },
  privateMarker = "DO_NOT_COPY_PRIVATE_STATIC_WORK";
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    vulnId = crypto.randomUUID(),
    sentinelId = crypto.randomUUID(),
    deckId = crypto.randomUUID();
  for (const [kind, id, s] of [
    ["v", vulnId, vulnLabCatalog()[0]],
    ["s", sentinelId, sentinelCatalog()[2]],
  ] as const) {
    const update = kind === "v" ? updateVulnLab : updateSentinel;
    await update(
      { action: "start", id, scenarioId: s.id, scenarioVersion: s.version },
      database,
      now,
    );
    await update(
      {
        action: "submit",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
        answers: Object.fromEntries(
          s.questions.map((q) => [q.id, q.correctChoiceId]),
        ),
      },
      database,
      now,
    );
  }
  const n = await readVulnLabNotebook({ caseId: vulnId }, database),
    document = {
      ...emptyVulnLabNotebook(),
      notes: privateMarker,
      findings: "Private finding",
      remediation: privateMarker,
      unknowns: "Private unknowns",
      references: [
        {
          id: crypto.randomUUID(),
          evidenceId: "handler",
          startLine: 3,
          endLine: 5,
          annotation: "Private excerpt",
        },
      ],
    };
  const context = (d: typeof n) => ({
    caseId: vulnId,
    caseRevision: d.context.caseRevision,
    sourceToken: d.context.sourceToken,
    revision: d.current.revision,
  });
  await updateVulnLabNotebook(
    { action: "save", id: crypto.randomUUID(), ...context(n), document },
    database,
    now,
  );
  const saved = await readVulnLabNotebook({ caseId: vulnId }, database);
  const p = await updateVulnLabNotebook(
    { action: "preview", ...context(saved), title: "Static private report" },
    database,
    now,
  );
  if (!("preview" in p) || !p.preview) throw Error();
  const report = await updateVulnLabNotebook(
    {
      action: "report",
      id: crypto.randomUUID(),
      ...context(saved),
      title: "Static private report",
      reviewed: true,
      previewToken: p.preview.previewToken,
    },
    database,
    now,
  );
  const e = await readSentinelEvaluation({ caseId: sentinelId }, database);
  await saveSentinelEvaluation(
    {
      id: crypto.randomUUID(),
      caseId: sentinelId,
      sourceHash: e.sourceHash,
      revision: 0,
      document: { ...emptySentinelEvaluation(), comparison: privateMarker },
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
      document: {
        kind: "deck",
        title: "Authored learning deck",
        description: "",
      },
    },
    database,
    now,
  );
  return {
    client,
    database,
    vulnId,
    sentinelId,
    reportId: report.reportId!,
    deckId,
    context,
    document,
  };
}
const note: DefensiveDraft = {
  kind: "notebook",
  title: "My learning",
  body: "Only my manually authored study content.",
  tags: "security",
};
async function preview(
  selection: DefensiveSelection,
  draft: DefensiveDraft,
  database: typeof import("../src/db").db,
) {
  const p = await updateDefensiveLearning(
    { action: "preview", selection, draft },
    database,
    now,
  );
  if (!("snapshot" in p)) throw Error();
  return p;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("connects all five validated static sources to all three authored destinations with metadata only, exact receipts and unchanged source/schedules", async () => {
  const f = await fixture();
  try {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const beforeV = await f.database.select().from(schema.vulnLabCases),
      beforeS = await f.database.select().from(schema.sentinelCases);
    for (const selection of [
      { kind: "vulnlab-case", id: f.vulnId },
      { kind: "vulnlab-notebook", id: f.vulnId },
      { kind: "vulnlab-report", id: f.reportId },
      { kind: "sentinel-case", id: f.sentinelId },
      { kind: "sentinel-evaluation", id: f.sentinelId },
    ] as DefensiveSelection[]) {
      const list = await readDefensiveLearning(
        { kind: selection.kind },
        f.database,
      );
      expect(list.sources.items.some((x) => x.id === selection.id)).toBe(true);
      for (const draft of [
        note,
        {
          kind: "review",
          title: "Manual concept review",
          dueDay: "2026-12-08",
        },
        {
          kind: "card",
          deckId: f.deckId,
          deckRevision: 1,
          prompt: "My question",
          answer: "My answer",
          explanation: "My explanation",
          tags: ["security"],
        },
      ] as DefensiveDraft[]) {
        const p = await preview(selection, draft, f.database),
          json = JSON.stringify(p);
        expect(json).not.toContain(privateMarker);
        expect(json).not.toContain("correctChoiceId");
        expect(json).not.toContain("groundTruth");
        expect(Object.keys(p.snapshot.source).sort()).toEqual([
          "assessment",
          "fingerprint",
          "id",
          "kind",
          "title",
          "version",
        ]);
        const action = {
          action: "save",
          id: crypto.randomUUID(),
          selection,
          draft,
          previewHash: p.previewHash,
          reviewed: true,
        };
        await updateDefensiveLearning(action, f.database, now);
        await updateDefensiveLearning(action, f.database, now);
        const connection = await readDefensiveConnection(
          { id: action.id },
          f.database,
        );
        expect(connection.connection.snapshot).toEqual(p.snapshot);
        expect(connection.currentSource).toMatchObject({
          available: true,
          changed: false,
        });
      }
    }
    expect(
      await f.database.select().from(schema.defensiveLearningConnections),
    ).toHaveLength(15);
    expect(await f.database.select().from(schema.notes)).toHaveLength(5);
    expect(
      await f.database.select().from(schema.scheduledReviews),
    ).toHaveLength(5);
    expect(await f.database.select().from(schema.vulnLabCases)).toEqual(
      beforeV,
    );
    expect(await f.database.select().from(schema.sentinelCases)).toEqual(
      beforeS,
    );
    expect(await f.database.select().from(schema.sessions)).toHaveLength(0);
    expect(await f.database.select().from(schema.reviewSchedules)).toHaveLength(
      0,
    );
    expect(network).not.toHaveBeenCalled();
  } finally {
    f.client.close();
  }
});
it("requires renewed review after notebook/evaluation changes and exposes changed or invalid sources without rewriting provenance", async () => {
  const f = await fixture();
  try {
    const selection: DefensiveSelection = {
        kind: "sentinel-evaluation",
        id: f.sentinelId,
      },
      p = await preview(selection, note, f.database),
      action = {
        action: "save",
        id: crypto.randomUUID(),
        selection,
        draft: note,
        previewHash: p.previewHash,
        reviewed: true,
      };
    await updateDefensiveLearning(action, f.database, now);
    const d = await readSentinelEvaluation(
      { caseId: f.sentinelId },
      f.database,
    );
    await saveSentinelEvaluation(
      {
        id: crypto.randomUUID(),
        caseId: f.sentinelId,
        sourceHash: d.sourceHash,
        revision: 1,
        document: {
          ...d.current.snapshot.document,
          unknowns: "Later reasoning",
        },
      },
      f.database,
      now,
    );
    await expect(
      updateDefensiveLearning(
        { ...action, id: crypto.randomUUID() },
        f.database,
        now,
      ),
    ).rejects.toThrow("changed");
    await updateDefensiveLearning(action, f.database, now);
    let c = await readDefensiveConnection({ id: action.id }, f.database);
    expect(c.currentSource.changed).toBe(true);
    expect(c.connection.snapshot).toEqual(p.snapshot);
    const nsel: DefensiveSelection = { kind: "vulnlab-notebook", id: f.vulnId },
      np = await preview(nsel, note, f.database),
      n = await readVulnLabNotebook({ caseId: f.vulnId }, f.database);
    await updateVulnLabNotebook(
      {
        action: "save",
        id: crypto.randomUUID(),
        ...f.context(n),
        document: { ...f.document, notes: "Later private notes" },
      },
      f.database,
      now,
    );
    expect((await preview(nsel, note, f.database)).previewHash).not.toBe(
      np.previewHash,
    );
    await f.database
      .update(schema.sentinelEvaluations)
      .set({ snapshotHash: "0".repeat(64) })
      .where(eq(schema.sentinelEvaluations.caseId, f.sentinelId));
    await expect(preview(selection, note, f.database)).rejects.toThrow(
      "invalid",
    );
    c = await readDefensiveConnection({ id: action.id }, f.database);
    expect(c.currentSource.available).toBe(false);
    expect(c.connection.snapshot).toEqual(p.snapshot);
  } finally {
    f.client.close();
  }
});
it("returns count-only read-only denominators, excludes unfinished scores and counts only latest written ratings", async () => {
  const f = await fixture();
  try {
    const d = await readSentinelEvaluation(
      { caseId: f.sentinelId },
      f.database,
    );
    await saveSentinelEvaluation(
      {
        id: crypto.randomUUID(),
        caseId: f.sentinelId,
        sourceHash: d.sourceHash,
        revision: 1,
        document: {
          ...d.current.snapshot.document,
          assessments: {
            separation: { rating: "confident", reason: "My reasoning" },
            authorization: { rating: "partial", reason: "Missing trace" },
            output: { rating: "needs-work", reason: "Need implementation" },
            exposure: { rating: "not-reviewed", reason: "" },
          },
        },
      },
      f.database,
      now,
    );
    const id = crypto.randomUUID();
    await updateVulnLab(
      {
        action: "start",
        id,
        scenarioId: "invoice-ownership",
        scenarioVersion: 1,
      },
      f.database,
      now,
    );
    const before = (await f.client.execute("SELECT total_changes() n")).rows,
      a = await readLearning(query, f.database, now),
      after = (await f.client.execute("SELECT total_changes() n")).rows;
    expect(after).toEqual(before);
    expect(a.staticStudies.vulnlab).toEqual({
      retained: 2,
      active: 1,
      completed: 1,
      ended: 0,
      correct: 4,
      questions: 4,
    });
    expect(a.staticStudies.sentinel).toEqual({
      retained: 1,
      active: 0,
      completed: 1,
      ended: 0,
      correct: 3,
      questions: 3,
    });
    expect(a.staticStudies.evaluations).toEqual({
      cases: 1,
      versions: 2,
      criteria: 4,
      unreviewed: 1,
      needsWork: 1,
      partial: 1,
      confident: 1,
    });
    expect(a.staticStudies.notebooks).toEqual({
      cases: 1,
      versions: 1,
      reports: 1,
    });
    expect(a.study).toEqual({ minutes: 0, sessions: 0 });
    expect(JSON.stringify(a.staticStudies)).not.toContain(privateMarker);
    expect(JSON.stringify(a.staticStudies)).not.toContain("snapshot");
    await updateVulnLab(
      { action: "abandon", id: crypto.randomUUID(), caseId: id, revision: 1 },
      f.database,
      now,
    );
    const b = await readLearning(query, f.database, now);
    expect(b.staticStudies.vulnlab).toMatchObject({
      retained: 2,
      ended: 1,
      correct: 4,
      questions: 4,
    });
  } finally {
    f.client.close();
  }
});
