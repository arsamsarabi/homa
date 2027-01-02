// Subscriptions and family membership.
import { and, eq, inArray, lte, type SQL, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { familyMembers, subscriptions } from '../schema';

export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type SubscriptionValues = typeof subscriptions.$inferInsert;
export const GRACE_DAYS = 3;

/** Rows that still give access: not ended, and inside the paid period plus the grace. */
export const liveRow: SQL = sql`${subscriptions.status} <> 'ended' and (${subscriptions.currentPeriodEnd} is null
  or ${subscriptions.currentPeriodEnd} > now() - make_interval(days => ${GRACE_DAYS}))`;

export const listLive = (db: Executor, userIds: string[]): Promise<SubscriptionRow[]> =>
  db
    .select()
    .from(subscriptions)
    .where(and(inArray(subscriptions.userId, userIds), liveRow));

export async function familyOwnerOf(db: Executor, memberId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ ownerId: familyMembers.ownerId })
    .from(familyMembers)
    .where(eq(familyMembers.memberId, memberId));
  return row?.ownerId;
}

/** Ends a stored subscription if there is one. */
export async function endSubscription(
  db: Executor,
  source: SubscriptionRow['source'],
  externalId: string,
  at: Date,
): Promise<void> {
  await db
    .update(subscriptions)
    .set({ status: 'ended', occurredAt: at })
    .where(
      and(
        eq(subscriptions.source, source),
        eq(subscriptions.externalId, externalId),
        lte(subscriptions.occurredAt, at),
      ),
    );
}

/** Insert or update, ignoring an event older than the stored one. */
export async function upsertSubscription(db: Executor, v: SubscriptionValues): Promise<void> {
  await db
    .insert(subscriptions)
    .values(v)
    .onConflictDoUpdate({
      target: [subscriptions.source, subscriptions.externalId],
      set: v,
      setWhere: lte(subscriptions.occurredAt, v.occurredAt),
    });
}
