import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import { updateAcademy } from "../src/services/academy";
import {
  readAcademyStudy,
  updateAcademyStudy,
  academyStudyOptions,
} from "../src/services/academy-study";
import { academyStudyAction } from "../src/lib/academy-study";
const now = new Date("2026-12-02T16:00:00Z");
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  const database = drizzle(client, { schema });
  const id = crypto.randomUUID();
  await updateAcademy(
    {
      action: "create",
      id,
      title: "Synthetic study lab",
      topic: "sql-injection",
      url: "https://portswigger.net/web-security/sql-injection/lab-synthetic-study",
      difficulty: "apprentice",
      status: "not-started",
    },
    database,
    now,
  );
  return { client, database, id };
}
const journal = (id: string) => ({
  action: "journal",
  labId: id,
  labRevision: 1,
  revision: 0,
  notes: "<script>inert</script> ![not fetched](https://127.0.0.1/secret)",
  hints: "What evidence is missing?",
  solution: "User-authored solution",
  concepts: ["Parameterization"],
  notebookId: null as string | null,
  notebookRevision: null as number | null,
});
const attempt = (id: string) => ({
  action: "attempt",
  id: crypto.randomUUID(),
  labId: id,
  labRevision: 1,
  startedAt: "2026-12-02T14:00:00Z",
  endedAt: "2026-12-02T14:30:00Z",
  outcome: "not-solved",
  reflection: "Synthetic reflection",
  sessionId: null as string | null,
});
const review = (id: string) => ({
  action: "schedule-review",
  id: crypto.randomUUID(),
  labId: id,
  labRevision: 1,
  journalRevision: 1,
  concept: "Parameterization",
  dueDay: "2026-12-03",
});
afterEach(() => vi.unstubAllGlobals());
it("retains journal versions and notebook provenance, fences stale sources and never fetches, copies note bodies or schedules on save", async () => {
  const { client, database, id } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const noteId = crypto.randomUUID();
    await database.insert(schema.notes).values({
      id: noteId,
      title: "Linked research",
      body: "PRIVATE_NOTE_BODY",
      tags: "",
      createdAt: now.toISOString(),
      revision: 0,
    });
    const input = { ...journal(id), notebookId: noteId, notebookRevision: 0 };
    await updateAcademyStudy(input, database, now);
    expect(
      (await readAcademyStudy({ labId: id }, database)).journal.document,
    ).toMatchObject({
      notebook: { id: noteId, revision: 0, title: "Linked research" },
      hints: input.hints,
      solution: input.solution,
    });
    await database
      .update(schema.notes)
      .set({ revision: 1, title: "Updated research" })
      .where(eq(schema.notes.id, noteId));
    const changed = await readAcademyStudy({ labId: id }, database);
    expect(changed.notebookState?.changed).toBe(true);
    expect(changed.history.items[0].document.notebook?.title).toBe(
      "Linked research",
    );
    await expect(
      updateAcademyStudy({ ...input, revision: 1 }, database, now),
    ).rejects.toThrow("Notebook record changed");
    await updateAcademyStudy(
      { ...input, revision: 1, notebookRevision: 1, notes: "Updated journal" },
      database,
      now,
    );
    await expect(
      updateAcademyStudy({ ...input, notebookRevision: 1 }, database, now),
    ).rejects.toThrow("Journal changed");
    const saved = await readAcademyStudy({ labId: id }, database);
    expect(saved.history.items).toHaveLength(2);
    expect(JSON.stringify(saved)).not.toContain("PRIVATE_NOTE_BODY");
    expect(saved.history.items[1].document.notes).toContain("<script>");
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("captures immutable attempt sources, retries without duplicates and counts shared session context once without changing study sessions or lab progress", async () => {
  const { client, database, id } = await fixture();
  try {
    const sessionId = crypto.randomUUID();
    await database.insert(schema.sessions).values({
      id: sessionId,
      startedAt: "2026-12-02T13:00:00Z",
      endedAt: "2026-12-02T13:10:00Z",
    });
    const before = await database.select().from(schema.sessions);
    const first = { ...attempt(id), sessionId };
    await updateAcademyStudy(first, database, now);
    await updateAcademyStudy(first, database, now);
    await updateAcademyStudy(
      { ...attempt(id), sessionId, outcome: "solved" },
      database,
      now,
    );
    let saved = await readAcademyStudy({ labId: id }, database);
    expect(saved.attempts.total).toBe(2);
    expect(saved.linkedTime).toEqual({ sessions: 1, seconds: 600 });
    expect(saved.lab.status).toBe("not-started");
    expect(await database.select().from(schema.sessions)).toEqual(before);
    await updateAcademy(
      {
        action: "edit",
        id,
        revision: 1,
        title: "Changed lab",
        topic: "xss",
        url: "https://portswigger.net/web-security/cross-site-scripting",
        difficulty: "expert",
        status: "completed",
      },
      database,
      now,
    );
    saved = await readAcademyStudy({ labId: id }, database);
    expect(saved.attempts.items[0].snapshot.lab.title).toBe(
      "Synthetic study lab",
    );
    expect(saved.attempts.items[0].snapshot.lab.revision).toBe(1);
    await expect(
      updateAcademyStudy(attempt(id), database, now),
    ).rejects.toThrow("Lab changed");
    await expect(
      updateAcademyStudy(
        { ...first, reflection: "Changed retry" },
        database,
        now,
      ),
    ).rejects.toThrow("identifier already used");
    expect((await updateAcademyStudy(first, database, now)).id).toBe(first.id);
  } finally {
    client.close();
  }
});
it("schedules only explicit saved concepts, retains idempotent receipts and follows normal review completion/rescheduling", async () => {
  const { client, database, id } = await fixture();
  try {
    await updateAcademyStudy(journal(id), database, now);
    const input = review(id);
    const result = await updateAcademyStudy(input, database, now);
    if (!result.reviewId) throw Error("Missing review");
    expect(await updateAcademyStudy(input, database, now)).toEqual(result);
    await expect(updateAcademyStudy(review(id), database, now)).rejects.toThrow(
      "already has a pending",
    );
    await database
      .update(schema.scheduledReviews)
      .set({ dueDay: "2026-12-05", completedAt: now.toISOString() })
      .where(eq(schema.scheduledReviews.id, result.reviewId));
    const saved = await readAcademyStudy({ labId: id }, database);
    expect(saved.reviews.items[0]).toMatchObject({
      dueDay: "2026-12-05",
      scheduledDueDay: "2026-12-03",
      completedAt: now.toISOString(),
    });
    await updateAcademyStudy(review(id), database, now);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      2,
    );
    await expect(
      updateAcademyStudy(
        { ...review(id), concept: "Unsaved concept" },
        database,
        now,
      ),
    ).rejects.toThrow("current saved journal");
    await updateAcademyStudy({ ...journal(id), revision: 1 }, database, now);
    await expect(updateAcademyStudy(review(id), database, now)).rejects.toThrow(
      "Saved journal changed",
    );
  } finally {
    client.close();
  }
});
it("rolls back journal and review-link failures atomically and keeps archived records readable but immutable", async () => {
  const { client, database, id } = await fixture();
  try {
    await updateAcademyStudy(journal(id), database, now);
    await client.execute(
      "CREATE TRIGGER fail_journal BEFORE INSERT ON academy_journal_versions BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateAcademyStudy(
        { ...journal(id), revision: 1, notes: "Must rollback" },
        database,
        now,
      ),
    ).rejects.toThrow();
    expect(
      (await readAcademyStudy({ labId: id }, database)).journal.revision,
    ).toBe(1);
    await client.execute("DROP TRIGGER fail_journal");
    await client.execute(
      "CREATE TRIGGER fail_link BEFORE INSERT ON academy_review_links BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateAcademyStudy(review(id), database, now),
    ).rejects.toThrow();
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      0,
    );
    await client.execute("DROP TRIGGER fail_link");
    await updateAcademy({ action: "archive", id, revision: 1 }, database, now);
    await expect(
      updateAcademyStudy(
        { ...journal(id), labRevision: 2, revision: 1 },
        database,
        now,
      ),
    ).rejects.toThrow("archived");
    expect(
      (await readAcademyStudy({ labId: id }, database)).history.items,
    ).toHaveLength(1);
  } finally {
    client.close();
  }
});
it("validates time windows, actual completed sources, reference pairs, exact concepts and byte/input limits", async () => {
  const { client, database, id } = await fixture();
  try {
    const activeId = crypto.randomUUID();
    await database
      .insert(schema.sessions)
      .values({ id: activeId, startedAt: "2026-12-02T12:00:00Z" });
    for (const value of [
      { ...attempt(id), endedAt: "2026-12-02T13:00:00Z" },
      { ...attempt(id), endedAt: "2026-12-03T00:00:00Z" },
      { ...attempt(id), startedAt: "2026-11-30T00:00:00Z" },
      { ...attempt(id), sessionId: activeId },
      { ...attempt(id), sessionId: "missing-session" },
      { ...journal(id), notebookId: "missing-note", notebookRevision: 0 },
      { ...journal(id), notebookRevision: 0 },
      { ...journal(id), concepts: ["Duplicate", "Duplicate"] },
      {
        ...journal(id),
        notes: "😀".repeat(2000),
        hints: "😀".repeat(1000),
        solution: "😀".repeat(2000),
        concepts: Array.from(
          { length: 10 },
          (_, i) => String(i) + "😀".repeat(99),
        ),
      },
    ])
      await expect(updateAcademyStudy(value, database, now)).rejects.toThrow();
    for (const value of [
      { ...attempt(id), sessionSeconds: 999 },
      { ...journal(id), notebook: { title: "Forged" } },
      { ...review(id), dueDay: "2026-02-30" },
    ])
      expect(academyStudyAction.safeParse(value).success).toBe(false);
    expect(
      (await readAcademyStudy({ labId: id }, database)).attempts.total,
    ).toBe(0);
  } finally {
    client.close();
  }
});
it("paginates attempts, journal versions and actual note/session choices beyond 100 without fetching source bodies", async () => {
  const { client, database, id } = await fixture();
  try {
    for (let i = 0; i < 103; i++) {
      await updateAcademyStudy(
        { ...attempt(id), reflection: "Attempt " + i },
        database,
        now,
      );
      await database.insert(schema.notes).values({
        id: crypto.randomUUID(),
        title: "Choice " + String(i).padStart(3, "0"),
        body: "NOT_RETURNED",
        tags: "",
        revision: 0,
        createdAt: now.toISOString(),
      });
      await database.insert(schema.sessions).values({
        id: crypto.randomUUID(),
        startedAt: "2026-12-02T13:00:00Z",
        endedAt: "2026-12-02T13:10:00Z",
      });
    }
    for (let i = 0; i < 23; i++)
      await updateAcademyStudy(
        { ...journal(id), revision: i, notes: "Version " + i },
        database,
        now,
      );
    const ids = [];
    for (let page = 1; page <= 6; page++)
      ids.push(
        ...(
          await readAcademyStudy({ labId: id, page }, database)
        ).attempts.items.map((a) => a.id),
      );
    expect(ids).toHaveLength(103);
    expect(new Set(ids).size).toBe(103);
    expect(
      (await readAcademyStudy({ labId: id, historyPage: 2 }, database)).history
        .items,
    ).toHaveLength(3);
    const choices = await academyStudyOptions(
      { labId: id, kind: "notes", page: 6 },
      database,
      now,
    );
    expect(choices.items).toHaveLength(3);
    expect(JSON.stringify(choices)).not.toContain("NOT_RETURNED");
    expect(
      (
        await academyStudyOptions(
          { labId: id, kind: "sessions", page: 6 },
          database,
          now,
        )
      ).items,
    ).toHaveLength(3);
    expect(
      (
        await academyStudyOptions(
          { labId: id, kind: "notes", query: "%" },
          database,
          now,
        )
      ).items,
    ).toHaveLength(0);
  } finally {
    client.close();
  }
});
it("refuses per-lab attempt and journal revision caps without deleting historical records", async () => {
  const { client, database, id } = await fixture();
  try {
    for (let i = 0; i < 200; i++)
      await updateAcademyStudy(attempt(id), database, now);
    await expect(
      updateAcademyStudy(attempt(id), database, now),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      (await readAcademyStudy({ labId: id }, database)).attempts.total,
    ).toBe(200);
    await updateAcademyStudy(journal(id), database, now);
    await database
      .update(schema.academyJournals)
      .set({ revision: 500 })
      .where(eq(schema.academyJournals.labId, id));
    await expect(
      updateAcademyStudy({ ...journal(id), revision: 500 }, database, now),
    ).rejects.toMatchObject({ status: 429 });
  } finally {
    client.close();
  }
});

it("keeps completed review receipts at the per-lab cap and refuses malformed stored documents without rewriting them", async () => {
  const { client, database, id } = await fixture();
  try {
    await updateAcademyStudy(journal(id), database, now);
    for (let i = 0; i < 200; i++) {
      const result = await updateAcademyStudy(review(id), database, now);
      if (!result.reviewId) throw Error("Missing review");
      await database
        .update(schema.scheduledReviews)
        .set({ completedAt: now.toISOString() })
        .where(eq(schema.scheduledReviews.id, result.reviewId));
    }
    await expect(
      updateAcademyStudy(review(id), database, now),
    ).rejects.toMatchObject({ status: 429 });
    expect(
      (await readAcademyStudy({ labId: id, reviewPage: 10 }, database)).reviews
        .items,
    ).toHaveLength(20);
    expect(await database.select().from(schema.scheduledReviews)).toHaveLength(
      200,
    );
    await database
      .update(schema.academyJournals)
      .set({ document: '{"unexpected":true}' })
      .where(eq(schema.academyJournals.labId, id));
    await expect(
      readAcademyStudy({ labId: id }, database),
    ).rejects.toMatchObject({ status: 503 });
    expect(
      await database.select().from(schema.academyJournalVersions),
    ).toHaveLength(1);
  } finally {
    client.close();
  }
});
