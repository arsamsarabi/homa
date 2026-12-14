// Routines and their runs (8a), always filtered by the routine's owner where a user asks.
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import type { Executor } from '../client';
import { events, routineRuns, routines } from '../schema';

export type RoutineRow = typeof routines.$inferSelect;
export type RoutineValues = Omit<typeof routines.$inferInsert, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type RunRow = typeof routineRuns.$inferSelect;
export type RunStatus = RunRow['status'];

export const listRoutines = (db: Executor, userId: string): Promise<RoutineRow[]> =>
  db.select().from(routines).where(eq(routines.userId, userId)).orderBy(asc(routines.createdAt), asc(routines.id));

export async function findOwnedRoutine(db: Executor, userId: string, id: string): Promise<RoutineRow | undefined> {
  const [row] = await db
    .select()
    .from(routines)
    .where(and(eq(routines.id, id), eq(routines.userId, userId)));
  return row;
}

export async function insertRoutine(db: Executor, userId: string, values: RoutineValues): Promise<RoutineRow> {
  const [row] = await db
    .insert(routines)
    .values({ ...values, userId })
    .returning();
  if (!row) throw new Error('insert into routines returned no row');
  return row;
}

export async function updateOwnedRoutine(
  db: Executor,
  userId: string,
  id: string,
  values: Partial<RoutineValues>,
): Promise<RoutineRow | undefined> {
  const [row] = await db
    .update(routines)
    .set(values)
    .where(and(eq(routines.id, id), eq(routines.userId, userId)))
    .returning();
  return row;
}

/** Holds the routine until the transaction ends, so two placements of it run one after the other. */
export async function lockRoutine(tx: Executor, id: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
}

/** Deletes the routine and (by cascade) its runs; its events stay, unlinked. */
export async function deleteOwnedRoutine(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(routines)
    .where(and(eq(routines.id, id), eq(routines.userId, userId)))
    .returning({ id: routines.id });
  return rows.length > 0;
}

/** The routines' runs, oldest first, optionally only those starting in [from, to). */
export const listRuns = (
  db: Executor,
  routineIds: readonly string[],
  range?: { from?: Date; to?: Date },
): Promise<RunRow[]> =>
  routineIds.length
    ? db
        .select()
        .from(routineRuns)
        .where(
          and(
            inArray(routineRuns.routineId, [...routineIds]),
            range?.from ? gte(routineRuns.startsAt, range.from) : undefined,
            range?.to ? lt(routineRuns.startsAt, range.to) : undefined,
          ),
        )
        .orderBy(asc(routineRuns.startsAt), asc(routineRuns.id))
    : Promise.resolve([]);

/** The routine's open runs that start after `now`: what re-placing or deleting it removes. */
export const listOpenFutureRuns = (db: Executor, routineId: string, now: Date): Promise<RunRow[]> =>
  db
    .select()
    .from(routineRuns)
    .where(and(eq(routineRuns.routineId, routineId), eq(routineRuns.status, 'open'), gte(routineRuns.startsAt, now)));

export async function insertRun(
  db: Executor,
  values: { routineId: string; eventId: string; startsAt: Date; endsAt: Date },
): Promise<RunRow> {
  const [row] = await db.insert(routineRuns).values(values).returning();
  if (!row) throw new Error('insert into routine_runs returned no row');
  return row;
}

export async function deleteRuns(db: Executor, ids: readonly string[]): Promise<void> {
  if (ids.length) await db.delete(routineRuns).where(inArray(routineRuns.id, [...ids]));
}

/** The run, if its routine is the user's. */
export async function findOwnedRun(db: Executor, userId: string, id: string): Promise<RunRow | undefined> {
  const [row] = await db
    .select({ run: routineRuns })
    .from(routineRuns)
    .innerJoin(routines, eq(routines.id, routineRuns.routineId))
    .where(and(eq(routineRuns.id, id), eq(routines.userId, userId)));
  return row?.run;
}

export async function setRunStatus(
  db: Executor,
  id: string,
  status: RunStatus,
  checkedAt: Date | null,
): Promise<RunRow | undefined> {
  const [row] = await db.update(routineRuns).set({ status, checkedAt }).where(eq(routineRuns.id, id)).returning();
  return row;
}

/** Sets status and/or the completion note. Omitted keys stay as they are. */
export async function patchRun(
  db: Executor,
  id: string,
  values: { status?: RunStatus; checkedAt?: Date | null; completionNote?: string | null },
): Promise<RunRow | undefined> {
  const [row] = await db.update(routineRuns).set(values).where(eq(routineRuns.id, id)).returning();
  return row;
}

/** Runs of `userId`'s routines held by these events, by event id: what occurrences show the owner. */
export async function runsByEvent(
  db: Executor,
  userId: string,
  eventIds: readonly string[],
): Promise<Map<string, { id: string; routineId: string; status: RunStatus }>> {
  if (!eventIds.length) return new Map();
  const rows = await db
    .select({
      id: routineRuns.id,
      routineId: routineRuns.routineId,
      status: routineRuns.status,
      eventId: routineRuns.eventId,
    })
    .from(routineRuns)
    .innerJoin(routines, eq(routines.id, routineRuns.routineId))
    .where(and(eq(routines.userId, userId), inArray(routineRuns.eventId, [...eventIds])));
  return new Map(rows.flatMap(({ eventId, ...run }) => (eventId ? [[eventId, run]] : [])));
}

/**
 * Completion notes on the sessions these events hold. Anyone who can see the event's details
 * can read the note; free/busy strips it in the response mapper.
 */
export async function completionNotesByEvent(
  db: Executor,
  eventIds: readonly string[],
): Promise<Map<string, string | null>> {
  if (!eventIds.length) return new Map();
  const rows = await db
    .select({ eventId: routineRuns.eventId, completionNote: routineRuns.completionNote })
    .from(routineRuns)
    .where(inArray(routineRuns.eventId, [...eventIds]));
  return new Map(rows.flatMap(({ eventId, completionNote }) => (eventId ? [[eventId, completionNote]] : [])));
}

/**
 * Copies event times onto their runs where they differ: after an event in `calendarId` moved (one
 * event when `eventId` is given), in the app or by a sync pull.
 */
export async function syncRunTimes(db: Executor, calendarId: string, eventId?: string): Promise<void> {
  await db
    .update(routineRuns)
    .set({ startsAt: events.startAt, endsAt: events.endAt })
    .from(events)
    .where(
      and(
        eq(routineRuns.eventId, events.id),
        eq(events.calendarId, calendarId),
        eventId ? eq(events.id, eventId) : undefined,
        sql`(${routineRuns.startsAt}, ${routineRuns.endsAt}) is distinct from (${events.startAt}, ${events.endAt})`,
      ),
    );
}

/**
 * Open runs of `userId`'s routines whose event is gone count as skipped (spec: deleting a run's
 * event skips it). Every run is created with its event, so an open run without one only comes from
 * a delete, by any path: an event, a calendar or a connection.
 */
export async function skipOrphanRuns(db: Executor, userId: string, now: Date = new Date()): Promise<void> {
  await db
    .update(routineRuns)
    .set({ status: 'skipped', checkedAt: now })
    .where(
      and(
        isNull(routineRuns.eventId),
        eq(routineRuns.status, 'open'),
        inArray(
          routineRuns.routineId,
          db.select({ id: routines.id }).from(routines).where(eq(routines.userId, userId)),
        ),
      ),
    );
}

/**
 * Active routines (not paused or archived, with a calendar) the daily job hasn't placed on their
 * zone's current date, once it is past 03:00 there.
 */
export const listRoutinesToPlace = (
  db: Executor,
  now: Date,
): Promise<{ id: string; userId: string; today: string }[]> => {
  const local = sql`(${now.toISOString()}::timestamptz at time zone ${routines.tz})`;
  return db
    .select({ id: routines.id, userId: routines.userId, today: sql<string>`(${local})::date::text` })
    .from(routines)
    .where(
      and(
        isNull(routines.pausedAt),
        isNull(routines.archivedAt),
        isNotNull(routines.calendarId),
        sql`(${local})::time >= '03:00'`,
        sql`(${routines.lastPlacedOn} is null or ${routines.lastPlacedOn} < (${local})::date)`,
      ),
    );
};

export async function setLastPlaced(db: Executor, id: string, on: string): Promise<void> {
  await db.update(routines).set({ lastPlacedOn: on }).where(eq(routines.id, id));
}

export type RunToNudge = {
  id: string;
  eventId: string;
  startsAt: Date;
  endsAt: Date;
  userId: string;
  title: string;
};

/**
 * Locks open runs that ended in (since, now], weren't nudged yet and whose routine asks for nudges
 * and isn't paused or archived. Others running the same sweep skip them.
 */
export async function claimRunsToNudge(db: Executor, now: Date, since: Date, limit: number): Promise<RunToNudge[]> {
  const rows = await db
    .select({
      id: routineRuns.id,
      eventId: routineRuns.eventId,
      startsAt: routineRuns.startsAt,
      endsAt: routineRuns.endsAt,
      userId: routines.userId,
      title: routines.title,
    })
    .from(routineRuns)
    .innerJoin(routines, eq(routines.id, routineRuns.routineId))
    .where(
      and(
        eq(routineRuns.status, 'open'),
        isNull(routineRuns.nudgedAt),
        isNotNull(routineRuns.eventId),
        lte(routineRuns.endsAt, now),
        gt(routineRuns.endsAt, since),
        eq(routines.nudge, true),
        isNull(routines.pausedAt),
        isNull(routines.archivedAt),
      ),
    )
    .orderBy(asc(routineRuns.endsAt))
    .limit(limit)
    .for('update', { of: routineRuns, skipLocked: true });
  return rows.flatMap((r) => (r.eventId ? [{ ...r, eventId: r.eventId }] : []));
}

export async function setNudged(db: Executor, ids: readonly string[], now: Date): Promise<void> {
  if (ids.length)
    await db
      .update(routineRuns)
      .set({ nudgedAt: now })
      .where(inArray(routineRuns.id, [...ids]));
}

/** The run with its routine's owner and title: what a one-tap link answers. */
export async function findRunWithRoutine(
  db: Executor,
  id: string,
): Promise<(RunRow & { userId: string; title: string }) | undefined> {
  const [row] = await db
    .select({ run: routineRuns, userId: routines.userId, title: routines.title })
    .from(routineRuns)
    .innerJoin(routines, eq(routines.id, routineRuns.routineId))
    .where(eq(routineRuns.id, id));
  return row && { ...row.run, userId: row.userId, title: row.title };
}

/** Sets the status only while the run is still open (a one-tap link answers once). */
export async function answerOpenRun(db: Executor, id: string, status: 'done' | 'skipped', now: Date): Promise<boolean> {
  const rows = await db
    .update(routineRuns)
    .set({ status, checkedAt: now })
    .where(and(eq(routineRuns.id, id), eq(routineRuns.status, 'open')))
    .returning({ id: routineRuns.id });
  return rows.length > 0;
}
