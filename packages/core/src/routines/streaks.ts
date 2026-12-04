// Routine streaks and stats (phase 8a). Weeks start on the user's week-start day in their zone.
// See docs/design/phase-8a-routines.md ("Runs and done").
import type { Run } from './place';

export type WeekStats = { start: string; done: number; skipped: number; missed: number };

export type RoutineStats = {
  thisWeek: { done: number; target: number };
  currentStreak: number;
  bestStreak: number;
  /** The last 12 weeks, oldest first, ending with this week. `start` is the week's first day (ISO date). */
  weeks: WeekStats[];
};

const DAY = 86_400_000;
const WEEKS_SHOWN = 12;

/** Open, and ended more than 24 hours before `now`. */
export const isMissed = (run: Run, now: Date): boolean =>
  run.status === 'open' && now.getTime() - run.end.getTime() > DAY;

/** The first day of the week holding `t` in `tz`; `weekStartDay` is 0 = Sunday to 6 = Saturday. */
export function weekOf(t: Date, weekStartDay: number, tz: string): Temporal.PlainDate {
  const d = Temporal.Instant.fromEpochMilliseconds(t.getTime()).toZonedDateTimeISO(tz).toPlainDate();
  return d.subtract({ days: (d.dayOfWeek - weekStartDay + 7) % 7 });
}

/**
 * This week's progress, streaks and the last 12 weeks. A week counts toward a streak when its done
 * runs reach `perWeek`; this week joins the streak once it does, and doesn't break it before then.
 * Runs after this week are ignored.
 *
 * @example
 * routineStats(runs, 3, 1, 'Europe/London', new Date())
 */
export function routineStats(
  runs: readonly Run[],
  perWeek: number,
  weekStartDay: number,
  tz: string,
  now: Date,
): RoutineStats {
  const current = weekOf(now, weekStartDay, tz);
  const byWeek = new Map<string, WeekStats>();
  let first = current;
  for (const run of runs) {
    const week = weekOf(run.start, weekStartDay, tz);
    if (Temporal.PlainDate.compare(week, current) > 0) continue;
    if (Temporal.PlainDate.compare(week, first) < 0) first = week;
    const key = week.toString();
    const w = byWeek.get(key) ?? { start: key, done: 0, skipped: 0, missed: 0 };
    if (run.status === 'done') w.done++;
    else if (run.status === 'skipped') w.skipped++;
    else if (isMissed(run, now)) w.missed++;
    byWeek.set(key, w);
  }
  const statsOf = (week: Temporal.PlainDate): WeekStats =>
    byWeek.get(week.toString()) ?? { start: week.toString(), done: 0, skipped: 0, missed: 0 };
  const met = (week: Temporal.PlainDate): boolean => statsOf(week).done >= perWeek;

  let bestStreak = 0;
  let run = 0;
  for (let w = first; Temporal.PlainDate.compare(w, current) <= 0; w = w.add({ days: 7 })) {
    run = met(w) ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
  }

  let currentStreak = 0;
  let w = met(current) ? current : current.subtract({ days: 7 });
  while (Temporal.PlainDate.compare(w, first) >= 0 && met(w)) {
    currentStreak++;
    w = w.subtract({ days: 7 });
  }

  const weeks = Array.from({ length: WEEKS_SHOWN }, (_, i) =>
    statsOf(current.subtract({ days: 7 * (WEEKS_SHOWN - 1 - i) })),
  );
  return { thisWeek: { done: statsOf(current).done, target: perWeek }, currentStreak, bestStreak, weeks };
}
