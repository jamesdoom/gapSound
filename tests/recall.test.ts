import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { expect, it, vi, afterEach } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import {
  updateRecall,
  listRecall,
  readRecall,
  exportRecall,
} from "../src/services/recall";
import { recallAction } from "../src/lib/recall";
const now = new Date("2026-12-02T16:00:00Z");
const deck = (id = crypto.randomUUID()) => ({
  action: "create",
  id,
  deckId: null,
  deckRevision: null,
  document: {
    kind: "deck",
    title: "Synthetic deck",
    description: "Original description",
  },
});
const card = (deckId: string, id = crypto.randomUUID()) => ({
  action: "create",
  id,
  deckId,
  deckRevision: 1,
  document: {
    kind: "card",
    prompt: "What validates an input?",
    answer: "A boundary schema",
    explanation: "Check types and resource bounds",
    tags: ["validation"],
    provenance: ["https://example.com/reference"],
  },
});
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema });
  const input = deck();
  await updateRecall(input, database, now);
  return { client, database, id: input.id, input };
}
afterEach(() => vi.unstubAllGlobals());
it("retains deck/card versions, exact create receipts and source references without fetching or writing training state", async () => {
  const { client, database, id, input } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const c = card(id);
    await updateRecall(c, database, now);
    await updateRecall(c, database, now);
    await updateRecall(input, database, now);
    await updateRecall(
      {
        ...c,
        action: "edit",
        revision: 1,
        document: { ...c.document, answer: "Changed answer" },
      },
      database,
      now,
    );
    const saved = await readRecall(c.id, 1, database);
    expect(saved.history.map((v) => v.record.document)).toEqual([
      { ...c.document, answer: "Changed answer" },
      c.document,
    ]);
    expect(
      (await listRecall({ kind: "card", deckId: id }, database)).total,
    ).toBe(1);
    await expect(
      updateRecall(
        { ...c, document: { ...c.document, answer: "Bad retry" } },
        database,
        now,
      ),
    ).rejects.toThrow("Identifier already used");
    await expect(
      updateRecall({ ...c, action: "edit", revision: 1 }, database, now),
    ).rejects.toThrow("Record changed");
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("archives without cascading or losing history and fences parent-deck revisions and record identity", async () => {
  const { client, database, id } = await fixture();
  try {
    const c = card(id);
    await updateRecall(c, database, now);
    await updateRecall(
      { action: "archive", id, deckId: null, deckRevision: null, revision: 1 },
      database,
      now,
    );
    expect((await readRecall(c.id, 1, database)).record.archivedAt).toBeNull();
    await expect(
      updateRecall({ ...c, action: "edit", revision: 1 }, database, now),
    ).rejects.toThrow("Deck changed");
    await updateRecall(
      { action: "restore", id, deckId: null, deckRevision: null, revision: 2 },
      database,
      now,
    );
    await expect(
      updateRecall({ ...c, action: "edit", revision: 1 }, database, now),
    ).rejects.toThrow("Deck changed");
    await updateRecall(
      { action: "archive", id: c.id, deckId: id, deckRevision: 3, revision: 1 },
      database,
      now,
    );
    await expect(
      updateRecall(
        { ...c, action: "edit", deckRevision: 3, revision: 2 },
        database,
        now,
      ),
    ).rejects.toThrow("Restore");
    await updateRecall(
      { action: "restore", id: c.id, deckId: id, deckRevision: 3, revision: 2 },
      database,
      now,
    );
    expect((await readRecall(c.id, 1, database)).history).toHaveLength(3);
    await expect(
      updateRecall(
        { ...c, action: "edit", revision: 3, deckId: null, deckRevision: null },
        database,
        now,
      ),
    ).rejects.toThrow("cannot be changed");
    expect(
      (await listRecall({ kind: "card", deckId: id, state: "all" }, database))
        .total,
    ).toBe(1);
  } finally {
    client.close();
  }
});
it("rolls back a history failure and refuses malformed stored documents without overwriting content", async () => {
  const { client, database, id } = await fixture();
  try {
    await client.execute(
      "CREATE TRIGGER recall_fail BEFORE INSERT ON recall_versions BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateRecall(
        {
          action: "edit",
          id,
          deckId: null,
          deckRevision: null,
          revision: 1,
          document: { kind: "deck", title: "Must roll back", description: "" },
        },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect((await readRecall(id, 1, database)).record.revision).toBe(1);
    await client.execute("DROP TRIGGER recall_fail");
    await database
      .update(schema.recallRecords)
      .set({ document: '{"unexpected":true}' })
      .where(eq(schema.recallRecords.id, id));
    await expect(readRecall(id, 1, database)).rejects.toMatchObject({
      status: 503,
    });
    expect(await database.select().from(schema.recallVersions)).toHaveLength(1);
  } finally {
    client.close();
  }
});
it("validates strict input, normalized unique tags, safe references, UTF-8 bytes and real parent decks", async () => {
  const { client, database, id } = await fixture();
  try {
    const c = card(id);
    expect(
      recallAction.safeParse({ ...c, createdAt: now.toISOString() }).success,
    ).toBe(false);
    for (const url of [
      "javascript:alert(1)",
      "http://example.com",
      "https://user:password@example.com",
      "https://127.0.0.1/test",
    ]) {
      await expect(
        updateRecall(
          { ...c, document: { ...c.document, provenance: [url] } },
          database,
          now,
        ),
      ).rejects.toThrow();
    }
    await expect(
      updateRecall(
        { ...c, document: { ...c.document, tags: ["Input", "input"] } },
        database,
        now,
      ),
    ).rejects.toThrow("distinct");
    await expect(
      updateRecall(
        {
          ...c,
          document: {
            ...c.document,
            prompt: "😀".repeat(2000),
            answer: "😀".repeat(2000),
            explanation: "😀".repeat(2000),
            tags: [],
            provenance: ["https://example.com/" + "x".repeat(950)],
          },
        },
        database,
        now,
      ),
    ).rejects.toThrow("UTF-8");
    await expect(
      updateRecall(card(crypto.randomUUID()), database, now),
    ).rejects.toMatchObject({ status: 404 });
    await updateRecall(c, database, now);
    await expect(updateRecall(card(c.id), database, now)).rejects.toThrow(
      "Deck changed",
    );
    await expect(listRecall({ kind: "card" }, database)).rejects.toThrow(
      "Choose a deck",
    );
  } finally {
    client.close();
  }
});
it("paginates beyond 100, filters literal content/exact tags, and exports a frozen watermark across edits, archives and new cards", async () => {
  const { client, database, id } = await fixture();
  try {
    const originals = [];
    for (let i = 0; i < 103; i++) {
      const c = card(id);
      c.document.prompt = `Synthetic card ${i} %`;
      c.document.tags = [i % 2 ? "validation" : "validation-extra"];
      await updateRecall(c, database, now);
      originals.push(c);
    }
    expect(
      (await listRecall({ kind: "card", deckId: id, page: 6 }, database)).items,
    ).toHaveLength(3);
    expect(
      (
        await listRecall(
          { kind: "card", deckId: id, tag: "validation" },
          database,
        )
      ).total,
    ).toBe(51);
    expect(
      (await listRecall({ kind: "card", deckId: id, query: "%" }, database))
        .total,
    ).toBe(103);
    let result = await exportRecall(id, undefined, database);
    const watermark = result.watermark;
    const all = [...result.cards];
    const changed = originals[0];
    await updateRecall(
      {
        ...changed,
        action: "edit",
        revision: 1,
        document: { ...changed.document, answer: "AFTER_WATERMARK" },
      },
      database,
      now,
    );
    await updateRecall(
      {
        action: "archive",
        id: originals[1].id,
        deckId: id,
        deckRevision: 1,
        revision: 1,
      },
      database,
      now,
    );
    await updateRecall(card(id), database, now);
    await updateRecall(
      {
        action: "edit",
        id,
        deckId: null,
        deckRevision: null,
        revision: 1,
        document: { kind: "deck", title: "AFTER_WATERMARK", description: "" },
      },
      database,
      now,
    );
    while (result.nextCursor) {
      result = await exportRecall(id, result.nextCursor, database);
      expect(result.watermark).toBe(watermark);
      all.push(...result.cards);
    }
    expect(all).toHaveLength(103);
    expect(new Set(all.map((c) => c.id)).size).toBe(103);
    expect(JSON.stringify(all)).not.toContain("AFTER_WATERMARK");
    expect(all.every((c) => c.archivedAt === null)).toBe(true);
    expect(result.deck.document).toMatchObject({ title: "Synthetic deck" });
    await expect(
      exportRecall(id, "bad cursor", database),
    ).rejects.toMatchObject({ status: 400 });
    const cursor = Buffer.from(
      JSON.stringify({
        deckId: crypto.randomUUID(),
        cutoff: watermark,
        after: "",
      }),
    ).toString("base64url");
    await expect(exportRecall(id, cursor, database)).rejects.toMatchObject({
      status: 400,
    });
    for (let i = 1; i < 24; i++)
      await updateRecall(
        { ...changed, action: "edit", revision: i + 1, deckRevision: 2 },
        database,
        now,
      );
    expect((await readRecall(changed.id, 2, database)).history).toHaveLength(5);
  } finally {
    client.close();
  }
});
it("refuses revision and global history capacity without erasing saved records", async () => {
  const { client, database, id } = await fixture();
  try {
    await database
      .update(schema.recallRecords)
      .set({ revision: 500 })
      .where(eq(schema.recallRecords.id, id));
    await expect(
      updateRecall(
        {
          action: "archive",
          id,
          deckId: null,
          deckRevision: null,
          revision: 500,
        },
        database,
        now,
      ),
    ).rejects.toMatchObject({ status: 429 });
    // Valid FK identities and bounded revision numbers; synthesize capacity without disabling constraints.
    for (let i = 0; i < 39; i++) await updateRecall(deck(), database, now);
    await client.execute(
      "WITH RECURSIVE n(x) AS (VALUES(2) UNION ALL SELECT x+1 FROM n WHERE x<500) INSERT INTO recall_versions(record_id,deck_id,kind,revision,snapshot) SELECT v.record_id,NULL,'deck',n.x,json_set(v.snapshot,'$.revision',n.x) FROM recall_versions v CROSS JOIN n WHERE v.revision=1",
    );
    await expect(updateRecall(deck(), database, now)).rejects.toMatchObject({
      status: 429,
    });
    expect((await listRecall({ state: "all" }, database)).total).toBe(40);
  } finally {
    client.close();
  }
});
