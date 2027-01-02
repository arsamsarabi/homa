// Routines for one user (8a): create, change, pause, archive, re-place and delete, with each
// routine's stats; and ticking runs done or skipped. Runs are placed by ./placing.
// See docs/design/phase-8a-routines.md ("The routine", "Placing runs", "API").

import {
  NotFoundError,
  type RoutineStats,
  type RunStatus,
  routineStats,
  TIME_OF_DAY_WINDOWS,
  ValidationError,
  weekOf,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import { activeIds, requireRoom } from '@/billing';
import { requireEditCalendar } from '@/calendar/calendars-service';
import { deleteEvent, setEventReminders, updateEvent } from '@/calendar/events-service';
import { placeRoutine, toRun, weekStartOf } from './placing';

export type RoutineFields = Omit<repo.RoutineValues, 'pausedAt' | 'archivedAt'>;
/** Without `tz` the user's home zone is used. */
export type RoutineInput = Pick<RoutineFields, 'title' | 'durationMinutes' | 'perWeek'> & {
  calendarId: string;
} & Partial<RoutineFields>;
export type RoutinePatch = Partial<RoutineFields> & { paused?: boolean; archived?: boolean };

export type RoutineView = repo.RoutineRow & {
  stats: RoutineStats;
  /** The next open run that hasn't ended. */
  nextRun: repo.RunRow | null;
  /** Over the plan's allowance: no new sessions are placed. */
  overLimit: boolean;
  /** Runs this week is short of its target: "Couldn't fit 1 run this week". */
  unplacedThisWeek: number;
};

/** Windows are only kept for a custom time of day. */
const normalized = <T extends Partial<RoutineFields>>(f: T): T =>
  f.timeOfDay && f.timeOfDay !== 'custom' ? { ...f, windowFrom: null, windowTo: null } : f;

/** Checks the rules a routine must meet; `calendar` also checks its calendar (on create, or when it changes). */
async function check(db: Executor, userId: string, r: RoutineFields, calendar: boolean): Promise<void> {
  const from = r.windowFrom ?? -1;
  const to = r.windowTo ?? -1;
  const window: readonly [number, number] | null =
    r.timeOfDay !== 'custom'
      ? TIME_OF_DAY_WINDOWS[r.timeOfDay ?? 'any']
      : from >= 0 && to <= 1440 && from < to
        ? [from, to]
        : null;
  if (!window) throw new ValidationError('A custom time needs a start before its end');
  if (window[1] - window[0] < r.durationMinutes) throw new ValidationError('A session is longer than its time of day');
  if (calendar) {
    if (!r.calendarId) throw new ValidationError('Unknown calendar');
    // Sessions are the owner's own time: never in someone else's calendar, even one shared at edit.
    const cal = await requireEditCalendar(db, userId, r.calendarId);
    if (cal.ownerUserId !== userId) throw new ValidationError('Pick one of your own calendars');
  }
  const people = [...new Set(r.participants ?? [])];
  const found = await repo.existingUserIds(db, people);
  if (people.some((id) => !found.has(id))) throw new ValidationError('Unknown person');
}

/** Routines with their stats, next run and gap this week, from one runs query. */
async function views(
  db: Executor,
  userId: string,
  rows: readonly repo.RoutineRow[],
  now: Date,
): Promise<RoutineView[]> {
  // shortcut: reads every run of these routines for the all-time best streak; page by date if lists grow large.
  const runs = await repo.listRuns(
    db,
    rows.map((r) => r.id),
  );
  const weekStartDay = await weekStartOf(db, userId);
  const live = (await repo.listRoutines(db, userId)).filter((r) => !r.pausedAt && !r.archivedAt);
  const active = await activeIds(db, userId, 'routines', live);
  return rows.map((r) => {
    const own = runs.filter((x) => x.routineId === r.id);
    const thisWeek = weekOf(now, weekStartDay, r.tz);
    const inThisWeek = own.filter((x) => weekOf(x.startsAt, weekStartDay, r.tz).equals(thisWeek)).length;
    return {
      ...r,
      overLimit: !r.pausedAt && !r.archivedAt && !active.has(r.id),
      stats: routineStats(own.map(toRun), r.perWeek, weekStartDay, r.tz, now),
      nextRun: own.find((x) => x.status === 'open' && x.endsAt > now) ?? null,
      unplacedThisWeek: r.pausedAt || r.archivedAt ? 0 : Math.max(0, r.perWeek - inThisWeek),
    };
  });
}

async function owned(db: Executor, userId: string, id: string): Promise<repo.RoutineRow> {
  const r = await repo.findOwnedRoutine(db, userId, id);
  if (!r) throw new NotFoundError();
  return r;
}

export async function listRoutines(db: Db, userId: string, now: Date = new Date()): Promise<RoutineView[]> {
  return views(db, userId, await repo.listRoutines(db, userId), now);
}

export async function getRoutine(db: Db, userId: string, id: string, now: Date = new Date()): Promise<RoutineView> {
  const [view] = await views(db, userId, [await owned(db, userId, id)], now);
  if (!view) throw new NotFoundError();
  return view;
}

/** Creates the routine and places its runs for this week and next. */
export async function createRoutine(
  db: Db,
  userId: string,
  input: RoutineInput,
  now: Date = new Date(),
): Promise<RoutineView> {
  const tz = input.tz ?? (await repo.findSettings(db, userId))?.homeTz;
  if (!tz) throw new ValidationError('Pick a time zone for this routine');
  const f = normalized({ ...input, tz });
  const row = await db.transaction(async (tx) => {
    await check(tx, userId, f, true);
    await requireRoutineRoom(tx, userId);
    const created = await repo.insertRoutine(tx, userId, f);
    await placeRoutine(tx, userId, created.id, now);
    return created;
  });
  return getRoutine(db, userId, row.id, now);
}

/** Room for one more routine that is neither paused nor archived. */
async function requireRoutineRoom(tx: Executor, userId: string): Promise<void> {
  const live = (await repo.listRoutines(tx, userId)).filter((r) => !r.pausedAt && !r.archivedAt);
  await requireRoom(tx, userId, 'routines', live.length);
}

/** Deletes the open future runs and their events; runs first, so deleting their events doesn't skip them. */
async function removeOpenFutureRuns(tx: Executor, userId: string, id: string, now: Date): Promise<void> {
  const open = await repo.listOpenFutureRuns(tx, id, now);
  await repo.deleteRuns(
    tx,
    open.map((r) => r.id),
  );
  for (const run of open) if (run.eventId) await deleteEvent(tx, userId, run.eventId, 'all', undefined, true);
}

/**
 * Changes the routine, then tops up its runs (a no-op while paused or archived). Runs already
 * placed keep their times; a new calendar takes the open future runs' events with it. Archiving
 * removes the open future runs (unarchiving places them again). All or nothing.
 */
export async function updateRoutine(
  db: Db,
  userId: string,
  id: string,
  patch: RoutinePatch,
  now: Date = new Date(),
): Promise<RoutineView> {
  const current = await owned(db, userId, id);
  const { paused, archived, ...fields } = patch;
  const changes = normalized(fields);
  const calendarChanged = changes.calendarId !== undefined && changes.calendarId !== current.calendarId;
  // Open future runs follow a new calendar, title or reminder; their times stay.
  const titleChanged = changes.title !== undefined && changes.title !== current.title;
  const reminderChanged = changes.reminderMinutes !== undefined && changes.reminderMinutes !== current.reminderMinutes;
  await db.transaction(async (tx) => {
    await check(tx, userId, { ...current, ...changes }, calendarChanged);
    if ((paused === false && current.pausedAt) || (archived === false && current.archivedAt))
      await requireRoutineRoom(tx, userId);
    if (archived && !current.archivedAt) await removeOpenFutureRuns(tx, userId, id, now);
    if (calendarChanged || titleChanged || reminderChanged)
      for (const run of await repo.listOpenFutureRuns(tx, id, now)) {
        if (!run.eventId) continue;
        if (calendarChanged || titleChanged)
          await updateEvent(tx, userId, run.eventId, {
            ...(calendarChanged && changes.calendarId && { calendarId: changes.calendarId }),
            ...(titleChanged && changes.title && { summary: changes.title }),
          });
        if (reminderChanged)
          await setEventReminders(
            tx,
            userId,
            run.eventId,
            changes.reminderMinutes == null ? [] : [changes.reminderMinutes],
          );
      }
    await repo.updateOwnedRoutine(tx, userId, id, {
      ...changes,
      ...(paused !== undefined && { pausedAt: paused ? (current.pausedAt ?? now) : null }),
      ...(archived !== undefined && { archivedAt: archived ? (current.archivedAt ?? now) : null }),
    });
    await placeRoutine(tx, userId, id, now);
  });
  return getRoutine(db, userId, id, now);
}

/** Deletes the open future runs and their events, then places them again. All or nothing. */
export async function replaceRuns(db: Db, userId: string, id: string, now: Date = new Date()): Promise<RoutineView> {
  await owned(db, userId, id);
  await db.transaction(async (tx) => {
    await removeOpenFutureRuns(tx, userId, id, now);
    await placeRoutine(tx, userId, id, now);
  });
  return getRoutine(db, userId, id, now);
}

/** Deletes the routine, its runs and its open future runs' events; past events stay as plain events. */
export async function deleteRoutine(db: Db, userId: string, id: string, now: Date = new Date()): Promise<void> {
  await owned(db, userId, id);
  await db.transaction(async (tx) => {
    await removeOpenFutureRuns(tx, userId, id, now);
    await repo.deleteOwnedRoutine(tx, userId, id);
  });
}

export async function listRuns(
  db: Db,
  userId: string,
  routineId: string,
  range: { from?: Date; to?: Date },
): Promise<repo.RunRow[]> {
  await owned(db, userId, routineId);
  return repo.listRuns(db, [routineId], range);
}

/**
 * Deletes a run's event. Without `refill` the run stays as skipped (as when its event is deleted),
 * or done if it was done and has ended; with it the run goes too and its week (this week or next)
 * is topped up again if there's room. An ended run can't be refilled.
 */
export async function deleteRun(
  db: Db,
  userId: string,
  id: string,
  refill: boolean,
  now: Date = new Date(),
): Promise<{ placed: boolean }> {
  const run = await repo.findOwnedRun(db, userId, id);
  if (!run) throw new NotFoundError();
  const ended = run.endsAt <= now;
  if (refill && ended) throw new ValidationError("A past session can't be replaced");
  return db.transaction(async (tx) => {
    if (refill) await repo.deleteRuns(tx, [run.id]);
    if (run.eventId) await deleteEvent(tx, userId, run.eventId, 'all', undefined, true);
    if (!refill) {
      // The user took the session off the calendar, so it's skipped; one done and over stays done.
      if (!(ended && run.status === 'done')) await repo.setRunStatus(tx, run.id, 'skipped', now);
      return { placed: false };
    }
    const routine = await owned(tx, userId, run.routineId);
    const week = weekOf(run.startsAt, await weekStartOf(tx, userId), routine.tz);
    return { placed: (await placeRoutine(tx, userId, run.routineId, now, week)) > 0 };
  });
}

export type RunPatch = { status?: RunStatus; completionNote?: string | null };

/** Ticks a run done or skipped, or opens it again. */
export async function setRunStatus(
  db: Db,
  userId: string,
  id: string,
  status: RunStatus,
  now: Date = new Date(),
): Promise<repo.RunRow> {
  return updateRun(db, userId, id, { status }, now);
}

/** Marks a session and/or sets its completion note. Completing does not need a note. */
export async function updateRun(
  db: Db,
  userId: string,
  id: string,
  patch: RunPatch,
  now: Date = new Date(),
): Promise<repo.RunRow> {
  const run = await repo.findOwnedRun(db, userId, id);
  if (!run) throw new NotFoundError();
  if (patch.status === 'open' && !run.eventId) throw new ValidationError("This session's event was deleted");
  if (patch.completionNote != null && patch.completionNote.length > 500)
    throw new ValidationError('A completion note can be at most 500 characters');
  const row = await repo.patchRun(db, id, {
    ...(patch.status !== undefined && {
      status: patch.status,
      checkedAt: patch.status === 'open' ? null : now,
    }),
    ...(patch.completionNote !== undefined && { completionNote: patch.completionNote }),
  });
  if (!row) throw new NotFoundError();
  return row;
}
