import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import {
  academyLabs as labs,
  academyJournals as journals,
  academyJournalVersions as versions,
  academyAttempts as attempts,
  academyReviewLinks as links,
  notes,
  sessions,
  scheduledReviews as reviews,
} from "../db/schema";
import {
  academyStudyAction,
  academyStudyQuery,
  studyOptionsQuery,
  journalDocument,
  emptyJournal,
  notebookSnapshot,
  sessionSnapshot,
  attemptSnapshot,
} from "../lib/academy-study";
import { AcademyError } from "./academy";
type Reader = Pick<typeof db, "select">;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function parseStored<T>(text: string, parse: (raw: unknown) => T): T {
  try {
    return parse(JSON.parse(text));
  } catch {
    throw new AcademyError(
      "Stored study data is invalid. Existing records are preserved.",
      503,
    );
  }
}
async function labFrom(database: Reader, id: string, revision?: number) {
  const [lab] = await database.select().from(labs).where(eq(labs.id, id));
  if (!lab) throw new AcademyError("Lab record no longer exists.", 404);
  if (revision !== undefined && (lab.revision !== revision || lab.archivedAt))
    throw new AcademyError(
      "Lab changed or is archived. Restore it or explicitly reload study context; your drafts are preserved.",
    );
  return lab;
}
async function noteFrom(database: Reader, id: string) {
  const [row] = await database
    .select({ id: notes.id, title: notes.title, revision: notes.revision })
    .from(notes)
    .where(eq(notes.id, id));
  if (!row)
    throw new AcademyError("Selected notebook record no longer exists.");
  return notebookSnapshot.parse(row);
}
function completedSession(
  row: { id: string; startedAt: string; endedAt: string | null },
  now: Date,
) {
  const start = Date.parse(row.startedAt),
    end = Date.parse(row.endedAt ?? "");
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    end > now.getTime()
  )
    throw new AcademyError(
      "Link an existing completed session with valid past dates.",
    );
  return sessionSnapshot.parse({
    id: row.id,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    seconds: Math.floor((end - start) / 1000),
  });
}
export async function readAcademyStudy(
  input: unknown,
  database: typeof db = db,
) {
  const q = academyStudyQuery.parse(input);
  return database.transaction(async (tx) => {
    const lab = await labFrom(tx, q.labId);
    const [journal] = await tx
      .select()
      .from(journals)
      .where(eq(journals.labId, q.labId));
    const document = journal
      ? parseStored(journal.document, journalDocument.parse)
      : emptyJournal();
    let notebookState: {
      current: { id: string; title: string; revision: number } | null;
      changed: boolean;
    } | null = null;
    if (document.notebook) {
      const [current] = await tx
        .select({ id: notes.id, title: notes.title, revision: notes.revision })
        .from(notes)
        .where(eq(notes.id, document.notebook.id));
      notebookState = {
        current: current ?? null,
        changed:
          !current ||
          current.revision !== document.notebook.revision ||
          current.title !== document.notebook.title,
      };
    }
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(attempts)
      .where(eq(attempts.labId, q.labId));
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select()
      .from(attempts)
      .where(eq(attempts.labId, q.labId))
      .orderBy(desc(attempts.createdAt), attempts.id)
      .limit(20)
      .offset((page - 1) * 20);
    const items = rows.map(({ requestHash, snapshot, ...row }) => {
      void requestHash;
      return { ...row, snapshot: parseStored(snapshot, attemptSnapshot.parse) };
    });
    const historyPages = Math.max(1, Math.ceil((journal?.revision ?? 0) / 20)),
      historyPage = Math.min(q.historyPage, historyPages);
    const history = (
      await tx
        .select()
        .from(versions)
        .where(eq(versions.labId, q.labId))
        .orderBy(desc(versions.revision))
        .limit(20)
        .offset((historyPage - 1) * 20)
    ).map((v) => ({
      ...v,
      document: parseStored(v.document, journalDocument.parse),
    }));
    const distinct = await tx
      .select({
        id: attempts.sessionId,
        seconds: sql<number>`max(${attempts.sessionSeconds})`,
      })
      .from(attempts)
      .where(and(eq(attempts.labId, q.labId), isNotNull(attempts.sessionId)))
      .groupBy(attempts.sessionId);
    const [reviewCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(links)
      .where(eq(links.labId, q.labId));
    const reviewPages = Math.max(1, Math.ceil(reviewCount.total / 20)),
      reviewPage = Math.min(q.reviewPage, reviewPages);
    const reviewLinks = await tx
      .select({
        id: links.id,
        concept: links.concept,
        reviewId: reviews.id,
        dueDay: reviews.dueDay,
        scheduledDueDay: links.dueDay,
        completedAt: reviews.completedAt,
        createdAt: links.createdAt,
      })
      .from(links)
      .innerJoin(reviews, eq(links.reviewId, reviews.id))
      .where(eq(links.labId, q.labId))
      .orderBy(desc(links.createdAt), links.id)
      .limit(20)
      .offset((reviewPage - 1) * 20);
    return {
      lab,
      journal: {
        revision: journal?.revision ?? 0,
        document,
        updatedAt: journal?.updatedAt ?? null,
      },
      notebookState,
      attempts: { items, total: count.total, page, totalPages },
      history: { items: history, page: historyPage, totalPages: historyPages },
      reviews: {
        items: reviewLinks,
        total: reviewCount.total,
        page: reviewPage,
        totalPages: reviewPages,
      },
      linkedTime: {
        sessions: distinct.length,
        seconds: distinct.reduce((n, s) => n + s.seconds, 0),
      },
    };
  });
}
export async function academyStudyOptions(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const q = studyOptionsQuery.parse(input);
  await labFrom(database, q.labId);
  return database.transaction(async (tx) => {
    if (q.kind === "notes") {
      const where = q.query
        ? sql`instr(lower(${notes.title}),lower(${q.query}))>0`
        : undefined;
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(notes)
        .where(where);
      if (count.total > 10000)
        throw new AcademyError(
          "Too many note matches. Refine the title search.",
          429,
        );
      const totalPages = Math.max(1, Math.ceil(count.total / 20)),
        page = Math.min(q.page, totalPages);
      const items = await tx
        .select({ id: notes.id, title: notes.title, revision: notes.revision })
        .from(notes)
        .where(where)
        .orderBy(notes.title, notes.id)
        .limit(20)
        .offset((page - 1) * 20);
      return { kind: "notes" as const, items, page, totalPages };
    }
    const where = and(
      isNotNull(sessions.endedAt),
      q.query
        ? sql`instr(lower(${sessions.id}||' '||${sessions.startedAt}),lower(${q.query}))>0`
        : undefined,
    );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(sessions)
      .where(where);
    if (count.total > 10000)
      throw new AcademyError(
        "Too many session matches. Refine the date or identifier search.",
        429,
      );
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const rows = await tx
      .select()
      .from(sessions)
      .where(where)
      .orderBy(desc(sessions.startedAt), sessions.id)
      .limit(20)
      .offset((page - 1) * 20);
    const items = rows.map((r) => completedSession(r, now));
    return { kind: "sessions" as const, items, page, totalPages };
  });
}
export async function updateAcademyStudy(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = academyStudyAction.parse(input),
    timestamp = now.toISOString(),
    requestHash = hash(value);
  return database.transaction(async (tx) => {
    if (value.action === "attempt") {
      const [existing] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, value.id));
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new AcademyError(
            "Attempt identifier already used. Inspect history before starting a new draft.",
          );
        return { id: existing.id };
      }
    }
    if (value.action === "schedule-review") {
      const [existing] = await tx
        .select()
        .from(links)
        .where(eq(links.id, value.id));
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new AcademyError(
            "Review identifier already used. Inspect linked reviews before starting a new draft.",
          );
        return { id: existing.id, reviewId: existing.reviewId };
      }
    }
    const lab = await labFrom(tx, value.labId, value.labRevision);
    if (value.action === "journal") {
      if ((value.notebookId === null) !== (value.notebookRevision === null))
        throw new AcademyError(
          "Select a notebook record and its current revision together.",
          400,
        );
      if (new Set(value.concepts).size !== value.concepts.length)
        throw new AcademyError("Review concepts must be distinct.", 400);
      const notebook = value.notebookId
        ? await noteFrom(tx, value.notebookId)
        : null;
      if (notebook && notebook.revision !== value.notebookRevision)
        throw new AcademyError(
          "Notebook record changed. Reselect it to acknowledge the current revision; your draft is preserved.",
        );
      const document = journalDocument.parse({
        notes: value.notes,
        hints: value.hints,
        solution: value.solution,
        concepts: value.concepts,
        notebook,
      });
      const serialized = JSON.stringify(document);
      if (Buffer.byteLength(serialized, "utf8") > 24000)
        throw new AcademyError(
          "Journal exceeds 24,000 UTF-8 bytes. Shorten the draft before saving.",
          400,
        );
      const [current] = await tx
        .select()
        .from(journals)
        .where(eq(journals.labId, lab.id));
      if ((current?.revision ?? 0) !== value.revision)
        throw new AcademyError(
          "Journal changed in another view. Your draft is preserved; explicitly reload the latest journal.",
        );
      if (value.revision >= 500)
        throw new AcademyError("Journal revision limit reached (500).", 429);
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(versions);
      if (count.total >= 10000)
        throw new AcademyError(
          "Journal history limit reached (10,000). Existing history is retained.",
          429,
        );
      const row = {
        labId: lab.id,
        revision: value.revision + 1,
        notebookId: value.notebookId,
        document: serialized,
        createdAt: current?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
      if (current)
        await tx
          .update(journals)
          .set(row)
          .where(
            and(
              eq(journals.labId, lab.id),
              eq(journals.revision, value.revision),
            ),
          );
      else await tx.insert(journals).values(row);
      await tx.insert(versions).values({
        labId: lab.id,
        revision: row.revision,
        document: serialized,
        updatedAt: timestamp,
      });
      return { id: lab.id, revision: row.revision };
    }
    if (value.action === "attempt") {
      const start = Date.parse(value.startedAt),
        end = Date.parse(value.endedAt);
      if (end < start || end > now.getTime() || end - start > 86400000)
        throw new AcademyError(
          "Use a past attempt window of at most 24 hours, with end at or after start.",
          400,
        );
      const [total] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(attempts);
      const [local] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(attempts)
        .where(eq(attempts.labId, lab.id));
      if (total.count >= 10000 || local.count >= 200)
        throw new AcademyError(
          "Attempt limit reached (200 per lab / 10,000 total).",
          429,
        );
      let session = null;
      if (value.sessionId) {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, value.sessionId));
        if (!row)
          throw new AcademyError("Selected study session no longer exists.");
        session = completedSession(row, now);
      }
      const snapshot = attemptSnapshot.parse({
        lab: {
          id: lab.id,
          revision: lab.revision,
          title: lab.title,
          topic: lab.topic,
          url: lab.url,
          difficulty: lab.difficulty,
          status: lab.status,
        },
        session,
      });
      const serialized = JSON.stringify(snapshot);
      if (Buffer.byteLength(serialized, "utf8") > 8000)
        throw new AcademyError(
          "Attempt source snapshot exceeds its limit.",
          400,
        );
      await tx.insert(attempts).values({
        id: value.id,
        labId: lab.id,
        startedAt: value.startedAt,
        endedAt: value.endedAt,
        outcome: value.outcome,
        reflection: value.reflection,
        sessionId: value.sessionId,
        sessionSeconds: session?.seconds ?? null,
        snapshot: serialized,
        requestHash,
        createdAt: timestamp,
      });
      return { id: value.id };
    }
    const [journal] = await tx
      .select()
      .from(journals)
      .where(eq(journals.labId, lab.id));
    if (!journal || journal.revision !== value.journalRevision)
      throw new AcademyError(
        "Saved journal changed. Reload it before scheduling a concept review.",
      );
    const document = parseStored(journal.document, journalDocument.parse);
    if (!document.concepts.includes(value.concept))
      throw new AcademyError(
        "Schedule a concept from the current saved journal.",
        400,
      );
    const [pending] = await tx
      .select({ id: reviews.id })
      .from(links)
      .innerJoin(reviews, eq(links.reviewId, reviews.id))
      .where(
        and(
          eq(links.labId, lab.id),
          eq(links.concept, value.concept),
          isNull(reviews.completedAt),
        ),
      )
      .limit(1);
    if (pending)
      throw new AcademyError(
        "This concept already has a pending review. Reschedule it in Daily Training.",
      );
    const [total] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(reviews);
    const [linkCount] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(links);
    const [local] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(links)
      .where(eq(links.labId, lab.id));
    if (total.count >= 10000 || linkCount.count >= 10000 || local.count >= 200)
      throw new AcademyError(
        "Scheduled review/link limit reached. Existing records are retained.",
        429,
      );
    const reviewId = crypto.randomUUID();
    await tx.insert(reviews).values({
      id: reviewId,
      title: value.concept,
      dueDay: value.dueDay,
      createdAt: timestamp,
    });
    await tx.insert(links).values({
      id: value.id,
      labId: lab.id,
      journalRevision: journal.revision,
      concept: value.concept,
      reviewId,
      dueDay: value.dueDay,
      requestHash,
      createdAt: timestamp,
    });
    return { id: value.id, reviewId };
  });
}
