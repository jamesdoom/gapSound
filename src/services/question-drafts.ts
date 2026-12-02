import { createHash } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  cveRecords,
  vulnerabilities,
  notes,
  tasks,
  sessions,
  scheduledReviews,
  recallRecords,
  recallDraftOrigins,
} from "../db/schema";
import { recordSnapshot, cveId } from "../lib/cve-record";
import {
  publisherNotices,
  publisherNoticeSchema,
  type PublisherNoticeBundle,
} from "../lib/publisher-notices";
import {
  draftAction,
  draftSourceQuery,
  draftSelection,
  draftSource,
  draftReceipt,
  draftProposal,
  draftEngine,
  type DraftSelection,
} from "../lib/question-drafts";
import { writeRecall, RecallError } from "./recall";
type Reader = Pick<typeof db, "select">;
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function stored<T>(raw: string, parse: (v: unknown) => T): T {
  try {
    return parse(JSON.parse(raw));
  } catch {
    throw new RecallError(
      "Selected stored source is invalid or oversized. Existing records are preserved.",
      503,
    );
  }
}
function notice(id: "cve" | "cisa", original?: PublisherNoticeBundle) {
  const chosen = original?.items.some((n) => n.id === id)
    ? original
    : publisherNotices;
  return publisherNoticeSchema.parse({
    ...chosen,
    scope:
      "Notices for the selected stored source; no independent verification or broader reuse clearance is implied.",
    items: chosen.items.filter((n) => n.id === id),
  });
}
export async function listDraftSources(
  input: unknown,
  database: typeof db = db,
) {
  const q = draftSourceQuery.parse(input);
  if (q.kind === "topic")
    return { items: [], page: 1, totalPages: 1, total: 0 };
  const configs = {
    cve: {
      table: cveRecords,
      id: cveRecords.id,
      title: cveRecords.id,
      eligible: isNotNull(cveRecords.snapshot),
    },
    cisa: {
      table: vulnerabilities,
      id: vulnerabilities.id,
      title: vulnerabilities.name,
      eligible: sql`1=1`,
    },
    note: {
      table: notes,
      id: notes.id,
      title: notes.title,
      eligible: sql`1=1`,
    },
    objective: {
      table: tasks,
      id: tasks.id,
      title: tasks.title,
      eligible: eq(tasks.done, true),
    },
    session: {
      table: sessions,
      id: sessions.id,
      title: sessions.startedAt,
      eligible: isNotNull(sessions.endedAt),
    },
    review: {
      table: scheduledReviews,
      id: scheduledReviews.id,
      title: scheduledReviews.title,
      eligible: isNotNull(scheduledReviews.completedAt),
    },
  };
  const c = configs[q.kind];
  return database.transaction(async (tx) => {
    const where = and(
      c.eligible,
      q.query
        ? sql`instr(lower(${c.id}||' '||${c.title}),lower(${q.query}))>0`
        : undefined,
    );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(c.table)
      .where(where);
    if (count.total > 10000)
      throw new RecallError("Too many source matches; refine the search.", 429);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select({ id: c.id, title: sql<string>`substr(${c.title},1,300)` })
      .from(c.table)
      .where(where)
      .orderBy(c.title, c.id)
      .limit(20)
      .offset((page - 1) * 20);
    return {
      items: rows.map((r) => ({
        id: r.id,
        title: Array.from(r.title).slice(0, 300).join(""),
      })),
      page,
      totalPages,
      total: count.total,
    };
  });
}
async function sourceFor(s: DraftSelection, database: Reader, now: Date) {
  let title = "",
    text = "",
    version = "",
    basis: unknown = null,
    reference: string | null = null,
    notices: PublisherNoticeBundle | null = null,
    sourceId = s.id;
  if (s.kind === "topic") {
    title = s.topic;
    version = "User-selected topic; no source answer supplied";
    basis = { topic: s.topic };
  } else if (s.kind === "cve") {
    const id = cveId.parse(s.id);
    sourceId = id;
    const [row] = await database
      .select({
        snapshot: sql<
          string | null
        >`CASE WHEN length(CAST(${cveRecords.snapshot} AS BLOB))<=1048576 THEN ${cveRecords.snapshot} ELSE NULL END`,
        lastSuccess: cveRecords.lastSuccess,
      })
      .from(cveRecords)
      .where(eq(cveRecords.id, id));
    if (!row?.snapshot)
      throw new RecallError(
        "No bounded stored CVE record is available. Use the existing CVE lookup separately.",
        404,
      );
    const snapshot = stored(row.snapshot, recordSnapshot.parse);
    if (snapshot.id !== id || snapshot.state !== "PUBLISHED")
      throw new RecallError(
        "The selected CVE is mismatched or rejected; choose published evidence.",
      );
    title = id + (snapshot.title ? ": " + snapshot.title : "");
    text = snapshot.description ?? "";
    version = `CVE updated ${snapshot.updatedAt ?? "unknown"}; retrieved ${row.lastSuccess ?? "unknown"}`;
    basis = row;
    reference = "https://www.cve.org/CVERecord?id=" + id;
    notices = notice("cve", snapshot.publisherNotices);
  } else if (s.kind === "cisa") {
    const id = cveId.parse(s.id);
    sourceId = id;
    const [row] = await database
      .select({
        id: vulnerabilities.id,
        name: vulnerabilities.name,
        description: sql<
          string | null
        >`CASE WHEN length(CAST(${vulnerabilities.description} AS BLOB))<=65536 THEN ${vulnerabilities.description} ELSE NULL END`,
        action: sql<
          string | null
        >`CASE WHEN length(CAST(${vulnerabilities.action} AS BLOB))<=16384 THEN ${vulnerabilities.action} ELSE NULL END`,
        ingestedAt: vulnerabilities.ingestedAt,
      })
      .from(vulnerabilities)
      .where(eq(vulnerabilities.id, id));
    if (!row) throw new RecallError("Stored CISA entry is unavailable.", 404);
    if (row.description === null || row.action === null)
      throw new RecallError("Stored CISA fields exceed the source bound.", 503);
    title = id + ": " + row.name;
    text = s.field === "action" ? row.action : row.description;
    version = "CISA import " + row.ingestedAt;
    basis = row;
    reference = "https://www.cisa.gov/known-exploited-vulnerabilities-catalog";
    notices = notice("cisa");
  } else if (s.kind === "note") {
    const [row] = await database
      .select({
        id: notes.id,
        title: notes.title,
        body: sql<
          string | null
        >`CASE WHEN length(CAST(${notes.body} AS BLOB))<=100000 THEN ${notes.body} ELSE NULL END`,
        revision: notes.revision,
        updatedAt: notes.updatedAt,
        createdAt: notes.createdAt,
      })
      .from(notes)
      .where(eq(notes.id, s.id!));
    if (!row)
      throw new RecallError("Selected notebook note no longer exists.", 404);
    if (row.body === null || row.body.length > 20000)
      throw new RecallError("Notebook body exceeds the source bound.", 503);
    title = row.title;
    text = row.body;
    version = `Notebook revision ${row.revision}; saved ${row.updatedAt ?? row.createdAt}`;
    basis = row;
  } else if (s.kind === "objective") {
    const [row] = await database
      .select()
      .from(tasks)
      .where(eq(tasks.id, s.id!));
    if (!row || !row.done)
      throw new RecallError(
        "Choose an existing self-reported completed objective.",
      );
    z.iso.date().parse(row.day);
    title = row.title;
    text = `Objective: ${row.title}\nRecorded day: ${row.day}\nSelf-reported completed: Yes. Completion is not proof of mastery.`;
    version = "Completed objective record";
    basis = row;
  } else if (s.kind === "session") {
    const [row] = await database
      .select()
      .from(sessions)
      .where(eq(sessions.id, s.id!));
    if (!row || !row.endedAt)
      throw new RecallError("Choose an existing completed study session.");
    const start = Date.parse(row.startedAt),
      end = Date.parse(row.endedAt);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end < start ||
      end > now.getTime()
    )
      throw new RecallError(
        "Choose a completed session with valid past dates.",
      );
    title = "Study session " + row.startedAt;
    text = `Recorded start: ${row.startedAt}\nRecorded end: ${row.endedAt}\nRecorded duration: ${Math.floor((end - start) / 1000)} seconds. Time recorded is not proof of learning or mastery.`;
    version = "Completed session record";
    basis = row;
  } else {
    const [row] = await database
      .select()
      .from(scheduledReviews)
      .where(eq(scheduledReviews.id, s.id!));
    if (
      !row?.completedAt ||
      !Number.isFinite(Date.parse(row.completedAt)) ||
      Date.parse(row.completedAt) > now.getTime()
    )
      throw new RecallError("Choose an existing completed manual review.");
    title = row.title;
    text = `Review: ${row.title}\nDue day: ${row.dueDay}\nSelf-reported reviewed at: ${row.completedAt}. This does not independently verify recall.`;
    version = "Completed manual review record";
    basis = row;
  }
  const characters = Array.from(text);
  if (characters.length > 20000 || title.length > 1000 || version.length > 300)
    throw new RecallError("Source metadata exceeds its projection bound.", 503);
  if (
    s.start > characters.length ||
    (characters.length > 0 && s.start === characters.length)
  )
    throw new RecallError(
      "Excerpt starts outside the available source text.",
      400,
    );
  let excerpt = "",
    end = s.start;
  for (const ch of characters.slice(s.start, s.start + s.length)) {
    if (Buffer.byteLength(excerpt + ch) > 6000) break;
    excerpt += ch;
    end++;
  }
  const result = draftSource.parse({
    kind: s.kind,
    id: sourceId,
    title: Array.from(title).slice(0, 300).join(""),
    version,
    fingerprint: digest(basis),
    text: excerpt,
    totalCharacters: characters.length,
    start: s.start,
    end,
    clipped:
      characters.length > 0 &&
      (end < Math.min(characters.length, s.start + s.length) ||
        s.start + s.length > characters.length),
    reference,
    notices,
  });
  if (Buffer.byteLength(JSON.stringify(result)) > 16000)
    throw new RecallError(
      "Selected source projection exceeds 16,000 bytes; shorten the excerpt.",
      400,
    );
  return result;
}
async function preview(selection: DraftSelection, database: Reader, now: Date) {
  const source = await sourceFor(selection, database, now);
  let prompt = "",
    answer = "";
  if (selection.template === "cloze") {
    if (
      !selection.cloze ||
      !source.text ||
      source.text.split(selection.cloze).length !== 2
    )
      throw new RecallError(
        "Choose an exact phrase appearing once in the selected excerpt for a cloze draft.",
        400,
      );
    prompt = `Complete this selected ${source.kind} excerpt (${source.title}):\n\n${source.text.replace(selection.cloze, "⟦missing⟧")}`;
    answer = selection.cloze;
  } else if (selection.template === "outline" || source.kind === "topic") {
    prompt = `Explain ${source.title} and give an example. State the evidence and limitations.`;
  } else {
    prompt = `According to the selected stored ${source.kind} excerpt (${source.title}), what was recorded?`;
    answer = source.text;
  }
  const proposed = draftProposal.parse({
    kind: "card",
    prompt,
    answer,
    explanation:
      source.kind === "topic" || selection.template === "outline"
        ? "Manual answer required. This non-AI template supplies no factual answer; author and verify it before saving."
        : "This non-AI template quotes only the selected local excerpt. Verify context, wording and correctness; stored source assertions and training completion are not independent proof.",
    tags: [source.kind, "source-draft"],
    provenance: source.reference ? [source.reference] : [],
  });
  const result = {
    engine: draftEngine,
    selection,
    source,
    proposed,
    missing: answer.trim()
      ? []
      : ["An answer must be authored and verified before saving."],
    previewToken: digest({ engine: draftEngine, selection, source, proposed }),
  };
  if (Buffer.byteLength(JSON.stringify(result)) > 32768)
    throw new RecallError(
      "Draft preview exceeds 32 KiB; shorten the selected excerpt.",
      400,
    );
  return result;
}
export async function prepareQuestionDraft(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const selection = draftSelection.parse(input);
  return database.transaction((tx) => preview(selection, tx, now));
}
export async function saveQuestionDraft(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = draftAction.parse(input);
  if (value.action !== "save" || value.document.kind !== "card")
    throw new RecallError("Review a card draft before saving.", 400);
  const requestHash = digest(value);
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(recallDraftOrigins)
      .where(eq(recallDraftOrigins.cardId, value.id));
    if (existing) {
      if (existing.requestHash !== requestHash)
        throw new RecallError(
          "Draft save identifier already used. Inspect the saved card before starting another draft.",
        );
      return { id: existing.cardId };
    }
    const [collision] = await tx
      .select({ id: recallRecords.id })
      .from(recallRecords)
      .where(eq(recallRecords.id, value.id));
    if (collision)
      throw new RecallError(
        "Card identifier already exists without this source receipt.",
      );
    const prepared = await preview(value.selection, tx, now);
    if (prepared.previewToken !== value.previewToken)
      throw new RecallError(
        "Selected source or template changed. Your edited draft is preserved; explicitly rebuild and review the latest source.",
      );
    const receipt = draftReceipt.parse({
      version: 1,
      engine: draftEngine,
      selection: value.selection,
      source: prepared.source,
      proposed: prepared.proposed,
      reviewed: value.document,
      previewToken: prepared.previewToken,
      reviewedAt: now.toISOString(),
    });
    const serialized = JSON.stringify(receipt);
    if (Buffer.byteLength(serialized) > 65536)
      throw new RecallError(
        "Source receipt exceeds 64 KiB. Shorten the card/excerpt.",
        400,
      );
    await writeRecall(
      {
        action: "create",
        id: value.id,
        deckId: value.deckId,
        deckRevision: value.deckRevision,
        document: value.document,
      },
      tx,
      now,
    );
    await tx.insert(recallDraftOrigins).values({
      cardId: value.id,
      receipt: serialized,
      requestHash,
      createdAt: now.toISOString(),
    });
    return { id: value.id };
  });
}
