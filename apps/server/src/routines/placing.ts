// Placing a routine's runs (8a): fill this week and next up to the target, in the user's free
// time, as ordinary events made through the event service (reminders, cache, sync-out).
// See docs/design/phase-8a-routines.md ("Placing runs").

import { type Interval, placeRuns, type Run, weekOf } from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import { activeIds } from '@/billing';
import { calendarAccess } from '@/calendar/access';
import { getAvailability } from '@/calendar/availability-service';
import { createEvent } from '@/calendar/events-service';
import { errorFields, log } from '@/log';

/**
 * The week start the web calendar shows (useCalendarLocale): the user's setting, else the UI
 * language's, Saturday for Farsi and Monday otherwise. The server knows only the instance language,
 * which the web app uses until someone picks another in that browser. A routine's weeks are in its own zone.
 */
export async function weekStartOf(db: Executor, userId: string): Promise<number> {
  const chosen = (await repo.findSettings(db, userId))?.weekStart;
  if (chosen != null) return chosen;
  return (await repo.findInstanceSettings(db)).defaultLanguage === 'fa' ? 6 : 1;
}

const startOf = (d: Temporal.PlainDate, tz: string): Date =>
  new Date(d.toZonedDateTime({ timeZone: tz }).epochMilliseconds);

export const toRun = (r: repo.RunRow): Run => ({ start: r.startsAt, end: r.endsAt, status: r.status });

/**
 * Adds the runs this week and next still need. Idempotent: placed, done and skipped runs all count
 * toward a week's target. Paused, archived and calendar-less routines place nothing. Returns how
 * many runs it added. With `only`, it fills just that week (a refill after a deleted run).
 * All or nothing, in the caller's transaction if given; a lock on the routine makes two placements
 * at once (a double submit and the daily job) wait for each other, so a week is never overfilled.
 */
export function placeRoutine(
  db: Executor,
  userId: string,
  routineId: string,
  now: Date = new Date(),
  only?: Temporal.PlainDate,
): Promise<number> {
  return db.transaction(async (tx) => {
    await repo.lockRoutine(tx, routineId);
    return placeLocked(tx, userId, routineId, now, only);
  });
}

async function placeLocked(
  db: Executor,
  userId: string,
  routineId: string,
  now: Date,
  only?: Temporal.PlainDate,
): Promise<number> {
  const r = await repo.findOwnedRoutine(db, userId, routineId);
  if (!r || r.pausedAt || r.archivedAt || !r.calendarId) return 0;
  const live = (await repo.listRoutines(db, userId)).filter((x) => !x.pausedAt && !x.archivedAt);
  if (!(await activeIds(db, userId, 'routines', live)).has(r.id)) return 0;
  if ((await calendarAccess(db, userId, r.calendarId))?.paused) return 0;
  await repo.skipOrphanRuns(db, userId, now);
  const tz = r.tz;
  const weekStartDay = await weekStartOf(db, userId);
  const thisWeek = weekOf(now, weekStartDay, tz);
  const weeks = only ? [only] : [thisWeek, thisWeek.add({ days: 7 })];
  const from = startOf(weeks[0] ?? thisWeek, tz);
  const to = startOf((weeks.at(-1) ?? thisWeek).add({ days: 7 }), tz);
  if (to <= now) return 0;

  const existing: Run[] = (await repo.listRuns(db, [r.id], { from, to })).map(toRun);
  const [me] = (await getAvailability(db, userId, { from: now, to, userIds: [userId] })).people;
  // The routine's own runs are busy too, also where their calendar isn't the user's own.
  const busy: Interval[] = [...(me?.busy ?? []), ...existing];

  let placed = 0;
  for (const weekStart of weeks) {
    for (const slot of placeRuns({ routine: r, busy, existing, weekStart, tz, now })) {
      const event = await createEvent(
        db,
        userId,
        {
          calendarId: r.calendarId,
          summary: r.title,
          description: null,
          location: null,
          start: slot.start,
          end: slot.end,
          allDay: false,
          tz,
          rrule: null,
        },
        r.reminderMinutes === null ? [] : [r.reminderMinutes],
        { source: 'routine', routineId: r.id },
      );
      await repo.insertRun(db, { routineId: r.id, eventId: event.id, startsAt: slot.start, endsAt: slot.end });
      existing.push({ ...slot, status: 'open' });
      busy.push(slot);
      placed++;
    }
  }
  return placed;
}

/**
 * The daily job: places each active routine once per local day, from 03:00 in its zone (an hourly
 * sweep, so it catches up after downtime). One routine failing is logged and the rest go on; it
 * still counts as placed today, so it is tried once a day, not every hour.
 */
export async function placeDueRoutines(db: Db, now: Date = new Date()): Promise<{ routines: number; runs: number }> {
  let runs = 0;
  const due = await repo.listRoutinesToPlace(db, now);
  for (const r of due) {
    try {
      runs += await placeRoutine(db, r.userId, r.id, now);
    } catch (err) {
      log.warn('placing a routine failed', { routineId: r.id, ...errorFields(err) });
    }
    await repo.setLastPlaced(db, r.id, r.today);
  }
  return { routines: due.length, runs };
}
