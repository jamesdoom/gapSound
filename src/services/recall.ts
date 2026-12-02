import {
  and,
  desc,
  eq,
  gt,
  isNull,
  isNotNull,
  lte,
  sql,
  inArray,
} from "drizzle-orm";
import { db } from "../db";
import {
  recallRecords as records,
  recallVersions as versions,
  recallDraftOrigins as origins,
} from "../db/schema";
import {
  recallAction,
  recallQuery,
  recallRecord,
  exportCursor,
  type RecallRecord,
} from "../lib/recall";
import { z } from "zod";
import { draftReceipt } from "../lib/question-drafts";
export class RecallError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
type Reader = Pick<typeof db, "select">;
function stored<T>(text: string, parse: (v: unknown) => T): T {
  try {
    return parse(JSON.parse(text));
  } catch {
    throw new RecallError(
      "Stored CyberRecall content is invalid. Existing records are preserved.",
      503,
    );
  }
}
function project(row: typeof records.$inferSelect): RecallRecord {
  try {
    return recallRecord.parse({
      ...Object.fromEntries(
        Object.entries(row).filter(
          ([k]) => k !== "searchText" && k !== "tagText",
        ),
      ),
      document: stored(row.document, recallRecord.shape.document.parse),
    });
  } catch {
    throw new RecallError(
      "Stored CyberRecall content is invalid. Existing records are preserved.",
      503,
    );
  }
}
async function find(database: Reader, id: string) {
  const [row] = await database.select().from(records).where(eq(records.id, id));
  if (!row) throw new RecallError("CyberRecall record no longer exists.", 404);
  return project(row);
}
export async function listRecall(input: unknown, database: typeof db = db) {
  const q = recallQuery.parse(input);
  if (q.kind === "card" && !q.deckId)
    throw new RecallError("Choose a deck first.", 400);
  return database.transaction(async (tx) => {
    const deck = q.deckId ? await find(tx, q.deckId) : null;
    if (deck && deck.kind !== "deck")
      throw new RecallError("Choose a real deck.", 400);
    const where = and(
      eq(records.kind, q.kind),
      q.kind === "card" ? eq(records.deckId, q.deckId!) : undefined,
      q.state === "all"
        ? undefined
        : q.state === "active"
          ? isNull(records.archivedAt)
          : isNotNull(records.archivedAt),
      q.query
        ? sql`instr(lower(${records.searchText}),lower(${q.query}))>0`
        : undefined,
      q.tag ? sql`instr(${records.tagText},${"|" + q.tag + "|"})>0` : undefined,
    );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(records)
      .where(where);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select()
      .from(records)
      .where(where)
      .orderBy(records.id)
      .limit(20)
      .offset((page - 1) * 20);
    return {
      deck,
      items: rows.map(project),
      total: count.total,
      page,
      totalPages,
    };
  });
}
export async function readRecall(
  id: string,
  page = 1,
  database: typeof db = db,
) {
  z.uuid().parse(id);
  z.number().int().min(1).max(25).parse(page);
  return database.transaction(async (tx) => {
    const record = await find(tx, id),
      totalPages = Math.ceil(record.revision / 20),
      currentPage = Math.min(page, totalPages);
    const history = await tx
      .select()
      .from(versions)
      .where(eq(versions.recordId, id))
      .orderBy(desc(versions.revision))
      .limit(20)
      .offset((currentPage - 1) * 20);
    return {
      record,
      origin: await tx
        .select()
        .from(origins)
        .where(eq(origins.cardId, id))
        .then((rows) =>
          rows[0] ? stored(rows[0].receipt, draftReceipt.parse) : null,
        ),
      history: history.map((v) => ({
        seq: v.seq,
        record: stored(v.snapshot, recallRecord.parse),
      })),
      page: currentPage,
      totalPages,
    };
  });
}
export async function updateRecall(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  return database.transaction((tx) => writeRecall(input, tx, now));
}
export type RecallWriter = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function writeRecall(
  input: unknown,
  tx: RecallWriter,
  now = new Date(),
) {
  const value = recallAction.parse(input);
  const [raw] = await tx.select().from(records).where(eq(records.id, value.id));
  const current = raw ? project(raw) : null;
  if (value.action === "create" && current) {
    const [initial] = await tx
      .select()
      .from(versions)
      .where(and(eq(versions.recordId, value.id), eq(versions.revision, 1)));
    const original = initial
      ? stored(initial.snapshot, recallRecord.parse)
      : null;
    if (
      original &&
      original.deckId === value.deckId &&
      JSON.stringify(original.document) === JSON.stringify(value.document)
    )
      return { id: value.id };
    throw new RecallError(
      "Identifier already used. Inspect saved records before creating another draft.",
    );
  }
  if (
    value.action !== "create" &&
    (!current || current.revision !== value.revision)
  )
    throw new RecallError(
      "Record changed in another view. Your draft is preserved; explicitly load the latest record.",
    );
  const document =
    value.action === "create" || value.action === "edit"
      ? value.document
      : current!.document;
  if (
    current &&
    (current.kind !== document.kind || current.deckId !== value.deckId)
  )
    throw new RecallError("Record type and deck cannot be changed.", 400);
  if (document.kind === "deck") {
    if (value.deckId !== null || value.deckRevision !== null)
      throw new RecallError("Decks cannot have a parent.", 400);
  } else {
    if (!value.deckId || value.deckRevision === null)
      throw new RecallError(
        "Choose an active deck and its current revision.",
        400,
      );
    const deck = await find(tx, value.deckId);
    if (
      deck.kind !== "deck" ||
      deck.archivedAt ||
      deck.revision !== value.deckRevision
    )
      throw new RecallError(
        "Deck changed or is archived. Reload the deck before saving; drafts are preserved.",
      );
    if (
      new Set(document.tags).size !== document.tags.length ||
      new Set(document.provenance).size !== document.provenance.length
    )
      throw new RecallError("Tags and provenance links must be distinct.", 400);
  }
  if (value.action === "edit" && current?.archivedAt)
    throw new RecallError("Restore this record before editing.");
  if (
    (value.action === "archive" && current?.archivedAt) ||
    (value.action === "restore" && !current?.archivedAt)
  )
    throw new RecallError("Archive state changed. Reload before trying again.");
  const [count] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(versions);
  if (count.total >= 20000 || (current?.revision ?? 0) >= 500)
    throw new RecallError(
      "Content history limit reached (500 versions per record / 20,000 total). History is retained.",
      429,
    );
  if (!current) {
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(records)
      .where(eq(records.kind, document.kind));
    if (count.total >= (document.kind === "deck" ? 1000 : 10000))
      throw new RecallError(
        "CyberRecall record limit reached. Archive retains records and does not free capacity.",
        429,
      );
  }
  const timestamp = now.toISOString(),
    record: RecallRecord = {
      id: value.id,
      kind: document.kind,
      deckId: value.deckId,
      revision: (current?.revision ?? 0) + 1,
      document,
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archivedAt:
        value.action === "archive"
          ? timestamp
          : value.action === "restore"
            ? null
            : (current?.archivedAt ?? null),
    };
  const serialized = JSON.stringify(document),
    snapshot = JSON.stringify(record);
  if (
    Buffer.byteLength(serialized) > 24000 ||
    Buffer.byteLength(snapshot) > 26000
  )
    throw new RecallError(
      "Content exceeds its UTF-8 byte limit. Shorten the draft.",
      400,
    );
  const row = {
    ...record,
    document: serialized,
    searchText:
      document.kind === "deck"
        ? document.title + " " + document.description
        : document.prompt + " " + document.answer + " " + document.explanation,
    tagText:
      document.kind === "card" ? "|" + document.tags.join("|") + "|" : "",
  };
  if (current)
    await tx
      .update(records)
      .set(row)
      .where(
        and(eq(records.id, value.id), eq(records.revision, current.revision)),
      );
  else await tx.insert(records).values(row);
  await tx.insert(versions).values({
    recordId: value.id,
    deckId: value.deckId,
    kind: document.kind,
    revision: record.revision,
    snapshot,
  });
  return { id: value.id };
}
export async function exportRecall(
  deckId: string,
  cursor: string | undefined,
  database: typeof db = db,
) {
  z.uuid().parse(deckId);
  return database.transaction(async (tx) => {
    const [latest] = await tx
      .select({ seq: sql<number>`coalesce(max(${versions.seq}),0)` })
      .from(versions);
    let cutoff = latest.seq,
      after = "";
    if (cursor) {
      if (cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor))
        throw new RecallError("Invalid export cursor.", 400);
      let parsed;
      try {
        parsed = exportCursor.parse(
          JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
        );
      } catch {
        throw new RecallError("Invalid export cursor.", 400);
      }
      if (parsed.deckId !== deckId || parsed.cutoff > cutoff)
        throw new RecallError(
          "Export cursor does not match this deck or database.",
          400,
        );
      cutoff = parsed.cutoff;
      after = parsed.after;
    }
    const [deckVersion] = await tx
      .select()
      .from(versions)
      .where(and(eq(versions.recordId, deckId), lte(versions.seq, cutoff)))
      .orderBy(desc(versions.seq))
      .limit(1);
    if (!deckVersion)
      throw new RecallError("Deck did not exist at the export watermark.", 404);
    const deck = stored(deckVersion.snapshot, recallRecord.parse);
    if (deck.kind !== "deck")
      throw new RecallError("Choose a deck to export.", 400);
    const rows = await tx
      .select()
      .from(versions)
      .where(
        and(
          eq(versions.deckId, deckId),
          eq(versions.kind, "card"),
          gt(versions.recordId, after),
          sql`${versions.seq} IN (SELECT max(seq) FROM recall_versions WHERE deck_id=${deckId} AND seq<=${cutoff} GROUP BY record_id)`,
        ),
      )
      .orderBy(versions.recordId)
      .limit(21);
    const candidates = rows
      .slice(0, 20)
      .map((v) => stored(v.snapshot, recallRecord.parse));
    const receipts = candidates.length
      ? await tx
          .select()
          .from(origins)
          .where(
            inArray(
              origins.cardId,
              candidates.map((c) => c.id),
            ),
          )
      : [];
    const result = {
      format: "gapsound-cyberrecall-v2",
      privacy:
        "Private local prompts, answers and provenance; unencrypted export. Not a backup or import file.",
      watermark: cutoff,
      deck,
      cards: [] as typeof candidates,
      draftOrigins: [] as {
        cardId: string;
        receipt: ReturnType<typeof draftReceipt.parse>;
      }[],
      nextCursor: null as string | null,
    };
    for (const candidate of candidates) {
      const origin = receipts.find((r) => r.cardId === candidate.id);
      const receipt = origin
        ? {
            cardId: origin.cardId,
            receipt: stored(origin.receipt, draftReceipt.parse),
          }
        : null;
      result.cards.push(candidate);
      if (receipt) result.draftOrigins.push(receipt);
      if (Buffer.byteLength(JSON.stringify(result)) > 523000) {
        result.cards.pop();
        if (receipt) result.draftOrigins.pop();
        break;
      }
    }
    if (rows.length > result.cards.length) {
      if (!result.cards.length)
        throw new RecallError("Export page exceeds its byte limit.", 503);
      result.nextCursor = Buffer.from(
        JSON.stringify({ deckId, cutoff, after: result.cards.at(-1)!.id }),
      ).toString("base64url");
    }
    if (Buffer.byteLength(JSON.stringify(result)) > 524288)
      throw new RecallError("Export page exceeds 512 KiB.", 503);
    return result;
  });
}
