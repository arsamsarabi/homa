// Placing a routine's runs (phase 8a): fill one week up to the target with runs in free time that
// fits the routine's days and time of day. Pure, so the job and its tests agree.
// See docs/design/phase-8a-routines.md ("Placing runs").
import { freeSlots, type Interval, mergeBusy } from '../availability/availability';

export type TimeOfDay = 'any' | 'morning' | 'afternoon' | 'evening' | 'custom';
export type RunStatus = 'open' | 'done' | 'skipped';

export type RoutineRules = {
  durationMinutes: number;
  perWeek: number;
  /** Allowed weekdays as bits, bit 0 = Sunday (as for 7c polls). */
  days: number;
  timeOfDay: TimeOfDay;
  /** For `custom`: minutes after local midnight, `windowFrom < windowTo <= 1440`. */
  windowFrom?: number | null;
  windowTo?: number | null;
};

export type Run = Interval & { status: RunStatus };

export type PlaceInput = {
  routine: RoutineRules;
  /** Everything busy for the user; existing runs need not be in it. */
  busy: readonly Interval[];
  /** The routine's runs already placed, any status. Those starting in the week count toward the target. */
  existing: readonly Run[];
  /** The week's first day; the week is the 7 days from its local midnight in `tz`. */
  weekStart: Temporal.PlainDate;
  tz: string;
  now: Date;
};

/** Daily windows in minutes after local midnight. `any` keeps to waking hours. */
export const TIME_OF_DAY_WINDOWS: Record<Exclude<TimeOfDay, 'custom'>, [number, number]> = {
  any: [7 * 60, 22 * 60],
  morning: [6 * 60, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 22 * 60],
};

export const BUFFER_MINUTES = 15;
const MINUTE: number = 60_000;
const QUARTER: number = 15 * MINUTE;

function windowOf(r: RoutineRules): [number, number] | null {
  if (r.timeOfDay !== 'custom') return TIME_OF_DAY_WINDOWS[r.timeOfDay];
  const from = r.windowFrom ?? 0;
  const to = r.windowTo ?? 0;
  return from >= 0 && to <= 1440 && from < to ? [from, to] : null;
}

const at = (d: Temporal.PlainDate, minutes: number, tz: string): Date =>
  new Date(
    d.toPlainDateTime().add({ minutes }).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds,
  );

const localDate = (t: Date, tz: string): Temporal.PlainDate =>
  Temporal.Instant.fromEpochMilliseconds(t.getTime()).toZonedDateTimeISO(tz).toPlainDate();

/** Spread `count` picks over `n` slots: indices 0, n/count, 2n/count, ... */
function spread(n: number, count: number): number[] {
  return Array.from({ length: Math.min(count, n) }, (_, k) => Math.floor((k * n) / count));
}

/**
 * The runs to add so the week reaches `perWeek`, sorted by start.
 *
 * - Runs go on allowed days, spread evenly, at most one a day unless `perWeek` is more than the
 *   allowed days. Days that already have a run come last.
 * - Each run takes the earliest free stretch in the day's window, with a 15-minute buffer from busy
 *   time on each side; without the buffer only when that is the only way to fit it that day.
 * - Nothing starts before `now` (rounded up to the quarter hour). Fewer runs come back when there
 *   isn't room.
 *
 * @example
 * placeRuns({ routine, busy, existing, weekStart: Temporal.PlainDate.from('2026-12-07'), tz, now })
 */
export function placeRuns(input: PlaceInput): Interval[] {
  const { routine, tz, weekStart } = input;
  const window = windowOf(routine);
  const durationMs = routine.durationMinutes * MINUTE;
  const weekFrom = at(weekStart, 0, tz);
  const weekTo = at(weekStart.add({ days: 7 }), 0, tz);
  const inWeek = input.existing.filter((r) => r.start >= weekFrom && r.start < weekTo);
  let need = routine.perWeek - inWeek.length;
  if (!window || need <= 0 || durationMs <= 0) return [];

  const earliest = new Date(Math.ceil(input.now.getTime() / QUARTER) * QUARTER);
  const allowed: { date: Temporal.PlainDate; from: Date; to: Date; runs: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const date = weekStart.add({ days: i });
    if (!(routine.days & (1 << (date.dayOfWeek % 7)))) continue;
    const from = at(date, window[0], tz);
    const runs = inWeek.filter((r) => localDate(r.start, tz).equals(date)).length;
    allowed.push({ date, from: from > earliest ? from : earliest, to: at(date, window[1], tz), runs });
  }
  const perDay = routine.perWeek > allowed.length ? Math.ceil(routine.perWeek / Math.max(allowed.length, 1)) : 1;
  const open = allowed.filter((d) => d.to.getTime() - d.from.getTime() >= durationMs);

  // Preference: evenly spaced empty days, the other empty days, then days that already have a run.
  const empty = open.filter((d) => d.runs === 0);
  const picks = spread(empty.length, need).map((i) => empty[i]);
  const order = [...new Set([...picks, ...empty, ...open.filter((d) => d.runs > 0)])].filter((d) => d !== undefined);

  const taken: Interval[] = [...input.busy, ...input.existing.map(({ start, end }) => ({ start, end }))];
  const placed: Interval[] = [];
  for (let round = 1; round <= perDay && need > 0; round++) {
    // Later rounds double up in date order.
    for (const day of round === 1 ? order : open) {
      if (need === 0) break;
      if (day.runs >= round) continue;
      const slot = fit(taken, day.from, day.to, routine.durationMinutes);
      if (!slot) continue;
      placed.push(slot);
      taken.push(slot);
      day.runs++;
      need--;
    }
  }
  return placed.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** The earliest run in [from, to): first with buffers around busy time, then without. */
function fit(busy: readonly Interval[], from: Date, to: Date, minutes: number): Interval | null {
  const pad = BUFFER_MINUTES * MINUTE;
  const padded = busy.map((b) => ({ start: new Date(b.start.getTime() - pad), end: new Date(b.end.getTime() + pad) }));
  for (const set of [padded, busy]) {
    const gap = freeSlots(mergeBusy(set, from, to), from, to, minutes)[0];
    if (gap) return { start: gap.start, end: new Date(gap.start.getTime() + minutes * MINUTE) };
  }
  return null;
}
