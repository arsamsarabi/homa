// Which occurrences go where in each view, with days as wall dates in zone `tz`. Pure, so views
// only render what these return.
import type { Occurrence } from '@/schemas';
import { addDays, DAY, isoDate, type Span, startOfDay, touchesDay, wallSpan } from '@/services/dates';

/** `next` is where the next block starts at or after this one ends, so a minimum height can stop there. */
export type Placed<T> = T & { col: number; cols: number; next?: Date };
/** A timed occurrence as wall times; `travelStart` is where its travel time begins (its start when it has none). */
export type TimedItem = Span & { kind: 'event'; o: Occurrence; travelStart: Date };
export type AgendaGroup = { day: Date; items: Occurrence[] };

/** Long or all-day occurrences go in the all-day row of the time grid; the rest in the grid. */
export const isAllDayRow = (o: Occurrence): boolean =>
  o.allDay || new Date(o.end).getTime() - new Date(o.start).getTime() >= DAY;

/**
 * Side-by-side lanes for every block in one day column (events, holds, the draft): each cluster of
 * overlapping blocks shares its width equally, each block in the first lane where it fits.
 */
export function layoutColumns<T extends Span & { travelStart?: Date }>(items: readonly T[]): Placed<T>[] {
  // Travel time takes room in the column too, so an event never draws over another one's travel.
  const from = (i: T): number => (i.travelStart ?? i.start).getTime();
  // A zero-length block is still drawn, so it holds its lane for a moment.
  const to = (i: T): number => Math.max(i.end.getTime(), i.start.getTime() + 1);
  const sorted = [...items].sort((a, b) => from(a) - from(b) || to(b) - to(a));
  const out: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = (): void => {
    for (const p of cluster) p.cols = colEnds.length;
    out.push(...cluster);
    cluster = [];
    colEnds = [];
  };
  for (const item of sorted) {
    if (from(item) >= clusterEnd) flush();
    let col = colEnds.findIndex((end) => end <= from(item));
    if (col === -1) col = colEnds.length;
    colEnds[col] = to(item);
    const after = sorted.find((x) => from(x) >= to(item));
    cluster.push({ ...item, col, cols: 0, ...(after && { next: new Date(from(after)) }) });
    clusterEnd = Math.max(clusterEnd, to(item));
  }
  flush();
  return out;
}

const onDay = (occ: readonly Occurrence[], day: Date, tz: string): Occurrence[] =>
  occ.filter((o) => touchesDay(wallSpan(o, tz), day));

/** The time grid's all-day row: for each day, the long and all-day occurrences on it. */
export const allDayRowItems = (days: readonly Date[], occ: readonly Occurrence[], tz: string): Occurrence[][] => {
  const long = occ.filter(isAllDayRow);
  return days.map((d) => onDay(long, d, tz));
};

/** The time grid's columns: for each day, its timed occurrences and `extra[day]` blocks placed side by side. */
export const timedColumnItems = <X extends Span & { travelStart?: Date } = never>(
  days: readonly Date[],
  occ: readonly Occurrence[],
  tz: string,
  extra: readonly (readonly X[])[] = [],
): Placed<TimedItem | X>[][] => {
  const timed = occ
    .filter((o) => !isAllDayRow(o))
    .map((o): TimedItem => {
      const span = wallSpan(o, tz);
      return {
        kind: 'event',
        o,
        ...span,
        travelStart: new Date(span.start.getTime() - (o.travelMinutes ?? 0) * 60_000),
      };
    });
  return days.map((d, i) =>
    layoutColumns<TimedItem | X>([...timed.filter((x) => touchesDay(x, d)), ...(extra[i] ?? [])]),
  );
};

/** A month cell's occurrences: all-day ones first, then by start. */
export const monthCellItems = (days: readonly Date[], occ: readonly Occurrence[], tz: string): Occurrence[][] =>
  days.map((d) =>
    onDay(occ, d, tz).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start)),
  );

/** The YYYY-MM-DD dates that have at least one occurrence, for the year view's dots. */
export function busyDates(occ: readonly Occurrence[], tz: string): Set<string> {
  const busy = new Set<string>();
  for (const o of occ) {
    const { start, end } = wallSpan(o, tz);
    // Mark each day the occurrence touches; the guard keeps a runaway span from looping long.
    for (let d = startOfDay(start), n = 0; (d < end || n === 0) && n < 400; d = addDays(d, 1), n++) {
      busy.add(isoDate(d));
    }
  }
  return busy;
}

/** The agenda: days that have occurrences, each with its occurrences. */
export const agendaGroups = (days: readonly Date[], occ: readonly Occurrence[], tz: string): AgendaGroup[] =>
  days.map((day) => ({ day, items: onDay(occ, day, tz) })).filter((g) => g.items.length > 0);
