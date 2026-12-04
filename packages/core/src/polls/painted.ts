// Painted polls (trips and windows): people mark days or half-hours free, maybe or can't, and Homa
// ranks every trip or start time that fits the rules. Pure, so the server and the web app agree.
// See docs/design/phase-7c-poll-modes.md ("Scoring").
import { POLL_LIMITS } from './polls';

export type Level = 'free' | 'maybe' | 'cannot';
export type PersonLevel = Level | 'unknown';

/** A painted poll's rules. Dates are ISO calendar days in `tz`, both ends included. */
export type PaintDef =
  | {
      mode: 'trip';
      from: string;
      to: string;
      tz: string;
      minNights: number;
      maxNights: number;
      /** Allowed start weekdays as bits, bit 0 = Sunday; null = any. */
      startDays: number | null;
      /** The trip must cover a Saturday night. */
      weekend: boolean;
    }
  | {
      mode: 'window';
      from: string;
      to: string;
      tz: string;
      /** Daily hours, minutes after midnight. */
      dayFrom: number;
      dayTo: number;
      durationMinutes: number;
    };

/** A trip or start time: the cells it covers, and for trips the nights. */
export type Candidate = { start: Date; end: Date; nights: number | null; cells: Date[] };

export type Person = { participantId: string; required: boolean; marks: ReadonlyMap<number, Level> };

export type CandidateResult = {
  start: Date;
  end: Date;
  nights: number | null;
  points: number;
  free: string[];
  maybe: string[];
  cannot: string[];
  unknown: string[];
  eligible: boolean;
  reason: { requiredCannot: string[] } | { needed: number; have: number } | null;
};

const HALF_HOUR = 30 * 60_000;

function days(from: string, to: string): Temporal.PlainDate[] {
  const out: Temporal.PlainDate[] = [];
  for (
    let d = Temporal.PlainDate.from(from);
    Temporal.PlainDate.compare(d, Temporal.PlainDate.from(to)) <= 0;
    d = d.add({ days: 1 })
  )
    out.push(d);
  return out;
}

const midnight = (d: Temporal.PlainDate, tz: string): Date =>
  new Date(d.toZonedDateTime({ timeZone: tz }).epochMilliseconds);

/** The instant `minutes` after local midnight on `d`, or null when that wall time doesn't exist. */
function wallAt(d: Temporal.PlainDate, minutes: number, tz: string): Date | null {
  const wall = d.toPlainDateTime().add({ minutes });
  const z = wall.toZonedDateTime(tz, { disambiguation: 'compatible' });
  // Skip times a clock change jumps over: they come back as a different wall time.
  return Temporal.PlainDateTime.compare(z.toPlainDateTime(), wall) === 0 ? new Date(z.epochMilliseconds) : null;
}

/** Every cell people can paint: each day's midnight (trips), or each half-hour inside the daily hours (windows). */
export function paintCells(def: PaintDef): Date[] {
  if (def.mode === 'trip') return days(def.from, def.to).map((d) => midnight(d, def.tz));
  const out = new Map<number, Date>();
  for (const d of days(def.from, def.to))
    for (let m = def.dayFrom; m < def.dayTo; m += 30) {
      const at = wallAt(d, m, def.tz);
      if (at) out.set(at.getTime(), at);
    }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Every trip (start day × nights) or start time that fits the rules, in start order. */
export function paintCandidates(def: PaintDef): Candidate[] {
  const all = days(def.from, def.to);
  const out: Candidate[] = [];
  if (def.mode === 'trip') {
    for (const [i, first] of all.entries()) {
      if (def.startDays !== null && !(def.startDays & (1 << (first.dayOfWeek % 7)))) continue;
      for (let n = def.minNights; n <= def.maxNights && i + n < all.length; n++) {
        const covered = all.slice(i, i + n + 1);
        // A Saturday night: a covered Saturday that isn't the last day.
        if (def.weekend && !covered.slice(0, -1).some((d) => d.dayOfWeek === 6)) continue;
        out.push({
          start: midnight(first, def.tz),
          end: midnight(first.add({ days: n + 1 }), def.tz),
          nights: n,
          cells: covered.map((d) => midnight(d, def.tz)),
        });
      }
    }
    return out;
  }
  const length = def.durationMinutes * 60_000;
  const paintable = new Set(paintCells(def).map((c) => c.getTime()));
  for (const d of all)
    for (let m = def.dayFrom; m + def.durationMinutes <= def.dayTo; m += 30) {
      const start = wallAt(d, m, def.tz);
      if (!start) continue;
      const cells: Date[] = [];
      for (let t = start.getTime(); t < start.getTime() + length; t += HALF_HOUR) cells.push(new Date(t));
      // A span over the repeated autumn hour has cells nobody can paint; leave it out.
      if (cells.every((c) => paintable.has(c.getTime())))
        out.push({ start, end: new Date(start.getTime() + length), nights: null, cells });
    }
  return out;
}

/** One person's level for a candidate: can't beats unknown beats maybe beats free. */
export function personOn(cells: readonly Date[], marks: ReadonlyMap<number, Level>): PersonLevel {
  let level: PersonLevel = 'free';
  for (const c of cells) {
    const m = marks.get(c.getTime());
    if (m === 'cannot') return 'cannot';
    if (!m) level = 'unknown';
    else if (m === 'maybe' && level === 'free') level = 'maybe';
  }
  return level;
}

/**
 * The best `max` candidates: eligible ones first (no required person can't, and free + maybe reach
 * the quorum, or everyone when null), then by points (free 1, maybe ½), fewer maybes, more nights,
 * and the earlier start.
 */
export function rankCandidates(
  candidates: readonly Candidate[],
  people: readonly Person[],
  quorum: number | null,
  max: number = POLL_LIMITS.candidates,
): CandidateResult[] {
  const needed = quorum ?? people.length;
  const results = candidates.map((c): CandidateResult => {
    const by: Record<PersonLevel, string[]> = { free: [], maybe: [], cannot: [], unknown: [] };
    for (const p of people) by[personOn(c.cells, p.marks)].push(p.participantId);
    const cannot = new Set(by.cannot);
    const requiredCannot = people.filter((p) => p.required && cannot.has(p.participantId)).map((p) => p.participantId);
    const have = by.free.length + by.maybe.length;
    const reason = requiredCannot.length ? { requiredCannot } : have < needed ? { needed, have } : null;
    return {
      start: c.start,
      end: c.end,
      nights: c.nights,
      points: by.free.length + by.maybe.length / 2,
      ...by,
      eligible: !reason,
      reason,
    };
  });
  results.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.points - a.points ||
      a.maybe.length - b.maybe.length ||
      (b.nights ?? 0) - (a.nights ?? 0) ||
      a.start.getTime() - b.start.getTime(),
  );
  return results.slice(0, max);
}
