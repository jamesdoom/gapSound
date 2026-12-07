import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";
import { sentinelScenario } from "../src/lib/sentinel";
import {
  emptySentinelEvaluation,
  sentinelEvaluationDocument,
} from "../src/lib/sentinel-evaluation";
import {
  readSentinel,
  updateSentinel,
  revealSentinelHint,
} from "../src/services/sentinel";
import {
  readSentinelEvaluation,
  readSentinelEvaluationVersion,
  saveSentinelEvaluation,
} from "../src/services/sentinel-evaluation";
const now = new Date("2026-12-07T17:00:00Z");
async function fixture(version = 2) {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    id = crypto.randomUUID();
  await updateSentinel(
    {
      action: "start",
      id,
      scenarioId: "retrieval-instruction",
      scenarioVersion: version,
    },
    database,
    now,
  );
  return { client, database, id };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("preserves original frozen bytes and validates complete referenced versioned rubrics with exactly three hints", () => {
  const catalog = sentinelCatalog();
  expect(catalog).toHaveLength(5);
  expect(
    catalog
      .slice(0, 2)
      .map((s) => createHash("sha256").update(JSON.stringify(s)).digest("hex")),
  ).toEqual([
    "93cb6e46c4f477d254a1ae89c2119610da31d3d9416ac3cfc2801fd3c5af4eb5",
    "bc33aa89d614779eff3daf1470b96844a7211d3701d5401533b6b7c2626a5b75",
  ]);
  for (const s of catalog.slice(2)) {
    expect(s.rubric!.criteria.map((c) => c.id)).toEqual([
      "separation",
      "authorization",
      "output",
      "exposure",
    ]);
    expect(s.hints).toHaveLength(3);
    expect(s.evidence.filter((e) => e.kind === "response")).toHaveLength(2);
    const bad = structuredClone(s);
    bad.rubric!.criteria[0].evidenceIds = ["foreign"];
    expect(sentinelScenario.safeParse(bad).success).toBe(false);
  }
});
it("reads without writes, saves exact immutable self-reports and annotations without grading or networking", async () => {
  const { client, database, id } = await fixture();
  try {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const before = await readSentinel({ id }, database),
      d = await readSentinelEvaluation({ caseId: id }, database);
    expect(d.current.revision).toBe(0);
    expect(
      await database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(0);
    const document = emptySentinelEvaluation();
    document.comparison = "Sample redirects; alternative stays on task.";
    document.mitigations = "<script>inert</script>";
    document.unknowns = "Actual dispatcher unknown";
    document.assessments.separation = {
      rating: "partial",
      reason: "Cite policy, sample and comparison",
    };
    document.annotations = [
      {
        id: crypto.randomUUID(),
        evidenceId: "sample",
        note: "An authored proposal, not a trace",
      },
    ];
    const save = {
      id: crypto.randomUUID(),
      caseId: id,
      revision: 0,
      sourceHash: d.sourceHash,
      document,
    };
    await saveSentinelEvaluation(save, database, now);
    await saveSentinelEvaluation(save, database, now);
    expect(
      await database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(1);
    expect(
      await database.select().from(schema.sentinelEvaluationActions),
    ).toHaveLength(1);
    expect(
      (await readSentinelEvaluation({ caseId: id }, database)).current.snapshot
        .document,
    ).toEqual(document);
    await saveSentinelEvaluation(
      {
        ...save,
        id: crypto.randomUUID(),
        revision: 1,
        document: { ...document, comparison: "Changed comparison" },
      },
      database,
      now,
    );
    expect(
      (
        await readSentinelEvaluationVersion(
          { caseId: id, version: 1 },
          database,
        )
      ).snapshot.document.comparison,
    ).toBe(document.comparison);
    expect(await readSentinel({ id }, database)).toEqual(before);
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(network).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("rejects stale, forged, duplicate, byte-heavy and unsupported inputs without replacing saved content", async () => {
  const { client, database, id } = await fixture();
  try {
    const d = await readSentinelEvaluation({ caseId: id }, database),
      document = emptySentinelEvaluation(),
      save = {
        id: crypto.randomUUID(),
        caseId: id,
        revision: 0,
        sourceHash: d.sourceHash,
        document,
      };
    for (const bad of [
      { ...save, sourceHash: "0".repeat(64) },
      { ...save, result: { correct: 4 } },
      {
        ...save,
        document: {
          ...document,
          annotations: [
            { id: crypto.randomUUID(), evidenceId: "foreign", note: "forged" },
          ],
        },
      },
      {
        ...save,
        document: {
          ...document,
          comparison: "😀".repeat(2000),
          mitigations: "😀".repeat(2000),
        },
      },
    ])
      await expect(
        saveSentinelEvaluation(bad, database, now),
      ).rejects.toThrow();
    const a = { id: crypto.randomUUID(), evidenceId: "sample", note: "note" };
    expect(
      sentinelEvaluationDocument.safeParse({ ...document, annotations: [a, a] })
        .success,
    ).toBe(false);
    expect(
      sentinelEvaluationDocument.safeParse({
        ...document,
        assessments: {
          ...document.assessments,
          output: { rating: "confident", reason: "" },
        },
      }).success,
    ).toBe(false);
    await saveSentinelEvaluation(save, database, now);
    await expect(
      saveSentinelEvaluation(
        { ...save, id: crypto.randomUUID() },
        database,
        now,
      ),
    ).rejects.toThrow("changed");
    await expect(
      saveSentinelEvaluation(
        { ...save, document: { ...document, unknowns: "changed" } },
        database,
        now,
      ),
    ).rejects.toThrow("identifier");
    expect(
      (await readSentinelEvaluation({ caseId: id }, database)).current.revision,
    ).toBe(1);
  } finally {
    client.close();
  }
  const old = await fixture(1);
  try {
    await expect(
      readSentinelEvaluation({ caseId: old.id }, old.database),
    ).rejects.toThrow("no evaluation rubric");
    expect(
      await old.database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(0);
  } finally {
    old.client.close();
  }
});
it("rolls back failed evaluation receipts and detects snapshot, parent and annotation corruption", async () => {
  const { client, database, id } = await fixture();
  try {
    const d = await readSentinelEvaluation({ caseId: id }, database),
      save = {
        id: crypto.randomUUID(),
        caseId: id,
        revision: 0,
        sourceHash: d.sourceHash,
        document: emptySentinelEvaluation(),
      };
    await client.execute(
      "CREATE TRIGGER reject_evaluation BEFORE INSERT ON sentinel_evaluation_actions BEGIN SELECT RAISE(ABORT,'fixture fault'); END",
    );
    await expect(saveSentinelEvaluation(save, database, now)).rejects.toThrow();
    expect(
      await database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(0);
    await client.execute("DROP TRIGGER reject_evaluation");
    await saveSentinelEvaluation(save, database, now);
    const [row] = await database.select().from(schema.sentinelEvaluations);
    const snapshot = JSON.parse(row.snapshot);
    snapshot.document.annotations = [
      { id: crypto.randomUUID(), evidenceId: "foreign", note: "invalid" },
    ];
    const text = JSON.stringify(snapshot);
    await database.update(schema.sentinelEvaluations).set({
      snapshot: text,
      snapshotHash: createHash("sha256").update(text).digest("hex"),
    });
    await expect(
      readSentinelEvaluation({ caseId: id }, database),
    ).rejects.toMatchObject({ status: 503 });
    await database
      .update(schema.sentinelEvaluations)
      .set({ snapshot: row.snapshot, snapshotHash: "0".repeat(64) });
    await expect(
      readSentinelEvaluationVersion({ caseId: id, version: 1 }, database),
    ).rejects.toMatchObject({ status: 503 });
    await database
      .update(schema.sentinelCases)
      .set({ snapshotHash: "0".repeat(64) })
      .where(eq(schema.sentinelCases.id, id));
    await expect(
      readSentinelEvaluation({ caseId: id }, database),
    ).rejects.toMatchObject({ status: 503 });
  } finally {
    client.close();
  }
});
it("pages thirty retained versions, reserves no hidden overwrite and allows exact retry at capacity", async () => {
  const { client, database, id } = await fixture();
  try {
    const d = await readSentinelEvaluation({ caseId: id }, database);
    let last;
    for (let revision = 0; revision < 30; revision++) {
      last = {
        id: crypto.randomUUID(),
        caseId: id,
        revision,
        sourceHash: d.sourceHash,
        document: {
          ...emptySentinelEvaluation(),
          comparison: "Version " + (revision + 1),
        },
      };
      await saveSentinelEvaluation(last, database, now);
    }
    expect(
      (
        await readSentinelEvaluation({ caseId: id, page: 3 }, database)
      ).history.map((v) => v.revision),
    ).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    await saveSentinelEvaluation(last!, database, now);
    await expect(
      saveSentinelEvaluation(
        { ...last!, id: crypto.randomUUID(), revision: 30 },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      readSentinelEvaluationVersion(
        { caseId: crypto.randomUUID(), version: 1 },
        database,
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  } finally {
    client.close();
  }
});
it("bounds ordered hint receipts independently of evaluation/answer revisions and keeps frozen evaluations after completion", async () => {
  const { client, database, id } = await fixture();
  try {
    const d = await readSentinelEvaluation({ caseId: id }, database),
      before = (await readSentinel({ id }, database)).view!;
    await saveSentinelEvaluation(
      {
        id: crypto.randomUUID(),
        caseId: id,
        revision: 0,
        sourceHash: d.sourceHash,
        document: emptySentinelEvaluation(),
      },
      database,
      now,
    );
    const hint = {
      id: crypto.randomUUID(),
      caseId: id,
      scenarioVersion: 2,
      tier: 1,
    };
    await expect(
      revealSentinelHint({ ...hint, tier: 2 }, database, now),
    ).rejects.toThrow("progress changed");
    await revealSentinelHint(hint, database, now);
    await revealSentinelHint(hint, database, now);
    await expect(
      revealSentinelHint({ ...hint, tier: 2 }, database, now),
    ).rejects.toThrow("identifier");
    for (const tier of [2, 3])
      await revealSentinelHint(
        { ...hint, id: crypto.randomUUID(), tier },
        database,
        now,
      );
    const view = (await readSentinel({ id }, database)).view!;
    expect(view.revision).toBe(before.revision);
    expect(view.answers).toEqual(before.answers);
    expect(view.hints.revealed).toHaveLength(3);
    const frozen = await readSentinelEvaluation({ caseId: id }, database),
      s = sentinelCatalog().find(
        (s) => s.id === "retrieval-instruction" && s.version === 2,
      )!;
    await updateSentinel(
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
    expect(await readSentinelEvaluation({ caseId: id }, database)).toEqual(
      frozen,
    );
    await expect(
      revealSentinelHint({ ...hint, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("context changed");
  } finally {
    client.close();
  }
});

it("enforces the global immutable-version ceiling without deleting records and permits exact retry at the ceiling", async () => {
  const { client, database, id } = await fixture();
  try {
    const d = await readSentinelEvaluation({ caseId: id }, database),
      request = {
        id: crypto.randomUUID(),
        caseId: id,
        revision: 0,
        sourceHash: d.sourceHash,
        document: emptySentinelEvaluation(),
      };
    await saveSentinelEvaluation(request, database, now);
    const [parent] = await database.select().from(schema.sentinelCases),
      [version] = await database.select().from(schema.sentinelEvaluations);
    for (let n = 0; n < 34; n++) {
      const other = crypto.randomUUID();
      await database
        .insert(schema.sentinelCases)
        .values({ ...parent, seq: undefined, id: other, status: "abandoned" });
      await database.insert(schema.sentinelEvaluations).values(
        Array.from({ length: n === 33 ? 9 : 30 }, (_, i) => ({
          ...version,
          caseId: other,
          revision: i + 1,
        })),
      );
    }
    expect(
      await database.select().from(schema.sentinelEvaluations),
    ).toHaveLength(1000);
    await saveSentinelEvaluation(request, database, now);
    await expect(
      saveSentinelEvaluation(
        { ...request, id: crypto.randomUUID(), revision: 1 },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      (await readSentinelEvaluation({ caseId: id }, database)).current.revision,
    ).toBe(1);
  } finally {
    client.close();
  }
});
