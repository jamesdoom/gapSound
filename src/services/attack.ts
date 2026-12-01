import { createHash } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  attackCatalogState as state,
  attackEntries as entries,
  attackLinks as links,
  cveRecords,
  vulnerabilities,
  notes,
  threatlensAnalyses,
} from "../db/schema";
import {
  ATTACK_RELEASE,
  ATTACK_SOURCE,
  ATTACK_SHA256,
  attackQuery,
  attackTarget,
  attackLinkInput,
  attackId,
  attackUrl,
} from "../lib/attack";
import { cveId } from "../lib/cve-record";
import { publisherNotices } from "../lib/publisher-notices";
import { fetchPublicFeed, SourceHttpError } from "../lib/feed-network";
import { failureSchedule } from "../lib/feed-retry";
import { normalizeAttack } from "./attack-normalization";
export class AttackError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
export async function fetchAttack() {
  const text = await fetchPublicFeed(
    ATTACK_SOURCE,
    [ATTACK_SOURCE],
    60000,
    64 * 1024 * 1024,
  );
  if (createHash("sha256").update(text).digest("hex") !== ATTACK_SHA256)
    throw Error("ATT&CK release digest mismatch");
  return JSON.parse(text) as unknown;
}
export async function importAttack(
  database: typeof db = db,
  fetcher: () => Promise<unknown> = fetchAttack,
  clock = () => new Date(),
) {
  const now = clock(),
    owner = crypto.randomUUID();
  const failures = await database.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(state)
      .where(eq(state.id, "enterprise"));
    if (!current)
      throw new AttackError(
        "Run npm run db:migrate before importing the catalog.",
        503,
      );
    if (
      (current.owner &&
        current.expiresAt &&
        Date.parse(current.expiresAt) > now.getTime()) ||
      (current.nextAttemptAt &&
        Date.parse(current.nextAttemptAt) > now.getTime())
    )
      throw new AttackError(
        "Catalog import cooldown or import in progress. Retry after " +
          (current.expiresAt && Date.parse(current.expiresAt) > now.getTime()
            ? current.expiresAt
            : current.nextAttemptAt) +
          ". Stored references are preserved.",
        429,
      );
    await tx
      .update(state)
      .set({
        owner,
        expiresAt: new Date(now.getTime() + 120000).toISOString(),
        lastAttempt: now.toISOString(),
        nextAttemptAt: new Date(now.getTime() + 86400000).toISOString(),
      })
      .where(eq(state.id, "enterprise"));
    return current.consecutiveFailures;
  });
  let result: ReturnType<typeof normalizeAttack> | undefined, problem: unknown;
  try {
    result = normalizeAttack(await fetcher());
  } catch (error) {
    problem = error;
  }
  return database.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(state)
      .where(eq(state.id, "enterprise"));
    if (
      current?.owner !== owner ||
      !current.expiresAt ||
      Date.parse(current.expiresAt) <= clock().getTime()
    )
      throw new AttackError(
        "Catalog import ownership expired. This response was not applied; stored data remains available.",
      );
    if (!result) {
      const schedule = failureSchedule(
        failures,
        clock().getTime(),
        problem instanceof SourceHttpError ? problem.retryAfter : undefined,
      );
      await tx
        .update(state)
        .set({
          ...schedule,
          nextAttemptAt: new Date(
            Math.max(
              now.getTime() + 86400000,
              Date.parse(schedule.nextAttemptAt),
            ),
          ).toISOString(),
          owner: null,
          expiresAt: null,
          error:
            "Catalog import unavailable or failed validation. Last-good references and research links were preserved.",
        })
        .where(eq(state.id, "enterprise"));
      return {
        outcome: "error",
        message:
          "Catalog import unavailable or failed validation. Last-good references and research links were preserved.",
      };
    }
    // Immutable pinned release: upsert without deleting references or user links.
    for (let offset = 0; offset < result.rows.length; offset += 20)
      for (const row of result.rows.slice(offset, offset + 20))
        await tx
          .insert(entries)
          .values(row)
          .onConflictDoUpdate({ target: entries.id, set: row });
    await tx
      .update(state)
      .set({
        release: ATTACK_RELEASE,
        sourceUrl: ATTACK_SOURCE,
        sha256: ATTACK_SHA256,
        bundleId: result.bundleId,
        modifiedAt: result.modifiedAt,
        importedAt: clock().toISOString(),
        total: result.rows.length,
        owner: null,
        expiresAt: null,
        error: null,
        consecutiveFailures: 0,
      })
      .where(eq(state.id, "enterprise"));
    return {
      outcome: "ok",
      message: `Enterprise ATT&CK ${ATTACK_RELEASE} stored locally (${result.rows.length} references). No research mappings were inferred.`,
    };
  });
}
const stringList = z.array(z.string().max(100)).max(40);
function entryView(row: typeof entries.$inferSelect) {
  const id = attackId.parse(row.id);
  return {
    ...row,
    url: attackUrl(id),
    platforms: stringList.parse(JSON.parse(row.platforms)),
    tactics: stringList.parse(JSON.parse(row.tactics)),
  };
}
export async function listAttack(input: unknown, database: typeof db = db) {
  const options = attackQuery.parse(input);
  return database.transaction(async (tx) => {
    const condition = and(
      options.query
        ? sql`instr(lower(${entries.id} || ' ' || ${entries.name} || ' ' || ${entries.description}),lower(${options.query}))>0`
        : undefined,
      options.kind ? eq(entries.kind, options.kind) : undefined,
      options.tactic
        ? sql`exists(select 1 from json_each(${entries.tactics}) where value=${options.tactic})`
        : undefined,
      !options.inactive
        ? and(eq(entries.revoked, false), eq(entries.deprecated, false))
        : undefined,
    );
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(entries)
      .where(condition);
    const page = Math.min(
      options.page,
      Math.max(1, Math.ceil(count.total / 20)),
    );
    const items = await tx
      .select()
      .from(entries)
      .where(condition)
      .orderBy(asc(entries.id))
      .limit(20)
      .offset((page - 1) * 20);
    const tactics = await tx
      .select({ id: entries.id, name: entries.name })
      .from(entries)
      .where(eq(entries.kind, "tactic"))
      .orderBy(asc(entries.id))
      .limit(100);
    const [catalog] = await tx
      .select()
      .from(state)
      .where(eq(state.id, "enterprise"));
    return {
      items: items.map(entryView),
      tactics,
      catalog: catalog ? { ...catalog, owner: undefined } : null,
      page,
      total: count.total,
      totalPages: Math.max(1, Math.ceil(count.total / 20)),
      publisherNotices,
    };
  });
}
async function targetToken(
  input: unknown,
  database: Pick<typeof db, "select">,
) {
  const target = attackTarget.parse(input);
  let source: unknown;
  if (target.targetKind === "note") {
    z.uuid().parse(target.targetId);
    const [note] = await database
      .select({ revision: notes.revision })
      .from(notes)
      .where(eq(notes.id, target.targetId));
    if (!note) throw new AttackError("Research note no longer exists.", 404);
    source = { kind: "note", id: target.targetId, revision: note.revision };
  } else if (target.targetKind === "analysis") {
    z.uuid().parse(target.targetId);
    const [analysis] = await database
      .select({ revision: threatlensAnalyses.revision })
      .from(threatlensAnalyses)
      .where(eq(threatlensAnalyses.id, target.targetId));
    if (!analysis)
      throw new AttackError("Saved analysis no longer exists.", 404);
    source = {
      kind: "analysis",
      id: target.targetId,
      revision: analysis.revision,
    };
  } else {
    cveId.parse(target.targetId);
    const [cve] = await database
      .select({ snapshot: cveRecords.snapshot })
      .from(cveRecords)
      .where(eq(cveRecords.id, target.targetId));
    const [kev] = await database
      .select({
        vendor: vulnerabilities.vendor,
        product: vulnerabilities.product,
        name: vulnerabilities.name,
        description: vulnerabilities.description,
        action: vulnerabilities.action,
        addedAt: vulnerabilities.addedAt,
        dueDate: vulnerabilities.dueDate,
      })
      .from(vulnerabilities)
      .where(eq(vulnerabilities.id, target.targetId));
    if (!cve && !kev)
      throw new AttackError(
        "Store the CVE or KEV entry before linking research.",
        404,
      );
    source = {
      kind: "cve",
      id: target.targetId,
      snapshot: cve?.snapshot ?? null,
      kev: kev ?? null,
    };
  }
  return createHash("sha256").update(JSON.stringify(source)).digest("hex");
}
export async function listAttackLinks(
  input: unknown,
  database: typeof db = db,
) {
  const target = attackTarget.parse(input);
  return database.transaction(async (tx) => {
    const sourceToken = await targetToken(target, tx);
    const rows = await tx
      .select({ link: links, entry: entries })
      .from(links)
      .innerJoin(entries, eq(entries.id, links.attackId))
      .where(
        and(
          eq(links.targetKind, target.targetKind),
          eq(links.targetId, target.targetId),
        ),
      )
      .orderBy(asc(links.attackId))
      .limit(50);
    return {
      sourceToken,
      items: rows.map(({ link, entry }) => ({
        ...link,
        entry: entryView(entry),
        sourceChanged: link.sourceToken !== sourceToken,
      })),
      publisherNotices,
    };
  });
}
export async function saveAttackLink(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const value = attackLinkInput.parse(input);
  return database.transaction(async (tx) => {
    if ((await targetToken(value, tx)) !== value.sourceToken)
      throw new AttackError(
        "Research changed. Your mapping draft was preserved; reload references and review the current evidence.",
      );
    const [entry] = await tx
      .select()
      .from(entries)
      .where(eq(entries.id, value.attackId));
    if (!entry)
      throw new AttackError(
        "ATT&CK identifier is not in the stored Enterprise catalog.",
        400,
      );
    if (entry.revoked || entry.deprecated)
      throw new AttackError(
        "This ATT&CK reference is revoked or deprecated. Review its original source instead of adding a new assessment.",
      );
    const condition = and(
      eq(links.targetKind, value.targetKind),
      eq(links.targetId, value.targetId),
      eq(links.attackId, value.attackId),
    );
    const [prior] = await tx.select().from(links).where(condition);
    if ((prior?.revision ?? 0) !== value.revision)
      throw new AttackError(
        "Mapping changed in another view. Your draft is preserved; reload references before editing again.",
      );
    if (!prior) {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(links)
        .where(
          and(
            eq(links.targetKind, value.targetKind),
            eq(links.targetId, value.targetId),
          ),
        );
      const [all] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(links);
      if (count.total >= 50 || all.total >= 10000)
        throw new AttackError(
          "Research mapping limit reached (50 per target; 10,000 overall).",
        );
    }
    const row = {
      targetKind: value.targetKind,
      targetId: value.targetId,
      attackId: value.attackId,
      revision: value.revision + 1,
      assessment: value.assessment,
      rationale: value.rationale,
      sourceToken: value.sourceToken,
      release: entry.release,
      updatedAt: now.toISOString(),
    };
    if (prior)
      await tx
        .update(links)
        .set(row)
        .where(and(condition, eq(links.revision, value.revision)));
    else await tx.insert(links).values(row);
    return { ok: true };
  });
}
