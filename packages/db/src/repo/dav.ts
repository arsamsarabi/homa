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

function scoped(s: DavScope): { table: typeof davChanges | typeof davTaskChanges; where: SQL } {
  return 'calendarId' in s
    ? { table: davChanges, where: eq(davChanges.calendarId, s.calendarId) }
    : { table: davTaskChanges, where: eq(davTaskChanges.userId, s.userId) };
}

/** uid → change number of the live objects (all, or only these UIDs). */
export async function davEtags(db: Executor, s: DavScope, uids?: readonly string[]): Promise<Map<string, number>> {
  if (uids?.length === 0) return new Map();
  const { table, where } = scoped(s);
  const rows = await db
    .select({ uid: table.uid, seq: table.seq })
    .from(table)
    .where(and(where, eq(table.deleted, false), uids ? inArray(table.uid, [...uids]) : undefined));
  return new Map(rows.map((r) => [r.uid, Number(r.seq)]));
}

/** The current change number of one object, live or deleted, locked for the caller's transaction. */
export async function lockDavEtag(db: Executor, s: DavScope, uid: string): Promise<number | null> {
  const { table, where } = scoped(s);
  const [row] = await db
    .select({ seq: table.seq, deleted: table.deleted })
    .from(table)
    .where(and(where, eq(table.uid, uid)))
    .for('update');
  return row && !row.deleted ? Number(row.seq) : null;
}

/** Objects changed or deleted after `since`. */
export async function davChangesSince(
  db: Executor,
  s: DavScope,
  since: number,
): Promise<{ uid: string; deleted: boolean; seq: number }[]> {
  const { table, where } = scoped(s);
  const rows = await db
    .select({ uid: table.uid, deleted: table.deleted, seq: table.seq })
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
