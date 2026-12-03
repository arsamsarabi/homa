// Planning tasks into free time (phase 8b): propose one block per task inside the planning hours,
// before each task's due. Pure, so the preview, the web's re-runs and the tests agree.
// See docs/design/phase-8b-plan-wizard.md ("Placing (core)").
import { freeSlots, type Interval, mergeBusy } from '../availability/availability';

export type PlanTask = {
  id: string;
  /** Minutes; null plans at `DEFAULT_ESTIMATE_MINUTES`. */
  estimateMinutes: number | null;
  /** The due instant; for a date-only due, the end of that date in the user's zone. */
  due: Date | null;
  /** 0 none … 3 high; higher goes first. */
  priority: number;
  /** The list's order (project order), the last tie-break. */
  order: number;
};

/** Minutes after local midnight, `0 <= from < to <= 1440`, and weekdays as bits, bit 0 = Sunday. */
export type PlanningHours = { from: number; to: number; days: number };

/** Inclusive dates in `tz`. */
export type PlanRange = { from: Temporal.PlainDate; to: Temporal.PlainDate };

export type PlanInput = {
  tasks: readonly PlanTask[];
  /** Everything busy for the user (6c availability). */
  busy: readonly Interval[];
  hours: PlanningHours;
  range: PlanRange;
  tz: string;
  now: Date;
};

export type PlannedBlock = Interval & { taskId: string; late: boolean };
export type UnplacedReason = 'no-time-before-due' | 'no-time-in-range';
export type Unplaced = { taskId: string; reason: UnplacedReason };
export type PlanResult = { blocks: PlannedBlock[]; unplaced: Unplaced[] };

export type FreeDay = { day: Temporal.PlainDate; freeMinutes: number; longestStretch: number };
export type PlanSuggestion = { day: Temporal.PlainDate; freeMinutes: number; taskIds: string[] };

export const DEFAULT_ESTIMATE_MINUTES = 30;
export const GAP_MINUTES = 10;
export const DEFAULT_PLANNING_HOURS: PlanningHours = { from: 9 * 60, to: 18 * 60, days: 0b0111110 };
/** A day needs this much free time to get suggestions. */
export const SUGGEST_MIN_FREE_MINUTES = 60;
export const SUGGEST_MAX = 5;

const MINUTE: number = 60_000;
const QUARTER: number = 15 * MINUTE;

const at = (d: Temporal.PlainDate, minutes: number, tz: string): Date =>
  new Date(
    d.toPlainDateTime().add({ minutes }).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds,
  );

const minutesOf = (t: PlanTask): number => t.estimateMinutes ?? DEFAULT_ESTIMATE_MINUTES;

/** Each range day's planning window, cut to start no earlier than now (rounded up to the quarter). */
function windows(
  hours: PlanningHours,
  range: PlanRange,
  tz: string,
  now: Date,
): { day: Temporal.PlainDate; w: Interval | null }[] {
  const earliest = new Date(Math.ceil(now.getTime() / QUARTER) * QUARTER);
  const out: { day: Temporal.PlainDate; w: Interval | null }[] = [];
  for (let day = range.from; Temporal.PlainDate.compare(day, range.to) <= 0; day = day.add({ days: 1 })) {
    if (!(hours.days & (1 << (day.dayOfWeek % 7)))) continue;
    const from = at(day, hours.from, tz);
    const start = from > earliest ? from : earliest;
    const end = at(day, hours.to, tz);
    out.push({ day, w: end > start ? { start, end } : null });
  }
  return out;
}

/** The earliest `minutes`-long slot in the windows that ends by `limit`. */
function fit(
  busy: readonly Interval[],
  wins: readonly Interval[],
  minutes: number,
  limit: Date | null,
): Interval | null {
  for (const w of wins) {
    const to = limit && limit < w.end ? limit : w.end;
    if (to <= w.start) continue;
    const slot = freeSlots(mergeBusy(busy, w.start, to), w.start, to, minutes)[0];
    if (slot) return { start: slot.start, end: new Date(slot.start.getTime() + minutes * MINUTE) };
  }
  return null;
}

/**
 * The tasks in placing order: overdue first, then by due (undated last), then priority (highest
 * first), then `order`.
 *
 * @example
 * byUrgency(tasks, now).slice(0, 50)
 */
export function byUrgency<T extends PlanTask>(tasks: readonly T[], now: Date): T[] {
  const overdue = (t: PlanTask): boolean => t.due !== null && t.due < now;
  return [...tasks].sort(
    (a, b) =>
      Number(overdue(b)) - Number(overdue(a)) ||
      (a.due?.getTime() ?? Number.POSITIVE_INFINITY) - (b.due?.getTime() ?? Number.POSITIVE_INFINITY) ||
      b.priority - a.priority ||
      a.order - b.order,
  );
}

/**
 * Proposed blocks, in placing order, and the tasks that didn't fit.
 *
 * - Order: overdue first, then by due, then priority (highest first), then `order`. Undated tasks
 *   come after dated ones.
 * - Each task takes the earliest free stretch in the planning hours that ends by its due. Blocks
 *   already proposed are busy for later tasks, with a 10-minute gap on each side; without the gap only
 *   when that's the only way to fit before the due. Busy time gets no gap.
 * - Nothing starts before `now`, rounded up to the quarter hour.
 * - A task that can't end by its due (overdue ones included) takes the earliest slot in the range
 *   and is `late`. Otherwise it is unplaced: `no-time-before-due` when its due is on or before the
 *   range's last day, else `no-time-in-range`.
 *
 * @example
 * planTasks({ tasks, busy, hours: DEFAULT_PLANNING_HOURS, range: { from, to }, tz, now })
 */
export function planTasks(input: PlanInput): PlanResult {
  const { tz, now } = input;
  const wins = windows(input.hours, input.range, tz, now).flatMap((x) => (x.w ? [x.w] : []));
  const rangeEnd = at(input.range.to.add({ days: 1 }), 0, tz);
  const sorted = byUrgency(input.tasks, now);

  const blocks: PlannedBlock[] = [];
  const unplaced: Unplaced[] = [];
  const gap = GAP_MINUTES * MINUTE;
  for (const t of sorted) {
    const minutes = minutesOf(t);
    const padded = [
      ...input.busy,
      ...blocks.map((b) => ({ start: new Date(b.start.getTime() - gap), end: new Date(b.end.getTime() + gap) })),
    ];
    const plain = [...input.busy, ...blocks];
    const onTime = fit(padded, wins, minutes, t.due) ?? fit(plain, wins, minutes, t.due);
    const slot = onTime ?? (t.due ? (fit(padded, wins, minutes, null) ?? fit(plain, wins, minutes, null)) : null);
    if (slot) blocks.push({ taskId: t.id, ...slot, late: !onTime });
    else
      unplaced.push({
        taskId: t.id,
        reason: t.due && t.due <= rangeEnd ? 'no-time-before-due' : 'no-time-in-range',
      });
  }
  return { blocks, unplaced };
}

/**
 * Free minutes (whole) and the longest free stretch for each planning day in the range, around `busy` and
 * the proposed `blocks`. Days outside `hours.days` are left out; time before `now` (rounded up to
 * the quarter hour) isn't free.
 *
 * @example
 * freeByDay(busy, result.blocks, hours, range, tz, now)
 */
export function freeByDay(
  busy: readonly Interval[],
  blocks: readonly Interval[],
  hours: PlanningHours,
  range: PlanRange,
  tz: string,
  now: Date,
): FreeDay[] {
  const all = [...busy, ...blocks];
  return windows(hours, range, tz, now).map(({ day, w }) => {
    const free = w ? freeSlots(mergeBusy(all, w.start, w.end), w.start, w.end, 0) : [];
    // Whole minutes: busy edges can fall mid-minute.
    const lengths = free.map((f) => Math.floor((f.end.getTime() - f.start.getTime()) / MINUTE));
    return { day, freeMinutes: lengths.reduce((s, m) => s + m, 0), longestStretch: Math.max(0, ...lengths) };
  });
}

/**
 * For each day with at least an hour free, up to 5 undated `tasks` that fit its longest stretch,
 * highest priority first, then by `order`. Days where nothing fits are left out. Pass the tasks
 * that aren't in the plan; dated ones are ignored.
 *
 * @example
 * suggestUndated(freeByDay(busy, blocks, hours, range, tz, now), unticked)
 */
export function suggestUndated(days: readonly FreeDay[], tasks: readonly PlanTask[]): PlanSuggestion[] {
  const undated = tasks.filter((t) => t.due === null).sort((a, b) => b.priority - a.priority || a.order - b.order);
  return days.flatMap((d) => {
    if (d.freeMinutes < SUGGEST_MIN_FREE_MINUTES) return [];
    const taskIds = undated
      .filter((t) => minutesOf(t) <= d.longestStretch)
      .slice(0, SUGGEST_MAX)
      .map((t) => t.id);
    return taskIds.length ? [{ day: d.day, freeMinutes: d.freeMinutes, taskIds }] : [];
  });
}
