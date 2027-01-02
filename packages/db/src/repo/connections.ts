// Connections to external calendars. User-facing reads and deletes filter by owner; the sync
// worker reads and claims by id.
import { and, asc, eq, isNull, lt, not, or, type SQL, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { type ConnectionProvider, type ConnectionStatus, connections } from '../schema';
import { liveRow } from './billing';

export type ConnectionRow = typeof connections.$inferSelect;

export async function insertConnection(
  db: Executor,
  values: { id: string; ownerUserId: string; provider: ConnectionProvider; credentials: string; label?: string },
): Promise<ConnectionRow> {
  const [row] = await db.insert(connections).values(values).returning();
  if (!row) throw new Error('insert into connections returned no row');
  return row;
}

export const listConnections = (db: Executor, ownerUserId: string): Promise<ConnectionRow[]> =>
  db
    .select()
    .from(connections)
    .where(eq(connections.ownerUserId, ownerUserId))
    .orderBy(asc(connections.createdAt), asc(connections.id));

export async function findOwnedConnection(
  db: Executor,
  ownerUserId: string,
  id: string,
): Promise<ConnectionRow | undefined> {
  const [row] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.id, id), eq(connections.ownerUserId, ownerUserId)));
  return row;
}

/** Deletes the connection; its calendars and their events cascade. False if it isn't the owner's. */
export async function deleteConnection(db: Executor, ownerUserId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(connections)
    .where(and(eq(connections.id, id), eq(connections.ownerUserId, ownerUserId)))
    .returning({ id: connections.id });
  return rows.length > 0;
}

export async function countConnections(db: Executor): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(connections);
  return row?.n ?? 0;
}

/**
 * Marks the connection as syncing, unless another sync holds it (claimed after `staleBefore`).
 * Returns the row when this caller got it, so two syncs of one connection never run at once.
 */
export async function claimConnection(
  db: Executor,
  id: string,
  staleBefore: Date,
  { pushOnly = false }: { pushOnly?: boolean } = {},
): Promise<ConnectionRow | undefined> {
  const [row] = await db
    .update(connections)
    // A push-only claim (the outbox) leaves the status alone and is released with releaseConnection.
    .set(pushOnly ? { syncStartedAt: sql`now()` } : { status: 'syncing', syncStartedAt: sql`now()` })
    .where(
      and(eq(connections.id, id), or(isNull(connections.syncStartedAt), lt(connections.syncStartedAt, staleBefore))),
    )
    .returning();
  return row;
}

/** Records how a sync ended and releases the claim. */
export async function finishSync(
  db: Executor,
  id: string,
  result: { status: Extract<ConnectionStatus, 'ok' | 'error'>; lastError: string | null; lastSyncedAt: Date },
): Promise<void> {
  await db
    .update(connections)
    .set({ ...result, syncStartedAt: null })
    .where(eq(connections.id, id));
}

/** Account connections past a free owner's allowance, newest first (family members are covered). */
const overPlan = (allowed: number): SQL => sql`${connections.id} in (
  select r.id from (
    select id, owner_user_id, row_number() over (partition by owner_user_id order by created_at, id) as rn
    from connections where provider <> 'ics'
  ) r
  where r.rn > ${allowed}
    and not exists (select 1 from subscriptions where subscriptions.user_id = r.owner_user_id and ${liveRow})
    and not exists (
      select 1 from family_members f join subscriptions on subscriptions.user_id = f.owner_id
      where f.member_id = r.owner_user_id and subscriptions.tier = 'family' and ${liveRow})
)`;

/** Ids of connections last synced before `before` (or never), oldest first, that no sync holds. */
export const listDueConnections = (
  db: Executor,
  before: Date,
  limit: number,
  /** With billing on, how many accounts a free owner keeps; the rest are skipped. */
  freeAccounts?: number,
): Promise<{ id: string }[]> =>
  db
    .select({ id: connections.id })
    .from(connections)
    .where(
      and(
        isNull(connections.syncStartedAt),
        or(isNull(connections.lastSyncedAt), lt(connections.lastSyncedAt, before)),
        freeAccounts === undefined ? undefined : not(overPlan(freeAccounts)),
      ),
    )
    .orderBy(sql`${connections.lastSyncedAt} asc nulls first`)
    .limit(limit);

export async function findConnectionOwner(db: Executor, id: string): Promise<string | undefined> {
  const [row] = await db.select({ owner: connections.ownerUserId }).from(connections).where(eq(connections.id, id));
  return row?.owner;
}

/** Releases a push-only claim without touching the status or the last sync time. */
export async function releaseConnection(db: Executor, id: string): Promise<void> {
  await db.update(connections).set({ syncStartedAt: null }).where(eq(connections.id, id));
}

/** Records something the user should see on the connection (replacing an earlier notice). */
export async function setConnectionNotice(db: Executor, id: string, notice: string): Promise<void> {
  await db.update(connections).set({ notice, noticeAt: sql`now()` }).where(eq(connections.id, id));
}

/** Clears the notice. False if the connection isn't the owner's. */
export async function clearConnectionNotice(db: Executor, ownerUserId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(connections)
    .set({ notice: null, noticeAt: null })
    .where(and(eq(connections.id, id), eq(connections.ownerUserId, ownerUserId)))
    .returning({ id: connections.id });
  return rows.length > 0;
}

/** Replaces the stored (encrypted) credentials. */
export async function updateConnectionCredentials(db: Executor, id: string, credentials: string): Promise<void> {
  await db.update(connections).set({ credentials }).where(eq(connections.id, id));
}
