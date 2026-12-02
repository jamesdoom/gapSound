import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { it, expect, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import {
  prepareQuestionDraft,
  saveQuestionDraft,
  listDraftSources,
} from "../src/services/question-drafts";
import { updateRecall, readRecall, exportRecall } from "../src/services/recall";
import { draftAction, type DraftSelection } from "../src/lib/question-drafts";
import { normalizeCve } from "../src/services/cve-normalization";
import { demonstrationCve } from "./fixtures/cve-record";
const now = new Date("2026-12-02T18:00:00Z");
const select = (
  kind: DraftSelection["kind"],
  id: string | null,
): DraftSelection => ({
  kind,
  id,
  topic: kind === "topic" ? "Input validation" : "",
  field: "primary",
  start: 0,
  length: 1000,
  template: "source-question",
  cloze: "",
});
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    deckId = crypto.randomUUID(),
    noteId = crypto.randomUUID();
  await updateRecall(
    {
      action: "create",
      id: deckId,
      deckId: null,
      deckRevision: null,
      document: {
        kind: "deck",
        title: "Synthetic source deck",
        description: "",
      },
    },
    database,
    now,
  );
  await database.insert(schema.notes).values({
    id: noteId,
    title: "Synthetic note",
    body: "Parameter binding keeps values separate from SQL syntax. PRIVATE_UNSELECTED_TAIL",
    tags: "",
    revision: 0,
    createdAt: now.toISOString(),
  });
  return { client, database, deckId, noteId };
}
function save(
  p: Awaited<ReturnType<typeof prepareQuestionDraft>>,
  deckId: string,
  id = crypto.randomUUID(),
) {
  return {
    action: "save",
    id,
    deckId,
    deckRevision: 1,
    selection: p.selection,
    previewToken: p.previewToken,
    document: p.proposed,
    reviewed: true,
  };
}
afterEach(() => vi.unstubAllGlobals());
it("previews only an explicitly selected note excerpt without persistence, network requests or unselected body copying", async () => {
  const { client, database, noteId } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const p = await prepareQuestionDraft(
      { ...select("note", noteId), length: 17 },
      database,
      now,
    );
    expect(p.source.text).toBe("Parameter binding");
    expect(p.proposed.answer).toBe(p.source.text);
    expect(JSON.stringify(p)).not.toContain("PRIVATE_UNSELECTED_TAIL");
    expect(p.source.version).toContain("revision 0");
    expect(
      await database.select().from(schema.recallDraftOrigins),
    ).toHaveLength(0);
    expect(await database.select().from(schema.recallRecords)).toHaveLength(1);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("creates exact literal cloze drafts and leaves topic/outline answers unknown until manually supplied and reviewed", async () => {
  const { client, database, noteId, deckId } = await fixture();
  try {
    const p = await prepareQuestionDraft(
      {
        ...select("note", noteId),
        template: "cloze",
        cloze: "Parameter binding",
        length: 56,
      },
      database,
      now,
    );
    expect(p.proposed.prompt).toContain("⟦missing⟧ keeps values");
    expect(p.proposed.answer).toBe("Parameter binding");
    await expect(
      prepareQuestionDraft(
        { ...p.selection, cloze: "not present" },
        database,
        now,
      ),
    ).rejects.toThrow("appearing once");
    await database
      .update(schema.notes)
      .set({ body: "same same" })
      .where(eq(schema.notes.id, noteId));
    await expect(
      prepareQuestionDraft(
        { ...select("note", noteId), template: "cloze", cloze: "same" },
        database,
        now,
      ),
    ).rejects.toThrow("appearing once");
    const topic = await prepareQuestionDraft(
      select("topic", null),
      database,
      now,
    );
    expect(topic.proposed.answer).toBe("");
    expect(topic.missing).toHaveLength(1);
    await expect(
      saveQuestionDraft(save(topic, deckId), database, now),
    ).rejects.toThrow();
    const ready = {
      ...save(topic, deckId),
      document: { ...topic.proposed, answer: "User-authored answer" },
    };
    await expect(
      saveQuestionDraft({ ...ready, reviewed: false }, database, now),
    ).rejects.toThrow();
    await saveQuestionDraft(ready, database, now);
    expect((await readRecall(ready.id, 1, database)).origin?.source.kind).toBe(
      "topic",
    );
  } finally {
    client.close();
  }
});
it("fences changes outside the selected excerpt, saves immutable reviewed receipts and retries exactly even after later source edits", async () => {
  const { client, database, noteId, deckId } = await fixture();
  try {
    const p = await prepareQuestionDraft(
      { ...select("note", noteId), length: 17 },
      database,
      now,
    );
    await database
      .update(schema.notes)
      .set({ body: "Parameter binding changed elsewhere", revision: 1 })
      .where(eq(schema.notes.id, noteId));
    await expect(
      saveQuestionDraft(save(p, deckId), database, now),
    ).rejects.toThrow("source or template changed");
    const current = await prepareQuestionDraft(p.selection, database, now);
    const input = {
      ...save(current, deckId),
      document: {
        ...current.proposed,
        answer: "Reviewed and corrected by the user",
      },
    };
    await saveQuestionDraft(input, database, now);
    await database
      .update(schema.notes)
      .set({ body: "Later source", revision: 2 })
      .where(eq(schema.notes.id, noteId));
    await saveQuestionDraft(input, database, now);
    await expect(
      saveQuestionDraft(
        { ...input, document: { ...input.document, answer: "Changed retry" } },
        database,
        now,
      ),
    ).rejects.toThrow("identifier already used");
    let card = await readRecall(input.id, 1, database);
    expect(card.origin?.source.text).toBe("Parameter binding");
    expect(card.origin?.reviewed).toMatchObject({
      answer: "Reviewed and corrected by the user",
    });
    expect(card.origin?.proposed.answer).toBe("Parameter binding");
    await updateRecall(
      {
        action: "edit",
        id: input.id,
        revision: 1,
        deckId,
        deckRevision: 1,
        document: { ...input.document, answer: "Later card edit" },
      },
      database,
      now,
    );
    card = await readRecall(input.id, 1, database);
    expect(card.origin?.reviewed).toMatchObject({
      answer: "Reviewed and corrected by the user",
    });
    expect(card.history).toHaveLength(2);
  } finally {
    client.close();
  }
});
it("quotes only validated local CVE/CISA data, retains applicable notices and handles missing/rejected/oversized records honestly", async () => {
  const { client, database, deckId } = await fixture();
  try {
    const id = "CVE-2099-99999",
      snapshot = normalizeCve(demonstrationCve(id), id);
    await database.insert(schema.cveRecords).values({
      id,
      snapshot: JSON.stringify(snapshot),
      lastSuccess: now.toISOString(),
    });
    const p = await prepareQuestionDraft(select("cve", id), database, now);
    expect(p.proposed.answer).toBe(snapshot.description);
    expect(p.source.notices?.items.map((n) => n.id)).toEqual(["cve"]);
    const input = save(p, deckId);
    await saveQuestionDraft(input, database, now);
    expect(
      (await readRecall(input.id, 1, database)).origin?.source.notices,
    ).toEqual(p.source.notices);
    await database
      .update(schema.cveRecords)
      .set({ snapshot: JSON.stringify({ ...snapshot, description: null }) })
      .where(eq(schema.cveRecords.id, id));
    expect(
      (await prepareQuestionDraft(select("cve", id), database, now)).missing,
    ).toHaveLength(1);
    await database
      .update(schema.cveRecords)
      .set({ snapshot: JSON.stringify({ ...snapshot, state: "REJECTED" }) })
      .where(eq(schema.cveRecords.id, id));
    await expect(
      prepareQuestionDraft(select("cve", id), database, now),
    ).rejects.toThrow("rejected");
    await expect(
      database
        .update(schema.cveRecords)
        .set({ snapshot: "x".repeat(200001) })
        .where(eq(schema.cveRecords.id, id)),
    ).rejects.toThrow();
    await database
      .update(schema.cveRecords)
      .set({ snapshot: null })
      .where(eq(schema.cveRecords.id, id));
    await expect(
      prepareQuestionDraft(select("cve", id), database, now),
    ).rejects.toThrow("bounded stored");
    await database.insert(schema.vulnerabilities).values({
      id,
      vendor: "Demo",
      product: "Demo",
      name: "Synthetic KEV",
      description: "Stored description",
      action: "Stored required action",
      addedAt: "2026-12-01",
      dueDate: "2026-12-10",
      ingestedAt: now.toISOString(),
    });
    const cisa = await prepareQuestionDraft(
      { ...select("cisa", id), field: "action" },
      database,
      now,
    );
    expect(cisa.proposed.answer).toBe("Stored required action");
    expect(cisa.source.notices?.items.map((n) => n.id)).toEqual(["cisa"]);
    expect(
      draftAction.safeParse({
        action: "preview",
        selection: { ...select("note", id), kind: "article" },
      }).success,
    ).toBe(false);
    expect(
      draftAction.safeParse({ ...input, source: { forged: true } }).success,
    ).toBe(false);
  } finally {
    client.close();
  }
});
it("uses only completed training records as self-reports and never changes training time or manual reviews", async () => {
  const { client, database, deckId } = await fixture();
  try {
    const taskId = crypto.randomUUID(),
      sessionId = crypto.randomUUID(),
      reviewId = crypto.randomUUID();
    await database.insert(schema.tasks).values({
      id: taskId,
      title: "Review SQL boundaries",
      day: "2026-12-02",
      done: false,
    });
    await database
      .insert(schema.sessions)
      .values({ id: sessionId, startedAt: "2026-12-02T16:00:00Z" });
    await database.insert(schema.scheduledReviews).values({
      id: reviewId,
      title: "Check an explanation",
      dueDay: "2026-12-02",
      createdAt: now.toISOString(),
    });
    for (const [kind, id] of [
      ["objective", taskId],
      ["session", sessionId],
      ["review", reviewId],
    ] as const) {
      expect((await listDraftSources({ kind }, database)).items).toHaveLength(
        0,
      );
      await expect(
        prepareQuestionDraft(select(kind, id), database, now),
      ).rejects.toThrow();
    }
    await database.update(schema.tasks).set({ done: true });
    await database
      .update(schema.sessions)
      .set({ endedAt: "2026-12-02T16:10:00Z" });
    await database
      .update(schema.scheduledReviews)
      .set({ completedAt: now.toISOString() });
    const before = await database.select().from(schema.sessions);
    for (const [kind, id] of [
      ["objective", taskId],
      ["session", sessionId],
      ["review", reviewId],
    ] as const) {
      const p = await prepareQuestionDraft(select(kind, id), database, now);
      expect(p.proposed.answer).toContain(
        kind === "session" ? "600 seconds" : "Self-reported",
      );
      await saveQuestionDraft(save(p, deckId), database, now);
    }
    expect(await database.select().from(schema.sessions)).toEqual(before);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      1,
    );
    expect(await database.select().from(schema.reviewEvents)).toHaveLength(0);
  } finally {
    client.close();
  }
});
it("rolls back card/history if receipt insertion fails, rejects existing-card attachment and fences parent revisions", async () => {
  const { client, database, deckId, noteId } = await fixture();
  try {
    const p = await prepareQuestionDraft(select("note", noteId), database, now),
      input = save(p, deckId);
    await client.execute(
      "CREATE TRIGGER fail_origin BEFORE INSERT ON recall_draft_origins BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(saveQuestionDraft(input, database, now)).rejects.toThrow();
    expect(await database.select().from(schema.recallRecords)).toHaveLength(1);
    expect(await database.select().from(schema.recallVersions)).toHaveLength(1);
    await client.execute("DROP TRIGGER fail_origin");
    await updateRecall(
      {
        action: "create",
        id: input.id,
        deckId,
        deckRevision: 1,
        document: p.proposed,
      },
      database,
      now,
    );
    await expect(saveQuestionDraft(input, database, now)).rejects.toThrow(
      "without this source receipt",
    );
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
    await expect(
      saveQuestionDraft(save(p, deckId), database, now),
    ).rejects.toThrow("Deck changed");
    expect(
      await database.select().from(schema.recallDraftOrigins),
    ).toHaveLength(0);
  } finally {
    client.close();
  }
});
it("paginates source metadata beyond 100, uses literal search, clips Unicode safely and refuses oversized note bodies", async () => {
  const { client, database, noteId } = await fixture();
  try {
    for (let i = 0; i < 102; i++)
      await database.insert(schema.notes).values({
        id: crypto.randomUUID(),
        title: "Metadata " + i,
        body: "BODY_NEVER_IN_OPTIONS",
        tags: "",
        createdAt: now.toISOString(),
      });
    const choices = await listDraftSources({ kind: "note", page: 6 }, database);
    expect(choices.items).toHaveLength(3);
    expect(JSON.stringify(choices)).not.toContain("BODY_NEVER");
    expect(
      (await listDraftSources({ kind: "note", query: "%" }, database)).total,
    ).toBe(0);
    await database
      .update(schema.notes)
      .set({ body: "😀".repeat(2000) })
      .where(eq(schema.notes.id, noteId));
    const p = await prepareQuestionDraft(
      { ...select("note", noteId), length: 2000 },
      database,
      now,
    );
    expect(p.source.end).toBe(1500);
    expect(p.source.clipped).toBe(true);
    expect(p.source.text.endsWith("😀")).toBe(true);
    expect(Buffer.byteLength(p.source.text)).toBe(6000);
    await database
      .update(schema.notes)
      .set({ body: "x".repeat(100001) })
      .where(eq(schema.notes.id, noteId));
    await expect(
      prepareQuestionDraft(select("note", noteId), database, now),
    ).rejects.toMatchObject({ status: 503 });
  } finally {
    client.close();
  }
});
it("exports immutable origins at a fixed watermark and shrinks pages to the existing byte limit", async () => {
  const { client, database, noteId, deckId } = await fixture();
  try {
    await database
      .update(schema.notes)
      .set({ body: "😀".repeat(2000) })
      .where(eq(schema.notes.id, noteId));
    const p = await prepareQuestionDraft(
      { ...select("note", noteId), length: 2000 },
      database,
      now,
    );
    for (let i = 0; i < 12; i++) {
      const input = save(p, deckId);
      input.document = {
        ...p.proposed,
        prompt: String(i) + "😀".repeat(1990),
        answer: "😀".repeat(1990),
        explanation: "😀".repeat(1990),
        tags: [],
        provenance: [],
      };
      await saveQuestionDraft(input, database, now);
    }
    let output = await exportRecall(deckId, undefined, database);
    expect(output.format).toBe("gapsound-cyberrecall-v2");
    expect(output.cards.length).toBeLessThan(12);
    const all = [...output.cards],
      origins = [...output.draftOrigins],
      watermark = output.watermark;
    await database
      .update(schema.notes)
      .set({ body: "AFTER_EXPORT" })
      .where(eq(schema.notes.id, noteId));
    while (output.nextCursor) {
      expect(Buffer.byteLength(JSON.stringify(output))).toBeLessThanOrEqual(
        524288,
      );
      output = await exportRecall(deckId, output.nextCursor, database);
      expect(output.watermark).toBe(watermark);
      all.push(...output.cards);
      origins.push(...output.draftOrigins);
    }
    expect(all).toHaveLength(12);
    expect(new Set(all.map((c) => c.id)).size).toBe(12);
    expect(origins).toHaveLength(12);
    expect(JSON.stringify(origins)).not.toContain("AFTER_EXPORT");
  } finally {
    client.close();
  }
});
