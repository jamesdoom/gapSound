import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db";
import {
  epssRecords,
  epssLookupState,
  cveRecords,
  vulnerabilities,
} from "../db/schema";
import {
  epssAction,
  epssSourceUrl,
  epssView,
  normalizeEpss,
} from "../lib/epss";
import { fetchPublicFeed, SourceHttpError } from "../lib/feed-network";
import { failureSchedule } from "../lib/feed-retry";
const DAY = 86400000,
  HOUR = 3600000;
export class EpssError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
export async function fetchEpss(id: string) {
  const url = epssSourceUrl(id);
  return JSON.parse(
    await fetchPublicFeed(url, [url], 15000, 128 * 1024),
  ) as unknown;
}
export async function lookupEpss(
  input: unknown,
  database: typeof db = db,
  fetcher: (id: string) => Promise<unknown> = fetchEpss,
  clock = () => new Date(),
) {
  const value = epssAction.parse(input),
    now = clock(),
    owner = crypto.randomUUID();
  const claim = await database.transaction(async (tx) => {
    const [record] = await tx
      .select()
      .from(epssRecords)
      .where(eq(epssRecords.id, value.id));
    const known = await tx
      .select({ id: vulnerabilities.id })
      .from(vulnerabilities)
      .where(eq(vulnerabilities.id, value.id))
      .limit(1);
    const cve = await tx
      .select({ id: cveRecords.id })
      .from(cveRecords)
      .where(and(eq(cveRecords.id, value.id), isNotNull(cveRecords.snapshot)))
      .limit(1);
    if (!known.length && !cve.length)
      throw new EpssError(
        "Store a CVE Program record or CISA KEV entry before looking up EPSS.",
        400,
      );
    const view = epssView(record ?? null, now);
    if (
      !value.refresh &&
      view?.retrievedAt &&
      now.getTime() - Date.parse(view.retrievedAt) < DAY
    )
      return { cached: true, prior: record };
    if (
      record?.nextAttemptAt &&
      Date.parse(record.nextAttemptAt) > now.getTime()
    )
      throw new EpssError(
        "EPSS lookup cooldown. Retry after " +
          record.nextAttemptAt +
          ". Stored data remains available.",
        429,
      );
    const [state] = await tx
      .select()
      .from(epssLookupState)
      .where(eq(epssLookupState.id, "local"));
    if (!state)
      throw new EpssError(
        "EPSS coordination state is unavailable. Run npm run db:migrate and retry.",
        503,
      );
    if (
      (state?.owner &&
        state.expiresAt &&
        Date.parse(state.expiresAt) > now.getTime()) ||
      (state?.nextAttemptAt && Date.parse(state.nextAttemptAt) > now.getTime())
    )
      throw new EpssError(
        "EPSS provider cooldown or lookup in progress. Retry after " +
          (state.expiresAt && Date.parse(state.expiresAt) > now.getTime()
            ? state.expiresAt
            : state.nextAttemptAt) +
          ".",
        429,
      );
    if (!record) {
      const [count] = await tx
        .select({ total: sql<number>`count(*)` })
        .from(epssRecords);
      if (count.total >= 10000)
        throw new EpssError(
          "Local EPSS lookup limit reached (10,000 identifiers).",
        );
    }
    await tx
      .insert(epssRecords)
      .values({
        id: value.id,
        lastAttempt: now.toISOString(),
        nextAttemptAt: new Date(now.getTime() + HOUR).toISOString(),
        outcome: "pending",
      })
      .onConflictDoUpdate({
        target: epssRecords.id,
        set: {
          lastAttempt: now.toISOString(),
          nextAttemptAt: new Date(now.getTime() + HOUR).toISOString(),
          outcome: "pending",
          error: null,
        },
      });
    const lease = {
      owner,
      expiresAt: new Date(now.getTime() + 30000).toISOString(),
      nextAttemptAt: new Date(now.getTime() + 6000).toISOString(),
    };
    await tx
      .update(epssLookupState)
      .set(lease)
      .where(eq(epssLookupState.id, "local"));
    return {
      cached: false,
      prior: record,
      failures: state?.consecutiveFailures ?? 0,
    };
  });
  if (claim.cached)
    return {
      outcome: "cached",
      message:
        "Using stored EPSS data fetched within 24 hours. Check its score date and availability status.",
    };
  let result: ReturnType<typeof normalizeEpss> = null,
    problem: unknown;
  try {
    result = normalizeEpss(await fetcher(value.id), value.id, clock());
    if (
      result &&
      claim.prior?.scoreDate &&
      result.scoreDate < claim.prior.scoreDate
    )
      throw Error("Regressing score date");
  } catch (error) {
    problem = error;
    result = null;
  }
  const finished = clock();
  return database.transaction(async (tx) => {
    const [state] = await tx
      .select()
      .from(epssLookupState)
      .where(eq(epssLookupState.id, "local"));
    if (
      state?.owner !== owner ||
      !state.expiresAt ||
      Date.parse(state.expiresAt) <= clock().getTime()
    )
      throw new EpssError(
        "EPSS lookup ownership expired or changed. Reload stored data; this response was not applied.",
      );
    const unavailable = !problem && !result;
    const outcome = problem ? "error" : unavailable ? "unavailable" : "ok";
    const message = problem
      ? "EPSS lookup unavailable or response could not be validated. Last-good data was preserved."
      : unavailable
        ? "FIRST returned no EPSS score for this identifier. Missing data is unknown, not zero; last-good data was preserved."
        : "FIRST EPSS score stored. Review its score date and retrieval time.";
    const schedule = problem
      ? failureSchedule(
          claim.failures ?? 0,
          finished.getTime(),
          problem instanceof SourceHttpError ? problem.retryAfter : undefined,
        )
      : {
          consecutiveFailures: 0,
          nextAttemptAt: new Date(finished.getTime() + 6000).toISOString(),
        };
    await tx
      .update(epssRecords)
      .set({
        ...(result
          ? {
              ...result,
              retrievedAt: finished.toISOString(),
              sourceUrl: epssSourceUrl(value.id),
            }
          : {}),
        outcome,
        error: outcome === "ok" ? null : message,
        nextAttemptAt: new Date(
          Math.max(
            finished.getTime() + (unavailable ? DAY : HOUR),
            problem ? Date.parse(schedule.nextAttemptAt) : 0,
          ),
        ).toISOString(),
      })
      .where(eq(epssRecords.id, value.id));
    await tx
      .update(epssLookupState)
      .set({ ...schedule, owner: null, expiresAt: null })
      .where(
        and(eq(epssLookupState.id, "local"), eq(epssLookupState.owner, owner)),
      );
    return { outcome, message };
  });
}
