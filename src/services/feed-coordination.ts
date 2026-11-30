import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import type { db } from "../db";
import { feedRefreshState } from "../db/schema";

export const FEED_LEASE_MS = 120000;
export class FeedLeaseLost extends Error {
  constructor() {
    super("Feed refresh lease expired or replaced");
  }
}
type Writer = Pick<typeof db, "update">;
export async function claimFeedRefresh(database: Writer, now: Date) {
  const owner = randomUUID();
  const claimed = await database
    .update(feedRefreshState)
    .set({
      owner,
      expiresAt: new Date(now.getTime() + FEED_LEASE_MS).toISOString(),
    })
    .where(
      and(
        eq(feedRefreshState.id, "local"),
        or(
          isNull(feedRefreshState.owner),
          lte(feedRefreshState.expiresAt, now.toISOString()),
        ),
      ),
    )
    .returning({ owner: feedRefreshState.owner });
  return claimed.length ? owner : undefined;
}
export async function renewFeedRefresh(
  database: Writer,
  owner: string,
  now: Date,
) {
  const claimed = await database
    .update(feedRefreshState)
    .set({
      expiresAt: new Date(now.getTime() + FEED_LEASE_MS).toISOString(),
    })
    .where(
      and(
        eq(feedRefreshState.id, "local"),
        eq(feedRefreshState.owner, owner),
        gt(feedRefreshState.expiresAt, now.toISOString()),
      ),
    )
    .returning({ owner: feedRefreshState.owner });
  if (!claimed.length) throw new FeedLeaseLost();
}
export async function releaseFeedRefresh(database: Writer, owner: string) {
  await database
    .update(feedRefreshState)
    .set({ owner: null, expiresAt: null })
    .where(
      and(eq(feedRefreshState.id, "local"), eq(feedRefreshState.owner, owner)),
    );
}
