// Routines: the list filters, the editor's form (defaults, checks and request body), and how a
// routine's sessions split into upcoming and past.
import { TIME_OF_DAY_WINDOWS } from '@homa/core/routines';
import type { RoutineInput } from '@/api';
import type { Routine, RoutineFilter, RoutineRun, TimeOfDay } from '@/schemas';

export const ALL_DAYS = 127;
export const MIN_DURATION = 5;
export const MAX_DURATION = 720;
export const DURATION_PRESETS: readonly number[] = [15, 30, 45, 60, 90, 120];

/** Which filter a routine shows under: archived wins over paused. */
export const filterOf = (r: Routine): RoutineFilter => (r.archivedAt ? 'archived' : r.pausedAt ? 'paused' : 'active');

export const routinesIn = (list: readonly Routine[], filter: RoutineFilter): Routine[] =>
  list.filter((r) => filterOf(r) === filter);

/** Sessions that haven't ended, soonest first; and the ones that have, latest first. */
export function splitRuns(runs: readonly RoutineRun[], now: Date): { upcoming: RoutineRun[]; past: RoutineRun[] } {
  const ended = (r: RoutineRun): boolean => Date.parse(r.end) <= now.getTime();
  const byStart = (a: RoutineRun, b: RoutineRun): number => Date.parse(a.start) - Date.parse(b.start);
  return {
    upcoming: runs.filter((r) => !ended(r)).sort(byStart),
    past: runs.filter(ended).sort((a, b) => byStart(b, a)),
  };
}

/** "HH:MM" for minutes after midnight; 1440 is "24:00". */
export const hhmmOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The editor's values; the custom window is in minutes after midnight. */
export type RoutineForm = {
  title: string;
  color: string;
  notes: string;
  durationMinutes: number;
  perWeek: number | string;
  days: number;
  timeOfDay: TimeOfDay;
  windowFrom: number;
  windowTo: number;
  calendarId: string;
  reminderMinutes: number | null;
  participants: string[];
  nudge: boolean;
  tz: string;
};

/** A routine's values, or a new one's: an hour, 3 a week, any day and time, nudges on. */
export function formOf(
  r: Routine | undefined,
  defaults: { calendarId: string; tz: string; color: string },
): RoutineForm {
  return {
    title: r?.title ?? '',
    color: r?.color ?? defaults.color,
    notes: r?.notes ?? '',
    durationMinutes: r?.durationMinutes ?? 60,
    perWeek: r?.perWeek ?? 3,
    days: r?.days ?? ALL_DAYS,
    timeOfDay: r?.timeOfDay ?? 'any',
    windowFrom: r?.windowFrom ?? 7 * 60,
    windowTo: r?.windowTo ?? 9 * 60,
    calendarId: r?.calendarId ?? defaults.calendarId,
    reminderMinutes: r?.reminderMinutes ?? null,
    participants: r?.participants ?? [],
    nudge: r?.nudge ?? true,
    tz: r?.tz ?? defaults.tz,
  };
}

export type RoutineError =
  | 'titleRequired'
  | 'perWeekRange'
  | 'daysRequired'
  | 'windowOrder'
  | 'windowShort'
  | 'calendarRequired';
export type RoutineErrors = Partial<Record<'title' | 'perWeek' | 'days' | 'window' | 'calendarId', RoutineError>>;

/** The editor's checks, by the field each problem shows under (the server checks again). */
export function routineErrors(f: RoutineForm): RoutineErrors {
  const e: RoutineErrors = {};
  if (!f.title.trim()) e.title = 'titleRequired';
  const n = Number(f.perWeek);
  if (!Number.isInteger(n) || n < 1 || n > 14) e.perWeek = 'perWeekRange';
  if (!(f.days & ALL_DAYS)) e.days = 'daysRequired';
  const [from, to] = f.timeOfDay === 'custom' ? [f.windowFrom, f.windowTo] : TIME_OF_DAY_WINDOWS[f.timeOfDay];
  if (from >= to) e.window = 'windowOrder';
  else if (to - from < f.durationMinutes) e.window = 'windowShort';
  if (!f.calendarId) e.calendarId = 'calendarRequired';
  return e;
}

/** The request body; the window only goes with a custom time of day. */
export function routineBody(f: RoutineForm): RoutineInput {
  const custom = f.timeOfDay === 'custom';
  return {
    title: f.title.trim(),
    color: f.color,
    notes: f.notes.trim() || null,
    durationMinutes: f.durationMinutes,
    perWeek: Number(f.perWeek),
    days: f.days,
    timeOfDay: f.timeOfDay,
    windowFrom: custom ? f.windowFrom : null,
    windowTo: custom ? f.windowTo : null,
    calendarId: f.calendarId,
    reminderMinutes: f.reminderMinutes,
    participants: f.participants,
    nudge: f.nudge,
    tz: f.tz,
  };
}
