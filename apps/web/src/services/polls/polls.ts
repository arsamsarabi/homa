// A poll's rules on the web: how a slot reads, and how a ballot's three groups change.
import { type PaintDef, paintCells } from '@homa/core/polls';
import { i18n } from '@/lib/i18n';
import type { GuestPoll, Poll } from '@/schemas';
import { DAY, minutesFrom, startOfDay } from '@/services/dates';
import { wallOf } from '@/services/zones';

/** A slot as "Fri 5 Dec, 19:00 – 20:30" in `tz`. */
export function slotLabel(start: string, end: string, locale: string, tz: string): string {
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: tz });
  return `${day.format(new Date(start))}, ${time.format(new Date(start))} – ${time.format(new Date(end))}`;
}

/** A trip as "Fri 8 Aug – Tue 12 Aug · 4 nights" in `tz`; `end` is exclusive, so the last day shown is the day before. */
export function tripLabel(start: string, end: string, nights: number, lang: string, tz: string): string {
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
  const last = new Date(new Date(end).getTime() - DAY / 2); // half a day back is safe across a clock change
  return `${day.format(new Date(start))} – ${day.format(last)} · ${i18n.t('polls.nights', { count: nights, lng: lang })}`;
}

/** A paint cell: its instant (ms), its wall day (a UTC midnight) and its half-hour row in that day (0 for trips). */
export type PaintCell = { at: number; day: Date; slot: number };

/** The cells people paint for `def`, placed on wall days and half-hour rows. */
export function paintLayout(def: PaintDef): PaintCell[] {
  return paintCells(def).map((c): PaintCell => {
    const wall = wallOf(c, def.tz);
    const day = startOfDay(wall);
    return { at: c.getTime(), day, slot: def.mode === 'trip' ? 0 : (minutesFrom(day, wall) - def.dayFrom) / 30 };
  });
}

/** The cells a drag from `a` to `b` paints: the days between (trips), or the days × half hours between (windows). */
export function dragRun(cells: readonly PaintCell[], a: PaintCell, b: PaintCell): number[] {
  const inside = (x: number, p: number, q: number): boolean => Math.min(p, q) <= x && x <= Math.max(p, q);
  return cells
    .filter((c) => inside(c.day.getTime(), a.day.getTime(), b.day.getTime()) && inside(c.slot, a.slot, b.slot))
    .map((c) => c.at);
}

/** A day's column in a week that starts on `weekStart` (0 = Sunday). */
export const weekColumn = (day: Date, weekStart: number): number => (day.getUTCDay() - weekStart + 7) % 7;

/** Trip cells by month, then by week (starting on `weekStart`), for month grids. */
export function tripMonths(cells: readonly PaintCell[], weekStart: number): PaintCell[][][] {
  const months: PaintCell[][][] = [];
  let month = -1;
  for (const c of cells) {
    const m = c.day.getUTCFullYear() * 12 + c.day.getUTCMonth();
    if (m !== month) {
      months.push([]);
      month = m;
    }
    const weeks = months.at(-1) as PaintCell[][];
    if (!weeks.length || weekColumn(c.day, weekStart) === 0) weeks.push([]);
    (weeks.at(-1) as PaintCell[]).push(c);
  }
  return months;
}

/** A ballot in three groups: ranked best first, not ranked yet, and can't make it. */
export type Ballot = { ranked: string[]; unranked: string[]; cannot: string[] };

/** Your saved answer, or, before you've answered, the clashing slots under can't and the rest unranked. */
export function startBallot(poll: Poll | GuestPoll, prefill: readonly string[] = []): Ballot {
  const all = poll.slots.map((s) => s.id);
  const saved = poll.answers.find((a) => a.participantId === poll.me.participantId);
  const responded = poll.participants.find((p) => p.id === poll.me.participantId)?.responded;
  const ranked = responded ? (saved?.ranked ?? []) : [];
  const cannot = responded ? (saved?.cannot ?? []) : all.filter((id) => prefill.includes(id));
  return { ranked, cannot, unranked: all.filter((id) => !ranked.includes(id) && !cannot.includes(id)) };
}

const without = (b: Ballot, id: string): Ballot => ({
  ranked: b.ranked.filter((x) => x !== id),
  unranked: b.unranked.filter((x) => x !== id),
  cannot: b.cannot.filter((x) => x !== id),
});

/** Adds a slot to the end of the order. */
export const rank = (b: Ballot, id: string): Ballot => {
  const r = without(b, id);
  return { ...r, ranked: [...r.ranked, id] };
};

/** Moves a slot under "Can't make it". */
export const cannot = (b: Ballot, id: string): Ballot => {
  const r = without(b, id);
  return { ...r, cannot: [...r.cannot, id] };
};

/** Back to "Not ranked yet". */
export const unrank = (b: Ballot, id: string): Ballot => {
  const r = without(b, id);
  return { ...r, unranked: [...r.unranked, id] };
};

/** Moves a ranked slot one place up (-1) or down (+1); at either end nothing changes. */
export function move(b: Ballot, id: string, by: -1 | 1): Ballot {
  const i = b.ranked.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= b.ranked.length) return b;
  const ranked = [...b.ranked];
  [ranked[i], ranked[j]] = [ranked[j] as string, ranked[i] as string];
  return { ...b, ranked };
}

export type BallotGroup = keyof Ballot;

/** Puts a slot into `group` at `index` (a drag's drop), taking it out of wherever it was. */
export function drop(b: Ballot, id: string, group: BallotGroup, index: number): Ballot {
  const r = without(b, id);
  const list = [...r[group]];
  list.splice(Math.max(0, Math.min(index, list.length)), 0, id);
  return { ...r, [group]: list };
}

/** The editor's week grid: 07:00 to 23:00 in half hours. */
export const GRID = { fromMinute: 7 * 60, toMinute: 23 * 60, step: 30 } as const;

/**
 * Who is busy in each half hour of a week, keyed by "day:minute" (day 0–6 from `days[0]`). `days`
 * are wall dates in `tz`; `busy` intervals are instants.
 */
export function busyCells(
  days: readonly Date[],
  tz: string,
  busy: readonly { userId: string; busy: readonly { start: string; end: string }[] }[],
  toInstant: (wall: Date, tz: string) => Date,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  days.forEach((day, d) => {
    for (let m = GRID.fromMinute; m < GRID.toMinute; m += GRID.step) {
      const from = toInstant(new Date(day.getTime() + m * 60_000), tz).getTime();
      const to = from + GRID.step * 60_000;
      const who = busy
        .filter((p) => p.busy.some((b) => new Date(b.start).getTime() < to && new Date(b.end).getTime() > from))
        .map((p) => p.userId);
      if (who.length) out.set(`${d}:${m}`, who);
    }
  });
  return out;
}
