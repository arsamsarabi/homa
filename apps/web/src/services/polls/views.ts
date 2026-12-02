// Poll views (calendar heatmap and people Gantt): who gets which colour, and how full each cell is.
import { type Level, paintCells } from '@homa/core/polls';
import type { Occurrence, Poll, PollCandidate } from '@/schemas';
import { minutesFrom, startOfDay, touchesDay, wallSpan } from '@/services/dates';
import { wallOf } from '@/services/zones';
import { LEVEL_OF, type PaintCell, paintDefOf, paintLayout } from './polls';

export const PERSON_PALETTE = [
  'blue',
  'orange',
  'teal',
  'violet',
  'lime',
  'red',
  'cyan',
  'pink',
  'yellow',
  'indigo',
] as const;
export type PersonColor = { color: (typeof PERSON_PALETTE)[number]; initials: string };

/** Up to two first letters of a label's words; works for Persian too, which has no case. */
const initialsOf = (label: string): string =>
  label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? '')
    .join('') || '?';

/** Each participant's colour and initials, in the poll's people order (organizer first). */
export function personColors(poll: Poll): Map<string, PersonColor> {
  const people = poll.participants;
  // Members match by account id; a guest's view hides it (organizer.id is null, userIds are null), so match the name.
  const org =
    people.find((p) => !p.guest && p.userId !== null && p.userId === poll.organizer.id) ??
    people.find((p) => !p.guest && p.name === poll.organizer.name) ??
    people.find((p) => !p.guest);
  const ordered = org ? [org, ...people.filter((p) => p !== org)] : people;
  return new Map(
    ordered.map((p, i) => [
      p.id,
      {
        color: PERSON_PALETTE[i % PERSON_PALETTE.length] as PersonColor['color'],
        initials: initialsOf(p.name || p.email || ''),
      },
    ]),
  );
}

export type HeatCell = {
  /** Cell start (ms): a slot start, a day's midnight in the poll zone, or a half-hour. */
  at: number;
  end: number;
  /** For slot polls. */
  slotId: string | null;
  free: string[];
  maybe: string[];
  cannot: string[];
  unknown: string[];
  points: number;
};

const HALF_HOUR = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Per-cell availability: a cell per slot, per day (trips) or per half hour (windows). */
export function pollHeat(poll: Poll): { cells: HeatCell[]; total: number } {
  const ids = poll.participants.map((p) => p.id);
  const total = ids.length;
  const def = paintDefOf(poll);
  if (!def) {
    const answers = new Map(poll.answers.map((a) => [a.participantId, a]));
    return {
      total,
      cells: poll.slots.map((s) => {
        const free = ids.filter((id) => answers.get(id)?.ranked.includes(s.id));
        const cannot = ids.filter((id) => answers.get(id)?.cannot.includes(s.id));
        return {
          at: Date.parse(s.start),
          end: Date.parse(s.end),
          slotId: s.id,
          free,
          maybe: [],
          cannot,
          unknown: ids.filter((id) => !free.includes(id) && !cannot.includes(id)),
          points: free.length,
        };
      }),
    };
  }
  // One char per cell of paintCells(def), so index the strings instead of building a map per person.
  const levels = new Map(poll.marks.map((m) => [m.participantId, m.levels]));
  const starts = paintCells(def).map((d) => d.getTime());
  return {
    total,
    cells: starts.map((at, i) => {
      const by = { free: [] as string[], maybe: [] as string[], cannot: [] as string[], unknown: [] as string[] };
      for (const id of ids) by[LEVEL_OF[levels.get(id)?.[i] ?? '-'] ?? 'unknown'].push(id);
      return {
        at,
        end: def.mode === 'window' ? at + HALF_HOUR : (starts[i + 1] ?? at + DAY_MS),
        slotId: null,
        ...by,
        points: by.free.length + by.maybe.length / 2,
      };
    }),
  };
}

const LEVELS = ['free', 'maybe', 'cannot', 'unknown'] as const;
const lookups = new WeakMap<HeatCell, Map<string, Level | 'unknown'>>();

/** A person's level in a cell, from a lookup built once per cell (cells stay the same object while the poll does). */
export function levelIn(cell: HeatCell, id: string): Level | 'unknown' {
  let m = lookups.get(cell);
  if (!m) {
    m = new Map();
    for (const l of LEVELS) for (const x of cell[l]) m.set(x, l);
    lookups.set(cell, m);
  }
  return m.get(id) ?? 'unknown';
}

/** What Show and the Everyone row select: a candidate (trips, windows) or a slot. */
export type PollSelection = { start: string; end: string; nights?: number | null; slotId?: string };

/** Whether a selection covers `[at, end)`: the same slot, or an overlapping candidate. */
export const selects = (s: PollSelection | null, at: number, end: number, slotId: string | null): boolean =>
  !!s && (s.slotId ? s.slotId === slotId : at < Date.parse(s.end) && end > Date.parse(s.start));

/** The heat ramp step for a cell: 0 only when nobody can come, 5 only when everybody can. */
export function heatStep(points: number, total: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (points <= 0 || total <= 0) return 0;
  if (points >= total) return 5;
  return (1 + Math.floor((points / total) * 4)) as 1 | 2 | 3 | 4;
}

/** A heat cell on the calendar: its wall day (a UTC midnight) and its minute of that day (0 for trips). */
export type CalendarSpot = { cell: HeatCell; day: Date; minute: number };

/** Places `pollHeat` cells on wall days: painted polls in the poll's zone, slot polls in `tz` (the viewer's). */
export function calendarSpots(poll: Poll, cells: readonly HeatCell[], tz: string): CalendarSpot[] {
  const def = paintDefOf(poll);
  if (def) {
    // pollHeat and paintLayout both walk paintCells(def), so the indexes line up.
    const layout = paintLayout(def);
    return cells.map((cell, i): CalendarSpot => {
      const p = layout[i] as PaintCell;
      return { cell, day: p.day, minute: def.mode === 'window' ? def.dayFrom + p.slot * 30 : 0 };
    });
  }
  return cells.map((cell): CalendarSpot => {
    const wall = wallOf(new Date(cell.at), tz);
    const day = startOfDay(wall);
    return { cell, day, minute: minutesFrom(day, wall) };
  });
}

/** Your events in a spot: on a day cell (trips, in `tz`) any that touch the day; in a timed cell, timed ones that overlap it. */
export function eventsIn(events: readonly Occurrence[], spot: CalendarSpot, daily: boolean, tz: string): Occurrence[] {
  return events.filter((o) =>
    daily
      ? touchesDay(wallSpan(o, tz), spot.day)
      : !o.allDay && Date.parse(o.start) < spot.cell.end && Date.parse(o.end) > spot.cell.at,
  );
}

/** Up to three of the best candidates (the server sends them best first) that include the instant `at`. */
export const candidatesAt = (poll: Poll, at: number): PollCandidate[] =>
  poll.candidates.filter((c) => Date.parse(c.start) <= at && at < Date.parse(c.end)).slice(0, 3);

/** Everyone needed can come: no required person can't, and free + maybe reach the quorum (everyone when unset). */
export function overlaps(poll: Poll, cell: HeatCell): boolean {
  const required = new Set(poll.participants.filter((p) => p.required).map((p) => p.id));
  return (
    !cell.cannot.some((id) => required.has(id)) &&
    cell.free.length + cell.maybe.length >= (poll.quorum ?? poll.participants.length)
  );
}

/** A People view column: one heat cell, or a window's whole day of half hours. `day` is its wall day. */
export type PeopleColumn = { at: number; end: number; day: Date; cells: HeatCell[] };

/** Columns for the People view: a cell each, but windows by day, or the half hours of `zoom` (a wall day, ms). */
export function peopleColumns(poll: Poll, cells: readonly HeatCell[], tz: string, zoom: number | null): PeopleColumn[] {
  const spots = calendarSpots(poll, cells, tz);
  const one = (s: CalendarSpot): PeopleColumn => ({ at: s.cell.at, end: s.cell.end, day: s.day, cells: [s.cell] });
  if (poll.mode !== 'window') return spots.map(one);
  if (zoom !== null) return spots.filter((s) => s.day.getTime() === zoom).map(one);
  const days = new Map<number, PeopleColumn>();
  for (const s of spots) {
    const col = days.get(s.day.getTime());
    if (col) {
      col.cells.push(s.cell);
      col.end = s.cell.end;
    } else days.set(s.day.getTime(), one(s));
  }
  return [...days.values()];
}
