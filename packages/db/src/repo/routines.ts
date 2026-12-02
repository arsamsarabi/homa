// Routines and their runs (8a), always filtered by the routine's owner where a user asks.
import { and, asc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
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
 * Open runs whose event is gone count as skipped (spec: deleting a run's event skips it). Every run
 * is created with its event, so an open run without one only comes from a delete, by any path.
 */
export async function skipOrphanRuns(db: Executor, now: Date = new Date()): Promise<void> {
  await db
    .update(routineRuns)
    .set({ status: 'skipped', checkedAt: now })
    .where(and(isNull(routineRuns.eventId), eq(routineRuns.status, 'open')));
}
