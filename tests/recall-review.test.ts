import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateRecall } from "../src/services/recall";
import { readReview, updateReview } from "../src/services/recall-review";
import {
  advanceSchedule,
  initialSchedule,
  reviewAction,
} from "../src/lib/recall-review";
const now = new Date("2026-12-02T16:00:00Z");
const blankPayload = JSON.stringify({
  q: null,
  before: null,
  after: null,
  anchor: null,
  isNew: false,
  baseEventId: null,
});
it("limits overdue selection to fifty and honors the global 200-rating UTC-day ceiling", async () => {
  const { client, database, deckId, ids } = await fixture(55);
  try {
    const s = start(deckId);
    await updateReview(s, database, now);
    await updateReview(await action(database, "abandon"), database, now);
    const past = "2026-12-01T12:00:00.000Z",
      state = advanceSchedule(initialSchedule(), 4, past);
    for (const cardId of ids) {
      const eventId = crypto.randomUUID();
      await database.insert(schema.reviewEvents).values({
        id: eventId,
        sessionId: s.id,
        ordinal: 0,
        cardId,
        contentSeq: null,
        kind: "grade",
        policy: "gapsound-sm2-v1",
        payload: JSON.stringify({
          q: 4,
          before: initialSchedule(),
          after: state,
          anchor: past,
          isNew: false,
          baseEventId: null,
        }),
        requestHash: "0".repeat(64),
        createdAt: past,
      });
      await database.insert(schema.reviewSchedules).values({
        cardId,
        revision: 1,
        state: JSON.stringify(state),
        lastEventId: eventId,
      });
    }
    await updateReview(start(deckId), database, now);
    const active = (await readReview({}, database, now)).active!;
    expect(active.total).toBe(50);
    const [selected] = await database
      .select()
      .from(schema.reviewSchedules)
      .where(eq(schema.reviewSchedules.cardId, active.current.cardId));
    await updateReview(
      {
        action: "correct",
        id: crypto.randomUUID(),
        eventId: selected.lastEventId,
        scheduleRevision: selected.revision,
        q: 4,
      },
      database,
      now,
    );
    expect(
      (await readReview({}, database, now)).active?.current.scheduleChanged,
    ).toBe(true);
    await updateReview(await action(database, "reveal"), database, now);
    await expect(
      updateReview(await action(database, "rate", 4), database, now),
    ).rejects.toThrow("changed after");
    await updateReview(await action(database, "abandon"), database, now);
    // Constrained synthetic grade rows exercise the near-cap boundary without hundreds of UI operations.
    const payload = JSON.stringify({
      q: 4,
      before: initialSchedule(),
      after: state,
      anchor: past,
      isNew: false,
      baseEventId: null,
    });
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<199) INSERT INTO recall_review_events(id,session_id,ordinal,kind,policy,payload,request_hash,created_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,0,'grade','gapsound-sm2-v1',?,?,? FROM n",
      args: [s.id, payload, "0".repeat(64), now.toISOString()],
    });
    await updateReview(start(deckId), database, now);
    expect((await readReview({}, database, now)).active?.total).toBe(1);
    await updateReview(await action(database, "reveal"), database, now);
    await updateReview(await action(database, "rate", 4), database, now);
    const view = await readReview({ deckId, page: 2 }, database, now);
    expect(view.availability?.reviewsRemaining).toBe(0);
    expect(view.history.items).toHaveLength(20);
    await expect(updateReview(start(deckId), database, now)).rejects.toThrow(
      "No eligible",
    );
  } finally {
    client.close();
  }
});
it("reserves history headroom for finishing work and enforces retained session capacity", async () => {
  const { client, database, deckId } = await fixture();
  try {
    const s = start(deckId);
    await updateReview(s, database, now);
    await updateReview(await action(database, "reveal"), database, now);
    await updateReview(await action(database, "rate", 4), database, now);
    await client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<49700) INSERT INTO recall_review_events(id,session_id,ordinal,kind,policy,payload,request_hash,created_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,0,'reveal','gapsound-sm2-v1',?,?,? FROM n",
      args: [s.id, blankPayload, "0".repeat(64), now.toISOString()],
    });
    await expect(
      updateReview(start(deckId), database, new Date(now.getTime() + 86400000)),
    ).rejects.toMatchObject({ status: 429 });
    expect((await readReview({}, database, now)).history.total).toBe(49702);
  } finally {
    client.close();
  }
  const other = await fixture();
  try {
    await other.client.execute({
      sql: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1000) INSERT INTO recall_review_sessions(id,deck_id,deck_revision,policy,revision,status,position,total,request_hash,created_at,updated_at) SELECT printf('00000000-0000-4000-8000-%012x',x),?,1,'gapsound-sm2-v1',1,'completed',0,0,?,?,? FROM n",
      args: [
        other.deckId,
        "0".repeat(64),
        now.toISOString(),
        now.toISOString(),
      ],
    });
    await expect(
      updateReview(start(other.deckId), other.database, now),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      await other.database.select().from(schema.reviewSessions),
    ).toHaveLength(1000);
  } finally {
    other.client.close();
  }
});
async function fixture(n = 1) {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema }),
    deckId = crypto.randomUUID(),
    ids: string[] = [];
  await updateRecall(
    {
      action: "create",
      id: deckId,
      deckId: null,
      deckRevision: null,
      document: {
        kind: "deck",
        title: "Synthetic review deck",
        description: "",
      },
    },
    database,
    now,
  );
  for (let i = 0; i < n; i++) {
    const id = crypto.randomUUID();
    ids.push(id);
    await updateRecall(
      {
        action: "create",
        id,
        deckId,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Synthetic review prompt " + i,
          answer: "PRIVATE_SAVED_ANSWER",
          explanation: "Original answer guide",
          tags: [],
          provenance: [],
        },
      },
      database,
      now,
    );
  }
  return { client, database, deckId, ids };
}
const start = (deckId: string) => ({
  action: "start",
  id: crypto.randomUUID(),
  deckId,
  deckRevision: 1,
});
async function action(
  database: typeof import("../src/db").db,
  kind: string,
  q?: number,
  at = now,
) {
  const a = (await readReview({}, database, at)).active!;
  return {
    action: kind,
    id: crypto.randomUUID(),
    sessionId: a.id,
    revision: a.revision,
    ordinal: a.position,
    ...(q === undefined ? {} : { q }),
  };
}
it("implements a documented bounded SM-2 adaptation with deterministic success, lapse, interval and ease behavior", () => {
  let s = advanceSchedule(initialSchedule(), 4, now.toISOString());
  expect(s).toMatchObject({
    intervalDays: 1,
    ease: 2.5,
    repetitions: 1,
    lapses: 0,
    dueAt: "2026-12-03T16:00:00.000Z",
  });
  s = advanceSchedule(s, 4, s.dueAt!);
  expect(s.intervalDays).toBe(6);
  s = advanceSchedule(s, 5, s.dueAt!);
  expect(s).toMatchObject({ intervalDays: 15, ease: 2.6, repetitions: 3 });
  s = advanceSchedule(s, 0, s.dueAt!);
  expect(s).toMatchObject({
    intervalDays: 1,
    repetitions: 0,
    lapses: 1,
    ease: 1.8,
  });
  for (let i = 0; i < 50; i++) s = advanceSchedule(s, 0, s.dueAt!);
  expect(s.ease).toBe(1.3);
  for (let i = 0; i < 100; i++) s = advanceSchedule(s, 5, s.dueAt!);
  expect(s.ease).toBe(3);
  expect(s.intervalDays).toBe(3650);
  expect(() => advanceSchedule(s, 6, s.dueAt!)).toThrow();
  expect(() => advanceSchedule(s, 4, now.toISOString())).toThrow("Clock");
});
it("uses UTC instants across DST and local-day boundaries without rounding to local midnight", () => {
  const spring = advanceSchedule(initialSchedule(), 4, "2026-03-07T17:00:00Z");
  expect(spring.dueAt).toBe("2026-03-08T17:00:00.000Z");
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    hour12: false,
  });
  expect(format.format(new Date("2026-03-07T17:00:00Z"))).toBe("12");
  expect(format.format(new Date(spring.dueAt!))).toBe("13");
  const fall = advanceSchedule(initialSchedule(), 4, "2026-10-31T16:00:00Z");
  expect(Date.parse(fall.dueAt!) - Date.parse(fall.lastReviewedAt!)).toBe(
    86400000,
  );
  expect(
    advanceSchedule(initialSchedule(), 4, "2026-12-02T23:59:59Z").dueAt,
  ).toBe("2026-12-03T23:59:59.000Z");
});
it("reads never reveal or grade, persists reveal, rejects early/stale ratings and retries exact actions without duplicate scheduling", async () => {
  const { client, database, deckId } = await fixture();
  try {
    const input = start(deckId);
    await updateReview(input, database, now);
    await updateReview(input, database, now);
    let view = await readReview({ deckId }, database, now);
    expect(JSON.stringify(view)).not.toContain("PRIVATE_SAVED_ANSWER");
    expect(await database.select().from(schema.reviewSchedules)).toHaveLength(
      0,
    );
    await expect(
      updateReview(await action(database, "rate", 4), database, now),
    ).rejects.toThrow("Reveal");
    const reveal = await action(database, "reveal");
    await updateReview(reveal, database, now);
    await updateReview(reveal, database, now);
    view = await readReview({}, database, now);
    expect(view.active?.current.answer).toBe("PRIVATE_SAVED_ANSWER");
    const grade = await action(database, "rate", 4);
    await updateReview(grade, database, now);
    await updateReview(grade, database, now);
    expect((await readReview({}, database, now)).active).toBeNull();
    expect(await database.select().from(schema.reviewSchedules)).toHaveLength(
      1,
    );
    expect(
      (await database.select().from(schema.reviewEvents)).filter(
        (e) => e.kind === "grade",
      ),
    ).toHaveLength(1);
    await expect(
      updateReview({ ...grade, id: crypto.randomUUID() }, database, now),
    ).rejects.toThrow("session changed");
    await expect(
      updateReview({ ...grade, q: 5 }, database, now),
    ).rejects.toThrow("identifier already used");
    await expect(updateReview(start(deckId), database, now)).rejects.toThrow(
      "No eligible",
    );
    expect(await database.select().from(schema.sessions)).toHaveLength(0);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
  } finally {
    client.close();
  }
});
it("appends one ungraded repeat for difficult recall and keeps original events when correcting the latest rating", async () => {
  const { client, database, deckId } = await fixture();
  try {
    await updateReview(start(deckId), database, now);
    await updateReview(await action(database, "reveal"), database, now);
    const grade = await action(database, "rate", 0);
    await updateReview(grade, database, now);
    let view = await readReview({}, database, now);
    expect(view.active).toMatchObject({
      position: 1,
      total: 2,
      current: { round: "practice", revealed: false },
    });
    const source = view.history.items.find((e) => e.kind === "grade")!;
    const fix = {
      action: "correct",
      id: crypto.randomUUID(),
      eventId: source.id,
      scheduleRevision: source.scheduleRevision,
      q: 5,
    };
    await updateReview(fix, database, new Date(now.getTime() + 60000));
    await updateReview(fix, database, new Date(now.getTime() + 60000));
    view = await readReview({}, database, now);
    expect(view.active?.total).toBe(2);
    const corrected = view.history.items.find((e) => e.kind === "correction")!;
    expect(corrected.payload.after).toMatchObject({
      lapses: 0,
      repetitions: 1,
      dueAt: "2026-12-03T16:00:00.000Z",
    });
    expect(corrected.payload.anchor).toBe(now.toISOString());
    expect(view.history.items.find((e) => e.id === source.id)?.payload.q).toBe(
      0,
    );
    await expect(
      updateReview(
        { ...fix, id: crypto.randomUUID() },
        database,
        new Date(now.getTime() + 60000),
      ),
    ).rejects.toThrow("schedule changed");
    await updateReview(
      await action(
        database,
        "reveal",
        undefined,
        new Date(now.getTime() + 60000),
      ),
      database,
      new Date(now.getTime() + 60000),
    );
    const before = await database.select().from(schema.reviewSchedules);
    await updateReview(
      await action(
        database,
        "practice",
        undefined,
        new Date(now.getTime() + 60000),
      ),
      database,
      new Date(now.getTime() + 60000),
    );
    expect(await database.select().from(schema.reviewSchedules)).toEqual(
      before,
    );
    expect((await readReview({}, database, now)).active).toBeNull();
  } finally {
    client.close();
  }
});
it("preserves frozen prompts after edits, blocks stale scheduling, allows explicit skips and retains abandoned queue records", async () => {
  const { client, database, deckId, ids } = await fixture();
  try {
    await updateReview(start(deckId), database, now);
    await updateRecall(
      {
        action: "edit",
        id: ids[0],
        revision: 1,
        deckId,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Changed prompt",
          answer: "Changed answer",
          explanation: "",
          tags: [],
          provenance: [],
        },
      },
      database,
      now,
    );
    let view = await readReview({}, database, now);
    expect(view.active?.current).toMatchObject({
      prompt: "Synthetic review prompt 0",
      sourceChanged: true,
    });
    await updateReview(await action(database, "reveal"), database, now);
    await expect(
      updateReview(await action(database, "rate", 4), database, now),
    ).rejects.toThrow("changed after");
    await updateReview(await action(database, "skip"), database, now);
    expect(await database.select().from(schema.reviewSchedules)).toHaveLength(
      0,
    );
    await updateReview(start(deckId), database, now);
    view = await readReview({}, database, now);
    expect(view.active?.current.prompt).toBe("Changed prompt");
    await updateReview(await action(database, "abandon"), database, now);
    expect(
      (await database.select().from(schema.reviewSessions)).map(
        (s) => s.status,
      ),
    ).toEqual(["completed", "abandoned"]);
    expect(await database.select().from(schema.reviewItems)).toHaveLength(2);
  } finally {
    client.close();
  }
});
it("rolls back schedule, event, repeat and queue position together on write failure; blocks backward clocks while allowing read recovery", async () => {
  const { client, database, deckId } = await fixture();
  try {
    await updateReview(start(deckId), database, now);
    await updateReview(await action(database, "reveal"), database, now);
    const before = await readReview({}, database, now);
    await client.execute(
      "CREATE TRIGGER fail_schedule BEFORE INSERT ON recall_schedules BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateReview(await action(database, "rate", 0), database, now),
    ).rejects.toThrow();
    expect(await readReview({}, database, now)).toEqual(before);
    expect(await database.select().from(schema.reviewItems)).toHaveLength(1);
    await client.execute("DROP TRIGGER fail_schedule");
    const earlier = new Date(now.getTime() - 1000);
    expect((await readReview({}, database, earlier)).clockBlocked).toBe(true);
    await expect(
      updateReview(await action(database, "rate", 4), database, earlier),
    ).rejects.toThrow("clock moved backward");
    await updateReview(await action(database, "rate", 4), database, now);
    const next = new Date(now.getTime() + 86400000);
    await updateReview(start(deckId), database, next);
    expect(
      (await readReview({}, database, next)).active?.current.schedule
        .intervalDays,
    ).toBe(1);
  } finally {
    client.close();
  }
});
it("bounds queues and persists new-card UTC-day limits across sessions, rejects forged fields and enforces one active queue", async () => {
  const { client, database, deckId } = await fixture(23);
  try {
    await updateReview(start(deckId), database, now);
    expect((await readReview({}, database, now)).active?.total).toBe(20);
    await expect(updateReview(start(deckId), database, now)).rejects.toThrow(
      "existing active",
    );
    expect(
      reviewAction.safeParse({ ...start(deckId), now: "forged" }).success,
    ).toBe(false);
    for (let i = 0; i < 20; i++) {
      await updateReview(await action(database, "reveal"), database, now);
      await updateReview(await action(database, "rate", 4), database, now);
    }
    const today = await readReview({ deckId }, database, now);
    expect(today.availability).toMatchObject({
      new: 3,
      newRemaining: 0,
      due: 0,
    });
    await expect(updateReview(start(deckId), database, now)).rejects.toThrow(
      "No eligible",
    );
    const midnight = await readReview(
      { deckId },
      database,
      new Date("2026-12-03T00:00:00Z"),
    );
    expect(midnight.availability).toMatchObject({ newRemaining: 20, due: 0 });
    expect(
      (
        await readReview(
          { deckId },
          database,
          new Date("2026-12-03T15:59:59.999Z"),
        )
      ).availability?.due,
    ).toBe(0);
    const tomorrow = new Date(now.getTime() + 86400000);
    await updateReview(start(deckId), database, tomorrow);
    const a = (await readReview({}, database, tomorrow)).active!;
    expect(a.total).toBe(23);
    expect(a.current.schedule.dueAt).toBe(
      now.toISOString().replace("2026-12-02", "2026-12-03"),
    );
  } finally {
    client.close();
  }
});
