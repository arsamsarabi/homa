// CalDAV (9d): who signs in, the calendars served, ETags (an object's change number), changes
// after a sync-token, and which events fall in a time range. The change log is written by triggers.
import { and, asc, eq, gt, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { calendars, davChanges, davTaskChanges, events, users } from '../schema';

export type DavLogin = { id: string; name: string; email: string; banned: boolean; davTasks: boolean };

/** The account whose email (any case) or username is `login`. */
export async function findDavLogin(db: Executor, login: string): Promise<DavLogin | undefined> {
  const name = login.trim().toLowerCase();
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, banned: users.banned, davTasks: users.davTasks })
    .from(users)
    .where(or(sql`lower(${users.email}) = ${name}`, eq(users.username, name)))
    .limit(1);
  return row;
}

export type DavCalendarRow = { id: string; name: string; color: string; readOnly: boolean; ctag: number };

/** The person's native calendars (never synced or shared ones), with their highest change number. */
export const listDavCalendars = (db: Executor, ownerUserId: string): Promise<DavCalendarRow[]> =>
  db
    .select({
      id: calendars.id,
      name: calendars.name,
      color: calendars.color,
      readOnly: calendars.readOnly,
      ctag: sql<number>`coalesce((select max(${davChanges.seq}) from ${davChanges} where ${davChanges.calendarId} = ${calendars.id}), 0)::float8`,
    })
    .from(calendars)
    .where(and(eq(calendars.ownerUserId, ownerUserId), isNull(calendars.connectionId)))
    .orderBy(asc(calendars.createdAt));

/** The tasks collection's highest change number. */
export async function davTasksCtag(db: Executor, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`coalesce(max(${davTaskChanges.seq}), 0)::float8` })
    .from(davTaskChanges)
    .where(eq(davTaskChanges.userId, userId));
  return row?.n ?? 0;
}

/** A collection: a calendar's events, or a person's tasks. */
export type DavScope = { calendarId: string } | { userId: string };

function scoped(s: DavScope): { table: typeof davChanges | typeof davTaskChanges; where: SQL; lockKey: string } {
  return 'calendarId' in s
    ? { table: davChanges, where: eq(davChanges.calendarId, s.calendarId), lockKey: `dav:${s.calendarId}` }
    : { table: davTaskChanges, where: eq(davTaskChanges.userId, s.userId), lockKey: `dav-tasks:${s.userId}` };
}

/** An object's name in its URL (`<name>.ics`): the one a client chose, else the UID. */
const nameOf = (table: typeof davChanges | typeof davTaskChanges): SQL<string> =>
  sql<string>`coalesce(${table.name}, ${table.uid})`;

/** uid → change number and URL name of the live objects (all, or only these UIDs). */
export async function davEtags(
  db: Executor,
  s: DavScope,
  uids?: readonly string[],
): Promise<Map<string, { seq: number; name: string }>> {
  if (uids?.length === 0) return new Map();
  const { table, where } = scoped(s);
  const rows = await db
    .select({ uid: table.uid, seq: table.seq, name: nameOf(table) })
    .from(table)
    .where(and(where, eq(table.deleted, false), uids ? inArray(table.uid, [...uids]) : undefined));
  return new Map(rows.map((r) => [r.uid, { seq: Number(r.seq), name: r.name }]));
}

/** URL name → UID of the live objects with these names. */
export async function davUidsByName(db: Executor, s: DavScope, names: readonly string[]): Promise<Map<string, string>> {
  if (names.length === 0) return new Map();
  const { table, where } = scoped(s);
  const rows = await db
    .select({ uid: table.uid, name: nameOf(table) })
    .from(table)
    .where(and(where, eq(table.deleted, false), inArray(nameOf(table), [...names])));
  return new Map(rows.map((r) => [r.name, r.uid]));
}

/**
 * Locks the collection for the caller's transaction (the lock the change-log triggers take, so
 * writes to one collection run one at a time), then finds the live object named `name`.
 */
export async function lockDavObject(
  tx: Executor,
  s: DavScope,
  name: string,
): Promise<{ uid: string; seq: number } | undefined> {
  const { table, where, lockKey } = scoped(s);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);
  const [row] = await tx
    .select({ uid: table.uid, seq: table.seq })
    .from(table)
    .where(and(where, eq(table.deleted, false), sql`${nameOf(table)} = ${name}`))
    .limit(1);
  return row && { uid: row.uid, seq: Number(row.seq) };
}

/**
 * Gives a new object (by UID) its URL name, before it's written: drops deleted objects that had the
 * name, and adds or renames the UID's row as a tombstone that the write's trigger then revives.
 * Call with the collection locked (lockDavObject).
 */
export async function nameDavObject(tx: Executor, s: DavScope, uid: string, name: string): Promise<void> {
  const { table, where } = scoped(s);
  await tx
    .delete(table)
    .where(and(where, eq(table.deleted, true), sql`${nameOf(table)} = ${name}`, sql`${table.uid} <> ${uid}`));
  const values = { uid, name: name === uid ? null : name, deleted: true };
  if ('calendarId' in s)
    await tx
      .insert(davChanges)
      .values({ ...values, calendarId: s.calendarId })
      .onConflictDoUpdate({ target: [davChanges.calendarId, davChanges.uid], set: { name: values.name } });
  else
    await tx
      .insert(davTaskChanges)
      .values({ ...values, userId: s.userId })
      .onConflictDoUpdate({ target: [davTaskChanges.userId, davTaskChanges.uid], set: { name: values.name } });
}

/** Objects changed or deleted after `since`, by URL name. */
export async function davChangesSince(
  db: Executor,
  s: DavScope,
  since: number,
): Promise<{ name: string; deleted: boolean; seq: number }[]> {
  const { table, where } = scoped(s);
  const rows = await db
    .select({ name: nameOf(table), deleted: table.deleted, seq: table.seq })
    .from(table)
    .where(and(where, gt(table.seq, since)))
    .orderBy(asc(table.seq));
  return rows.map((r) => ({ ...r, seq: Number(r.seq) }));
}

/**
 * UIDs of the calendar's events with an occurrence in [from, to). Series not cached that far (past
 * expanded_until) are included: a few extra objects beat a missing one.
 */
export async function davEventUidsInRange(
  db: Executor,
  calendarId: string,
  from: Date | null,
  to: Date | null,
): Promise<string[]> {
  const range = `[${from?.toISOString() ?? '-infinity'},${to?.toISOString() ?? 'infinity'})`;
  const rows = await db
    .select({ uid: events.uid })
    .from(events)
    .where(
      and(
        eq(events.calendarId, calendarId),
        or(
          sql`exists (select 1 from event_instances i where i.event_id = ${events.id} and i.during && ${range}::tstzrange)`,
          and(
            sql`${events.rrule} is not null`,
            to ? sql`(${events.expandedUntil} is null or ${events.expandedUntil} < ${to})` : undefined,
          ),
        ),
      ),
    );
  return rows.map((r) => r.uid);
}

/** The calendar's events with these UIDs. */
export const listEventsByUid = (
  db: Executor,
  calendarId: string,
  uids: readonly string[],
): Promise<(typeof events.$inferSelect)[]> =>
  uids.length
    ? db
        .select()
        .from(events)
        .where(and(eq(events.calendarId, calendarId), inArray(events.uid, [...uids])))
    : Promise.resolve([]);
