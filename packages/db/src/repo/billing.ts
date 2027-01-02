// Subscriptions and family membership.
import { and, eq, gt, inArray, lte, or, type SQL, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { familyInvites, familyMembers, subscriptions, users } from '../schema';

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

/** Every row of a person's, ended ones included. */
export const listSubscriptions = (db: Executor, userId: string): Promise<SubscriptionRow[]> =>
  db.select().from(subscriptions).where(eq(subscriptions.userId, userId));

export async function findSubscription(
  db: Executor,
  source: SubscriptionRow['source'],
  externalId: string,
): Promise<SubscriptionRow | undefined> {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.source, source), eq(subscriptions.externalId, externalId)));
  return row;
}

export async function findBillingUser(
  db: Executor,
  id: string,
): Promise<{ name: string; email: string; emailVerified: boolean } | undefined> {
  const [row] = await db
    .select({ name: users.name, email: users.email, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, id));
  return row;
}

// --- Family ----------------------------------------------------------------------------------

export type FamilyInviteRow = typeof familyInvites.$inferSelect;

/** Makes concurrent changes to one family wait their turn (inside a transaction). */
export const lockFamily = async (db: Executor, ownerId: string): Promise<void> => {
  await db.select({ id: users.id }).from(users).where(eq(users.id, ownerId)).for('update');
};

export const listFamilyMembers = (
  db: Executor,
  ownerId: string,
): Promise<{ id: string; name: string; email: string }[]> =>
  db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(familyMembers)
    .innerJoin(users, eq(users.id, familyMembers.memberId))
    .where(eq(familyMembers.ownerId, ownerId))
    .orderBy(familyMembers.joinedAt);

/** Invites still open at `now`. */
export const listFamilyInvites = (db: Executor, ownerId: string, now: Date): Promise<FamilyInviteRow[]> =>
  db
    .select()
    .from(familyInvites)
    .where(and(eq(familyInvites.ownerId, ownerId), gt(familyInvites.expiresAt, now)))
    .orderBy(familyInvites.expiresAt);

/** Replaces any earlier invite to the same address, and drops the owner's expired ones. */
export async function putFamilyInvite(
  db: Executor,
  v: { ownerId: string; email: string; tokenHash: string; expiresAt: Date },
  now: Date,
): Promise<FamilyInviteRow> {
  await db
    .delete(familyInvites)
    .where(
      and(
        eq(familyInvites.ownerId, v.ownerId),
        or(eq(familyInvites.email, v.email), lte(familyInvites.expiresAt, now)),
      ),
    );
  const [row] = await db.insert(familyInvites).values(v).returning();
  if (!row) throw new Error('insert into family_invites returned no row');
  return row;
}

export async function findFamilyInvite(
  db: Executor,
  tokenHash: string,
  now: Date,
): Promise<FamilyInviteRow | undefined> {
  const [row] = await db
    .select()
    .from(familyInvites)
    .where(and(eq(familyInvites.tokenHash, tokenHash), gt(familyInvites.expiresAt, now)));
  return row;
}

/** True if this owner had that invite. */
export async function deleteFamilyInvite(db: Executor, ownerId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(familyInvites)
    .where(and(eq(familyInvites.id, id), eq(familyInvites.ownerId, ownerId)))
    .returning({ id: familyInvites.id });
  return rows.length > 0;
}

export const addFamilyMember = async (db: Executor, ownerId: string, memberId: string): Promise<void> => {
  await db.insert(familyMembers).values({ ownerId, memberId });
};

/** Removes a membership the caller is on one side of. */
export async function removeFamilyMember(db: Executor, callerId: string, memberId: string): Promise<boolean> {
  const rows = await db
    .delete(familyMembers)
    .where(
      and(
        eq(familyMembers.memberId, memberId),
        or(eq(familyMembers.ownerId, callerId), eq(familyMembers.memberId, callerId)),
      ),
    )
    .returning({ id: familyMembers.memberId });
  return rows.length > 0;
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
