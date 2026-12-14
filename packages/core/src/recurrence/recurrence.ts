// Expands a recurring event into occurrences. See docs/product/architecture.md
// ("Recurrence and the expansion cache" and "Phase 1 spike results").
//
// The RRULE is walked in floating local time with ical.js, and each local start is then placed
// in the event's IANA zone with Temporal. That keeps "09:00 every Monday" at 09:00 across
// clock changes without needing a VTIMEZONE, which many feeds leave out.
import ICAL from 'ical.js';
import { calendarDay, isRepeatCalendar, occurrenceDay, onWallDate, type RepeatCalendar, wallDate } from '../time';

export type Series = {
  start: Date;
  end: Date;
  /** IANA zone the event was authored in. All-day events use UTC. */
  tz: string;
  /** RRULE value without the "RRULE:" prefix, or null for a single event. */
  rrule: string | null;
  /** Original starts of cancelled occurrences. */
  exdates: Date[];
  /** Extra occurrence starts (RDATE) beside the RRULE's; they take the series' duration. */
  rdates?: Date[];
  /**
   * Yearly date in this second calendar. Null or omitted: Gregorian, the RRULE's own year.
   * Only Jalali, Hebrew, Korean (Dangi) and Indian national.
   */
  repeatCalendar?: RepeatCalendar | null;
};

export type Occurrence = {
  /** The occurrence's original start: the RECURRENCE-ID that overrides and EXDATEs refer to. */
  recurrenceId: Date;
  start: Date;
  end: Date;
};

/** Upper bound on occurrences produced for one series in one call, counted from near `from` for rules that step a fixed amount. */
export const MAX_OCCURRENCES = 10_000;

/** Throws if `rrule` isn't a usable RRULE value. */
export function parseRrule(rrule: string): ICAL.Recur {
  const value = rrule.replace(/^RRULE:/i, '').trim();
  const recur = ICAL.Recur.fromString(value);
  if (!recur.freq) throw new Error('RRULE needs FREQ');
  return recur;
}

/** True if `tz` is an IANA time zone this runtime knows. */
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const toLocal = (d: Date, tz: string): Temporal.PlainDateTime =>
  Temporal.Instant.fromEpochMilliseconds(d.getTime()).toZonedDateTimeISO(tz).toPlainDateTime();

// RFC 5545 3.3.5: a local time skipped by a clock change moves forward by the gap ('compatible').
const toInstant = (t: ICAL.Time, tz: string): Date =>
  new Date(
    Temporal.PlainDateTime.from({
      year: t.year,
      month: t.month,
      day: t.day,
      hour: t.hour,
      minute: t.minute,
      second: t.second,
    }).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds,
  );

const floating = (p: Temporal.PlainDateTime): ICAL.Time =>
  ICAL.Time.fromData({ year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second });

/** Wall-clock minutes between occurrences of a FREQ that steps a fixed amount. */
const STEP_MINUTES: Partial<Record<string, number>> = { MINUTELY: 1, HOURLY: 60, DAILY: 1440, WEEKLY: 10_080 };
/** Clock changes can move a local time by an hour, so stop short of `before` by more than that. */
const SKIP_MARGIN_MINUTES = 120;

/**
 * Where to start iterating so the rule's occurrences before `before` (local) are skipped: the
 * series' start moved on by whole steps, with COUNT reduced to match. Only rules with no BY* parts
 * step a fixed amount; the rest start at the series' start. Null when COUNT runs out first.
 */
function skipTo(
  recur: ICAL.Recur,
  start: Temporal.PlainDateTime,
  before: Temporal.PlainDateTime,
): Temporal.PlainDateTime | null {
  const unit = STEP_MINUTES[recur.freq];
  if (!unit || Object.keys(recur.parts).length) return start;
  const step = unit * (recur.interval || 1);
  const minutes = start.until(before, { largestUnit: 'minutes' }).minutes;
  const steps = Math.floor((minutes - SKIP_MARGIN_MINUTES) / step);
  if (steps <= 0) return start;
  if (recur.count) {
    if (steps >= recur.count) return null;
    recur.count -= steps;
  }
  return start.add({ minutes: steps * step });
}

/** True when the RRULE is a yearly rule a second calendar can hold: FREQ=YEARLY, optional INTERVAL, COUNT, UNTIL. */
export function isYearlyCalendarRule(rrule: string | null | undefined): boolean {
  if (!rrule) return false;
  try {
    const recur = parseRrule(rrule);
    if (recur.freq !== 'YEARLY') return false;
    return Object.keys(recur.parts).every((k) => k === 'INTERVAL' || k === 'COUNT' || k === 'UNTIL');
  } catch {
    return false;
  }
}

/** Occurrences of a yearly second-calendar series. */
function expandYearlyCalendar(series: Series, cal: RepeatCalendar, to: Date, limit: number): Date[] {
  const startDay = wallDate(series.start, series.tz);
  const origin = calendarDay(cal, startDay);
  const recur = series.rrule ? parseRrule(series.rrule) : null;
  const interval = Math.max(1, recur?.interval || 1);
  const count = recur?.count ?? null;
  let until: Date | null = null;
  if (recur?.until) {
    until = recur.until.isDate
      ? new Date(Date.UTC(recur.until.year, recur.until.month - 1, recur.until.day, 23, 59, 59))
      : recur.until.toJSDate();
  }
  const out: Date[] = [];
  for (let n = 0, year = origin.year; n < limit + (count ?? 0) + 8; n++, year += interval) {
    if (count !== null && n >= count) break;
    const day = occurrenceDay(cal, year, origin.month, origin.day);
    if (!day) continue;
    const start = onWallDate(day, series.start, series.tz);
    if (until && start > until) break;
    if (start >= to && out.length) break;
    out.push(start);
    if (out.length >= limit + 20) break;
  }
  return out;
}

/** Occurrences of `series` that overlap [from, to), oldest first, without cancelled ones. */
export function expand(series: Series, from: Date, to: Date, limit = MAX_OCCURRENCES): Occurrence[] {
  const duration = series.end.getTime() - series.start.getTime();
  // Starts by epoch ms, so an RDATE that repeats an RRULE occurrence counts once.
  const starts = new Map<number, Date>();
  for (const d of series.rdates ?? []) if (d < to) starts.set(d.getTime(), d);

  const yearlyCal = isRepeatCalendar(series.repeatCalendar) ? series.repeatCalendar : null;
  if (!series.rrule) {
    starts.set(series.start.getTime(), series.start);
  } else if (yearlyCal && isYearlyCalendarRule(series.rrule)) {
    for (const start of expandYearlyCalendar(series, yearlyCal, to, limit)) starts.set(start.getTime(), start);
  } else {
    const recur = parseRrule(series.rrule);
    // UNTIL is UTC (or a date) while we iterate in floating local time, so move it into the zone.
    if (recur.until) {
      const until = recur.until.isDate ? recur.until : floating(toLocal(recur.until.toJSDate(), series.tz));
      recur.until = until;
    }
    // Start near `from`, so an hourly or minutely rule (or a daily one from decades ago) doesn't
    // spend the limit before the range.
    const first = skipTo(
      recur,
      toLocal(series.start, series.tz),
      toLocal(new Date(from.getTime() - duration), series.tz),
    );
    const it = first && recur.iterator(floating(first));
    for (let next = it?.next(), seen = 0; it && next && seen < limit; next = it.next(), seen++) {
      const start = toInstant(next, series.tz);
      if (start >= to) break;
      starts.set(start.getTime(), start);
    }
  }

  const skip = new Set(series.exdates.map((d) => d.getTime()));
  return [...starts.values()]
    .sort((a, b) => a.getTime() - b.getTime())
    .map((start) => ({ recurrenceId: start, start, end: new Date(start.getTime() + duration) }))
    .filter((o) => o.end > from && !skip.has(o.start.getTime()))
    .slice(0, limit);
}

/** The series' RRULE ended just before `at`: for "this and following" edits and deletes. */
export function endBefore(rrule: string, at: Date): string {
  const recur = parseRrule(rrule);
  recur.count = null;
  recur.until = ICAL.Time.fromJSDate(new Date(at.getTime() - 1000), true);
  return recur.toString();
}

/** The RRULE for the part of a series from `at` on: COUNT reduced by the occurrences before it. */
export function continueFrom(series: Series & { rrule: string }, at: Date): string {
  const recur = parseRrule(series.rrule);
  if (recur.count) {
    const before = expand({ ...series, exdates: [], rdates: [] }, series.start, at).length;
    recur.count = Math.max(1, recur.count - before);
  }
  return recur.toString();
}
