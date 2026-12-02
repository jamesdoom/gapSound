import { createHash } from "node:crypto";
import { and, eq, desc, isNull, isNotNull, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  recallRecords as cards,
  recallVersions as versions,
} from "../db/schema";
import {
  reviewSessions as sessions,
  reviewItems as items,
  reviewEvents as events,
  reviewSchedules as schedules,
  reviewClock as clock,
} from "../db/schema";
import { recallRecord } from "../lib/recall";
import {
  reviewAction,
  reviewPolicy,
  scheduleState,
  initialSchedule,
  advanceSchedule,
  eventPayload,
} from "../lib/recall-review";
import { RecallError } from "./recall";
type Reader = Pick<typeof db, "select">;
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function saved<T>(raw: string, parse: (v: unknown) => T): T {
  try {
    return parse(JSON.parse(raw));
  } catch {
    throw new RecallError(
      "Stored review data is invalid. Existing history is preserved.",
      503,
    );
  }
}
async function record(database: Reader, id: string) {
  const [r] = await database.select().from(cards).where(eq(cards.id, id));
  if (!r) throw new RecallError("Review source no longer exists.", 404);
  return r;
}
async function daily(database: Reader, now: Date) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400000);
  const [n] = await database
    .select({
      total: sql<number>`count(*)`,
      newCards: sql<number>`coalesce(sum(CASE WHEN json_extract(${events.payload},'$.isNew')=1 THEN 1 ELSE 0 END),0)`,
    })
    .from(events)
    .where(
      and(
        eq(events.kind, "grade"),
        gte(events.createdAt, start.toISOString()),
        lt(events.createdAt, end.toISOString()),
      ),
    );
  return {
    day: start.toISOString().slice(0, 10),
    total: n.total,
    newCards: n.newCards,
  };
}
async function eventCount(database: Reader) {
  const [c] = await database
    .select({ total: sql<number>`count(*)` })
    .from(events);
  return c.total;
}
async function options(database: Reader, deckId: string, now: Date) {
  const deck = await record(database, deckId);
  if (deck.kind !== "deck") throw new RecallError("Choose a deck.", 400);
  const day = await daily(database, now);
  const active = and(
    eq(cards.kind, "card"),
    eq(cards.deckId, deckId),
    isNull(cards.archivedAt),
  );
  const due = and(
      active,
      isNotNull(schedules.cardId),
      sql`json_extract(${schedules.state},'$.dueAt')<=${now.toISOString()}`,
    ),
    fresh = and(active, isNull(schedules.cardId));
  const [d] = await database
    .select({ total: sql<number>`count(*)` })
    .from(cards)
    .leftJoin(schedules, eq(cards.id, schedules.cardId))
    .where(due);
  const [n] = await database
    .select({ total: sql<number>`count(*)` })
    .from(cards)
    .leftJoin(schedules, eq(cards.id, schedules.cardId))
    .where(fresh);
  return {
    deck,
    day,
    due,
    fresh,
    counts: {
      due: d.total,
      new: n.total,
      newRemaining: Math.max(0, 20 - day.newCards),
      reviewsRemaining: Math.max(0, 200 - day.total),
    },
  };
}
async function current(
  database: Reader,
  session: typeof sessions.$inferSelect,
) {
  const [item] = await database
    .select()
    .from(items)
    .where(
      and(eq(items.sessionId, session.id), eq(items.ordinal, session.position)),
    );
  if (!item)
    throw new RecallError(
      "Saved review position is invalid. History is preserved.",
      503,
    );
  const [v] = await database
    .select()
    .from(versions)
    .where(eq(versions.seq, item.contentSeq));
  if (!v) throw new RecallError("Saved card version is unavailable.", 503);
  const snapshot = saved(v.snapshot, recallRecord.parse);
  if (
    snapshot.document.kind !== "card" ||
    snapshot.id !== item.cardId ||
    snapshot.revision !== item.cardRevision ||
    snapshot.deckId !== session.deckId
  )
    throw new RecallError("Saved review identity is invalid.", 503);
  const card = await record(database, item.cardId),
    deck = await record(database, session.deckId);
  const [schedule] = await database
    .select()
    .from(schedules)
    .where(eq(schedules.cardId, item.cardId));
  const sourceChanged =
    !!card.archivedAt ||
    !!deck.archivedAt ||
    card.revision !== item.cardRevision ||
    deck.revision !== session.deckRevision ||
    card.deckId !== session.deckId ||
    card.kind !== "card";
  return {
    item,
    snapshot,
    card,
    deck,
    schedule,
    sourceChanged,
    scheduleChanged: (schedule?.revision ?? 0) !== item.scheduleRevision,
  };
}
export async function readReview(
  input: { deckId?: string; page?: number },
  database: typeof db = db,
  now = new Date(),
) {
  const query = z
    .object({
      deckId: z.uuid().optional(),
      page: z.number().int().min(1).max(2500).default(1),
    })
    .parse(input);
  return database.transaction(async (tx) => {
    const availability = query.deckId
      ? await options(tx, query.deckId, now)
      : null;
    const [active] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.status, "active"));
    let activeView = null;
    if (active) {
      if (active.policy !== reviewPolicy)
        throw new RecallError(
          "Review policy unavailable. Saved session is preserved.",
          503,
        );
      const c = await current(tx, active),
        d = c.snapshot.document;
      if (d.kind !== "card")
        throw new RecallError("Invalid card snapshot.", 503);
      const [deckVersion] = await tx
        .select()
        .from(versions)
        .where(
          and(
            eq(versions.recordId, active.deckId),
            eq(versions.revision, active.deckRevision),
          ),
        );
      const deckSnapshot = deckVersion
        ? saved(deckVersion.snapshot, recallRecord.parse)
        : null;
      activeView = {
        id: active.id,
        deckId: active.deckId,
        deckTitle:
          deckSnapshot?.document.kind === "deck"
            ? deckSnapshot.document.title
            : "Saved deck",
        revision: active.revision,
        position: active.position,
        total: active.total,
        policy: active.policy,
        createdAt: active.createdAt,
        updatedAt: active.updatedAt,
        current: {
          cardId: c.item.cardId,
          cardRevision: c.item.cardRevision,
          round: c.item.round,
          revealed: c.item.status === "revealed",
          sourceChanged: c.sourceChanged,
          scheduleChanged: c.item.round === "graded" && c.scheduleChanged,
          prompt: d.prompt,
          tags: d.tags,
          answer: c.item.status === "revealed" ? d.answer : null,
          explanation: c.item.status === "revealed" ? d.explanation : null,
          provenance: c.item.status === "revealed" ? d.provenance : [],
          schedule: c.schedule
            ? saved(c.schedule.state, scheduleState.parse)
            : initialSchedule(),
        },
      };
    }
    const where = query.deckId ? eq(sessions.deckId, query.deckId) : undefined;
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(events)
      .innerJoin(sessions, eq(events.sessionId, sessions.id))
      .where(where);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(query.page, totalPages);
    const history = await tx
      .select({
        event: events,
        snapshot: versions.snapshot,
        scheduleRevision: schedules.revision,
        lastEventId: schedules.lastEventId,
      })
      .from(events)
      .innerJoin(sessions, eq(events.sessionId, sessions.id))
      .leftJoin(versions, eq(events.contentSeq, versions.seq))
      .leftJoin(schedules, eq(events.cardId, schedules.cardId))
      .where(where)
      .orderBy(desc(events.createdAt), desc(sql`recall_review_events.rowid`))
      .limit(20)
      .offset((page - 1) * 20);
    const historyItems = history.map(
      ({ event, snapshot, scheduleRevision, lastEventId }) => {
        const payload = saved(event.payload, eventPayload.parse),
          version = snapshot ? saved(snapshot, recallRecord.parse) : null;
        return {
          id: event.id,
          kind: event.kind,
          sessionId: event.sessionId,
          cardId: event.cardId,
          cardRevision: version?.revision ?? null,
          prompt:
            version?.document.kind === "card"
              ? version.document.prompt.slice(0, 200)
              : null,
          createdAt: event.createdAt,
          policy: event.policy,
          payload,
          scheduleRevision: scheduleRevision ?? null,
          canCorrect:
            lastEventId === event.id &&
            (event.kind === "grade" || event.kind === "correction"),
        };
      },
    );
    const [time] = await tx.select().from(clock);
    return {
      availability: availability
        ? {
            deckId: availability.deck.id,
            deckRevision: availability.deck.revision,
            archived: !!availability.deck.archivedAt,
            day: availability.day,
            ...availability.counts,
          }
        : null,
      active: activeView,
      history: { items: historyItems, page, totalPages, total: count.total },
      clockBlocked: !!time?.lastSeenAt && now.toISOString() < time.lastSeenAt,
    };
  });
}
export async function updateReview(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = reviewAction.parse(input),
    hash = digest(value),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    if (value.action === "start") {
      const [existing] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.id, value.id));
      if (existing) {
        if (existing.requestHash !== hash)
          throw new RecallError(
            "Session identifier already used for different input.",
          );
        return { id: existing.id };
      }
    } else {
      const [existing] = await tx
        .select()
        .from(events)
        .where(eq(events.id, value.id));
      if (existing) {
        if (existing.requestHash !== hash)
          throw new RecallError(
            "Review identifier already used for different input. Reload history before retrying.",
          );
        return { id: existing.sessionId };
      }
    }
    const [time] = await tx.select().from(clock);
    if (!time)
      throw new RecallError("Run all migrations before reviewing.", 503);
    if (time.lastSeenAt && timestamp < time.lastSeenAt)
      throw new RecallError(
        "The system clock moved backward. Restore the clock or wait until its previous review time; saved progress is preserved.",
      );
    const count = await eventCount(tx);
    if (count >= 50000)
      throw new RecallError(
        "Review history limit reached (50,000). History is retained.",
        429,
      );
    if (value.action === "start") {
      const [active] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.status, "active"));
      if (active)
        throw new RecallError(
          "Resume or end the existing active review session first.",
        );
      const [size] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(sessions);
      if (size.total >= 1000 || count > 49700)
        throw new RecallError(
          "Review session/history capacity reached. Existing sessions are retained.",
          429,
        );
      const o = await options(tx, value.deckId, now);
      if (o.deck.archivedAt || o.deck.revision !== value.deckRevision)
        throw new RecallError(
          "Deck changed or is archived. Reload it before starting.",
        );
      const fields = {
        id: cards.id,
        revision: cards.revision,
        seq: versions.seq,
        scheduleRevision: schedules.revision,
      };
      const remaining = o.counts.reviewsRemaining;
      const due = await tx
        .select(fields)
        .from(cards)
        .leftJoin(schedules, eq(cards.id, schedules.cardId))
        .innerJoin(
          versions,
          and(
            eq(versions.recordId, cards.id),
            eq(versions.revision, cards.revision),
          ),
        )
        .where(o.due)
        .orderBy(sql`json_extract(${schedules.state},'$.dueAt')`, cards.id)
        .limit(Math.min(50, remaining));
      const fresh = await tx
        .select(fields)
        .from(cards)
        .leftJoin(schedules, eq(cards.id, schedules.cardId))
        .innerJoin(
          versions,
          and(
            eq(versions.recordId, cards.id),
            eq(versions.revision, cards.revision),
          ),
        )
        .where(o.fresh)
        .orderBy(cards.createdAt, cards.id)
        .limit(
          Math.min(
            20,
            o.counts.newRemaining,
            Math.max(0, remaining - due.length),
          ),
        );
      const selected = [
        ...due.map((c) => ({ ...c, isNew: false })),
        ...fresh.map((c) => ({ ...c, isNew: true })),
      ];
      if (!selected.length)
        throw new RecallError(
          "No eligible cards within the current due/new daily limits. Reads do not change schedules.",
        );
      await tx.insert(sessions).values({
        id: value.id,
        deckId: value.deckId,
        deckRevision: value.deckRevision,
        policy: reviewPolicy,
        revision: 1,
        status: "active",
        position: 0,
        total: selected.length,
        requestHash: hash,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await tx.insert(items).values(
        selected.map((c, ordinal) => ({
          sessionId: value.id,
          ordinal,
          cardId: c.id,
          contentSeq: c.seq,
          cardRevision: c.revision,
          scheduleRevision: c.scheduleRevision ?? 0,
          isNew: c.isNew,
          round: "graded",
          status: "pending",
        })),
      );
      await tx.update(clock).set({ lastSeenAt: timestamp });
      return { id: value.id };
    }
    if (value.action === "correct") {
      if (count >= 49700)
        throw new RecallError(
          "Correction capacity reached; remaining history space is reserved for completing active work.",
          429,
        );
      const [source] = await tx
        .select()
        .from(events)
        .where(eq(events.id, value.eventId));
      if (
        !source ||
        !source.cardId ||
        !(source.kind === "grade" || source.kind === "correction")
      )
        throw new RecallError("Choose the latest scheduling event for a card.");
      const [schedule] = await tx
        .select()
        .from(schedules)
        .where(eq(schedules.cardId, source.cardId));
      if (
        !schedule ||
        schedule.revision !== value.scheduleRevision ||
        schedule.lastEventId !== source.id
      )
        throw new RecallError(
          "The schedule changed. Reload history before correcting a rating.",
        );
      const original = saved(source.payload, eventPayload.parse);
      if (!original.before || !original.anchor)
        throw new RecallError("Original rating state is unavailable.", 503);
      const after = advanceSchedule(original.before, value.q, original.anchor);
      const payload = eventPayload.parse({
        ...original,
        q: value.q,
        after,
        baseEventId: source.id,
      });
      await tx.insert(events).values({
        id: value.id,
        sessionId: source.sessionId,
        ordinal: source.ordinal,
        cardId: source.cardId,
        contentSeq: source.contentSeq,
        kind: "correction",
        policy: reviewPolicy,
        payload: JSON.stringify(payload),
        requestHash: hash,
        createdAt: timestamp,
      });
      await tx
        .update(schedules)
        .set({
          revision: schedule.revision + 1,
          state: JSON.stringify(after),
          lastEventId: value.id,
        })
        .where(eq(schedules.cardId, source.cardId));
      await tx.update(clock).set({ lastSeenAt: timestamp });
      return { id: source.sessionId };
    }
    const [session] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, value.sessionId));
    if (
      !session ||
      session.status !== "active" ||
      session.revision !== value.revision ||
      session.position !== value.ordinal ||
      session.policy !== reviewPolicy
    )
      throw new RecallError(
        "Review session changed. Reload saved progress before acting.",
      );
    const c = await current(tx, session);
    let kind = "",
      payload = eventPayload.parse({
        q: null,
        before: null,
        after: null,
        anchor: null,
        isNew: c.item.isNew,
        baseEventId: null,
      }),
      advance = false,
      total = session.total;
    if (value.action === "abandon") {
      kind = "abandon";
    } else if (value.action === "reveal") {
      if (c.item.status !== "pending")
        throw new RecallError(
          "This answer is already revealed. Reload saved progress.",
        );
      kind = "reveal";
      await tx
        .update(items)
        .set({ status: "revealed" })
        .where(
          and(
            eq(items.sessionId, session.id),
            eq(items.ordinal, session.position),
          ),
        );
    } else if (value.action === "skip") {
      kind = "skip";
      advance = true;
      await tx
        .update(items)
        .set({ status: "skipped" })
        .where(
          and(
            eq(items.sessionId, session.id),
            eq(items.ordinal, session.position),
          ),
        );
    } else if (value.action === "practice") {
      if (c.item.round !== "practice" || c.item.status !== "revealed")
        throw new RecallError("Reveal this practice answer before finishing.");
      kind = "practice";
      advance = true;
      await tx
        .update(items)
        .set({ status: "practiced" })
        .where(
          and(
            eq(items.sessionId, session.id),
            eq(items.ordinal, session.position),
          ),
        );
    } else {
      if (c.item.round !== "graded" || c.item.status !== "revealed")
        throw new RecallError(
          "Reveal the answer before rating. Practice repeats do not advance schedules.",
        );
      if (c.sourceChanged || c.scheduleChanged)
        throw new RecallError(
          "Card, deck or schedule changed after this queue was saved. Skip it and start a fresh session; history is preserved.",
        );
      const day = await daily(tx, now);
      if (day.total >= 200 || (c.item.isNew && day.newCards >= 20))
        throw new RecallError(
          "UTC daily review limit reached. Resume after the next UTC day or end this session.",
          429,
        );
      if (value.action !== "rate")
        throw new RecallError("Invalid review action.", 400);
      const before = c.schedule
        ? saved(c.schedule.state, scheduleState.parse)
        : initialSchedule();
      const after = advanceSchedule(before, value.q, timestamp);
      kind = "grade";
      advance = true;
      payload = { ...payload, q: value.q, before, after, anchor: timestamp };
      if (value.q < 4) {
        if (total >= 140)
          throw new RecallError("Session queue limit reached.", 429);
        await tx.insert(items).values({
          ...c.item,
          ordinal: total,
          round: "practice",
          status: "pending",
          scheduleRevision: (c.schedule?.revision ?? 0) + 1,
          isNew: false,
        });
        total++;
      }
      // Insert the immutable event before its FK-linked schedule; all changes share this transaction.
      await tx.insert(events).values({
        id: value.id,
        sessionId: session.id,
        ordinal: session.position,
        cardId: c.item.cardId,
        contentSeq: c.item.contentSeq,
        kind,
        policy: reviewPolicy,
        payload: JSON.stringify(payload),
        requestHash: hash,
        createdAt: timestamp,
      });
      const row = {
        cardId: c.item.cardId,
        revision: (c.schedule?.revision ?? 0) + 1,
        state: JSON.stringify(after),
        lastEventId: value.id,
      };
      if (c.schedule)
        await tx
          .update(schedules)
          .set(row)
          .where(eq(schedules.cardId, c.item.cardId));
      else await tx.insert(schedules).values(row);
      await tx
        .update(items)
        .set({ status: "rated" })
        .where(
          and(
            eq(items.sessionId, session.id),
            eq(items.ordinal, session.position),
          ),
        );
    }
    if (kind !== "grade")
      await tx.insert(events).values({
        id: value.id,
        sessionId: session.id,
        ordinal: session.position,
        cardId: c.item.cardId,
        contentSeq: c.item.contentSeq,
        kind,
        policy: reviewPolicy,
        payload: JSON.stringify(payload),
        requestHash: hash,
        createdAt: timestamp,
      });
    const position = session.position + (advance ? 1 : 0);
    await tx
      .update(sessions)
      .set({
        revision: session.revision + 1,
        position,
        total,
        status:
          value.action === "abandon"
            ? "abandoned"
            : position >= total
              ? "completed"
              : "active",
        updatedAt: timestamp,
      })
      .where(eq(sessions.id, session.id));
    await tx.update(clock).set({ lastSeenAt: timestamp });
    return { id: session.id };
  });
}
