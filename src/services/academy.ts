import { and, desc, eq, isNull, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  academyLabs as labs,
  academyLabVersions as versions,
} from "../db/schema";
import { academyAction, academyQuery } from "../lib/academy";
export class AcademyError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
export async function listAcademy(input: unknown, database: typeof db = db) {
  const q = academyQuery.parse(input);
  const condition = and(
    q.query ? sql`instr(lower(${labs.title}),lower(${q.query}))>0` : undefined,
    q.topic ? eq(labs.topic, q.topic) : undefined,
    q.difficulty ? eq(labs.difficulty, q.difficulty) : undefined,
    q.status ? eq(labs.status, q.status) : undefined,
    q.archived === "active"
      ? isNull(labs.archivedAt)
      : q.archived === "archived"
        ? isNotNull(labs.archivedAt)
        : undefined,
  );
  return database.transaction(async (tx) => {
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(labs)
      .where(condition);
    const totalPages = Math.max(1, Math.ceil(count.total / 20)),
      page = Math.min(q.page, totalPages);
    const items = await tx
      .select()
      .from(labs)
      .where(condition)
      .orderBy(desc(labs.updatedAt), labs.id)
      .limit(20)
      .offset((page - 1) * 20);
    return { items, total: count.total, page, totalPages };
  });
}
export async function readAcademy(
  id: unknown,
  page: unknown = 1,
  database: typeof db = db,
) {
  const key = z.uuid().parse(id),
    requested = z.coerce.number().int().min(1).max(25).parse(page);
  return database.transaction(async (tx) => {
    const [lab] = await tx.select().from(labs).where(eq(labs.id, key));
    if (!lab) throw new AcademyError("Lab record no longer exists.", 404);
    const totalPages = Math.max(1, Math.ceil(lab.revision / 20)),
      current = Math.min(requested, totalPages);
    const history = await tx
      .select()
      .from(versions)
      .where(eq(versions.labId, key))
      .orderBy(desc(versions.revision))
      .limit(20)
      .offset((current - 1) * 20);
    return { lab, history, page: current, totalPages };
  });
}
export async function updateAcademy(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = academyAction.parse(input),
    timestamp = now.toISOString();
  return database.transaction(async (tx) => {
    const [current] = await tx.select().from(labs).where(eq(labs.id, value.id));
    if (value.action === "create" && current) {
      const [initial] = await tx
        .select()
        .from(versions)
        .where(and(eq(versions.labId, value.id), eq(versions.revision, 1)));
      if (
        initial &&
        (["title", "topic", "url", "difficulty", "status"] as const).every(
          (k) => initial[k] === value[k],
        )
      )
        return { id: current.id, revision: current.revision };
      throw new AcademyError(
        "This create identifier was already used. Your draft is preserved.",
      );
    }
    if (
      value.action !== "create" &&
      (!current || current.revision !== value.revision)
    )
      throw new AcademyError(
        "Lab changed in another view. Your draft is preserved; reload the latest record before editing.",
      );
    if (current && current.revision >= 500)
      throw new AcademyError(
        "Revision limit reached (500). History is preserved.",
        429,
      );
    if (value.action === "edit" && current!.archivedAt)
      throw new AcademyError("Restore this archived record before editing it.");
    if (
      (value.action === "archive" && current!.archivedAt) ||
      (value.action === "restore" && !current!.archivedAt)
    )
      throw new AcademyError("Archive state changed. Reload the record.");
    const [historyCount] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(versions);
    if (historyCount.total >= 10000)
      throw new AcademyError(
        "History limit reached (10,000 versions). No history was deleted.",
        429,
      );
    if (value.action === "create") {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(labs);
      if (count.total >= 1000)
        throw new AcademyError(
          "Lab limit reached (1,000 records including archived).",
          429,
        );
    }
    const fields =
      value.action === "create" || value.action === "edit"
        ? {
            title: value.title,
            topic: value.topic,
            url: value.url,
            difficulty: value.difficulty,
            status: value.status,
          }
        : {};
    const row = {
      ...current,
      ...fields,
      id: value.id,
      revision: (current?.revision ?? 0) + 1,
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archivedAt:
        value.action === "archive"
          ? timestamp
          : value.action === "restore"
            ? null
            : (current?.archivedAt ?? null),
    } as typeof labs.$inferSelect;
    if (value.action === "create") await tx.insert(labs).values(row);
    else
      await tx
        .update(labs)
        .set(row)
        .where(and(eq(labs.id, value.id), eq(labs.revision, value.revision)));
    const { id, ...snapshot } = row;
    await tx.insert(versions).values({ labId: id, ...snapshot });
    return { id, revision: row.revision };
  });
}
