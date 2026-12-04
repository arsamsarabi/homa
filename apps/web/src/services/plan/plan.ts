// The planning wizard's rules (8b): the range presets, editing the proposal in the browser, and
// placing one task with core's planTasks, so the web and the server agree.
// See docs/design/phase-8b-plan-wizard.md ("The wizard (web)").
import { DEFAULT_ESTIMATE_MINUTES, type PlanningHours, type PlanTask, planTasks } from '@homa/core/plan';
import { addDays, daysBetween, isoDate, MINUTE, parseIsoDate, startOfWeek } from '@/services/dates';
import { instantOf, wallOf } from '@/services/zones';

export { DEFAULT_ESTIMATE_MINUTES, type PlanningHours };

/** At most this many tasks, and this many days, in one plan (the API's limits). */
export const PLAN_MAX_TASKS = 50;
export const PLAN_MAX_DAYS = 31;
/** How far Move earlier and Move later go. */
export const NUDGE_MINUTES = 15;

export type RangeChoice = 'today' | 'week' | 'month' | 'custom';
/** Inclusive days, YYYY-MM-DD. */
export type PlanRange = { from: string; to: string };
/** A proposed block: instants as ISO strings, like the API's. */
export type PlanBlock = { taskId: string; start: string; end: string };
export type PlanInterval = { start: string; end: string };
export type PlanRangeError = 'past' | 'order' | 'long';

/** The dates a preset covers, from `today` (YYYY-MM-DD): today, the rest of the week, or the rest of the month. */
export function rangeOf(choice: RangeChoice, today: string, weekStart: number, custom: PlanRange): PlanRange {
  const d = parseIsoDate(today, new Date(Number.NaN));
  if (choice === 'custom') return custom;
  if (choice === 'today') return { from: today, to: today };
  if (choice === 'week') return { from: today, to: isoDate(addDays(startOfWeek(d, weekStart), 6)) };
  return { from: today, to: isoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))) };
}

/** Why a range can't be planned: it starts before today, ends before it starts, or is over 31 days. */
export function rangeError(r: PlanRange, today: string): PlanRangeError | undefined {
  if (!r.from || !r.to || r.from < today) return 'past';
  if (r.to < r.from) return 'order';
  if (daysBetween(parseIsoDate(r.from, new Date()), parseIsoDate(r.to, new Date())) + 1 > PLAN_MAX_DAYS) return 'long';
  return undefined;
}

/** Every day in the range, YYYY-MM-DD. */
export function rangeDays(r: PlanRange): string[] {
  const from = parseIsoDate(r.from, new Date());
  const n = daysBetween(from, parseIsoDate(r.to, from)) + 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => isoDate(addDays(from, i)));
}

export const minutesOf = (estimate: number | null): number => estimate ?? DEFAULT_ESTIMATE_MINUTES;

const ms = (iso: string): number => Date.parse(iso);
const overlaps = (a: PlanInterval, b: PlanInterval): boolean => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

/** The block moved by `minutes` (negative is earlier), keeping its length. */
export function shift(b: PlanBlock, minutes: number): PlanBlock {
  const by = minutes * MINUTE;
  return { ...b, start: new Date(ms(b.start) + by).toISOString(), end: new Date(ms(b.end) + by).toISOString() };
}

/** A `minutes`-long block for the task starting at `time` (HH:MM) on `day` in `tz`. */
export function blockAt(taskId: string, day: string, time: string, minutes: number, tz: string): PlanBlock {
  const start = instantOf(new Date(`${day}T${time}:00Z`), tz);
  return { taskId, start: start.toISOString(), end: new Date(start.getTime() + minutes * MINUTE).toISOString() };
}

/** The wall day (YYYY-MM-DD) and time (HH:MM) an instant falls on in `tz`. */
export function wallParts(iso: string, tz: string): { day: string; time: string } {
  const w = wallOf(new Date(iso), tz).toISOString();
  return { day: w.slice(0, 10), time: w.slice(11, 16) };
}

/** Whether the block ends after the due (an ISO instant, or null for no due). */
export const isLate = (b: PlanBlock, due: string | null): boolean => due !== null && ms(b.end) > ms(due);

/** The tasks whose block overlaps busy time or another block. */
export function clashingIds(blocks: readonly PlanBlock[], busy: readonly PlanInterval[]): Set<string> {
  return new Set(
    blocks
      .filter((b) => busy.some((x) => overlaps(x, b)) || blocks.some((o) => o !== b && overlaps(o, b)))
      .map((b) => b.taskId),
  );
}

/** The input core's planTasks takes, from the API's strings. */
type CoreInput = {
  tasks: readonly PlanTask[];
  busy: readonly PlanInterval[];
  hours: PlanningHours;
  range: PlanRange;
  tz: string;
  now: Date;
};

const plan = (i: CoreInput): ReturnType<typeof planTasks> =>
  planTasks({
    ...i,
    busy: i.busy.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })),
    range: { from: Temporal.PlainDate.from(i.range.from), to: Temporal.PlainDate.from(i.range.to) },
  });

const toBlock = (b: { taskId: string; start: Date; end: Date }): PlanBlock => ({
  taskId: b.taskId,
  start: b.start.toISOString(),
  end: b.end.toISOString(),
});

/** Plans the tasks again (after estimates changed): the blocks, and the tasks that didn't fit. */
export function replan(i: CoreInput): { blocks: PlanBlock[]; unplaced: { taskId: string; reason: string }[] } {
  const r = plan(i);
  return { blocks: r.blocks.map(toBlock), unplaced: r.unplaced };
}

/**
 * The task's block in the earliest free stretch on `day`, around busy time and the blocks already
 * proposed; null when nothing fits. Used by a suggestion's Add.
 *
 * @example
 * placeOn(task, '2026-12-03', { busy, blocks, hours, tz, now })
 */
export function placeOn(
  task: PlanTask,
  day: string,
  o: { busy: readonly PlanInterval[]; blocks: readonly PlanBlock[]; hours: PlanningHours; tz: string; now: Date },
): PlanBlock | null {
  // Without the due, so a late fit still lands on that day.
  const r = plan({
    tasks: [{ ...task, due: null }],
    busy: [...o.busy, ...o.blocks],
    hours: o.hours,
    range: { from: day, to: day },
    tz: o.tz,
    now: o.now,
  });
  const b = r.blocks[0];
  return b ? toBlock(b) : null;
}

/** The minutes from the start of `day` (YYYY-MM-DD, wall) to the instant, in `tz`. */
export const wallMinutes = (iso: string, day: string, tz: string): number =>
  Math.round((wallOf(new Date(iso), tz).getTime() - Date.parse(`${day}T00:00:00Z`)) / MINUTE);

/** A v4 UUID for the confirm's idempotency key; crypto.randomUUID needs a secure context (plain-HTTP LAN installs lack it). */
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
