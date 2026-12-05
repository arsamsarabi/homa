// A VTIMEZONE for an IANA zone, built from the platform's time-zone data (Temporal), so the TZIDs
// Homa writes come with the definition RFC 5545 asks for and strict clients place times right.
//
// It covers what the event needs: the offset in force at its first time, each clock change up to
// its last written time, and for a series, the zone's yearly rule from then on (two observances
// with an RRULE) when its clock changes follow one; otherwise ten more years of explicit changes.
import ICAL from 'ical.js';

type Change = { at: Temporal.ZonedDateTime; from: number; to: number };

const NS_PER_S = 1_000_000_000;
const YEARS_CHECKED = 10;

/** A UTC offset in nanoseconds as an ical.js offset ("+0330", "-0500"). */
function offset(ns: number): ICAL.UtcOffset {
  return ICAL.UtcOffset.fromSeconds(Math.round(ns / NS_PER_S));
}

/** The wall-clock time a change starts at, in the offset it changes from. */
function wall(c: Change): Temporal.ZonedDateTime {
  return c.at.toInstant().add({ nanoseconds: c.from }).toZonedDateTimeISO('UTC');
}

/** The wall-clock time just before a change, in the offset it changes from (RFC 5545 3.6.5). */
function localStart(c: Change): ICAL.Time {
  const w = wall(c);
  return ICAL.Time.fromData({
    year: w.year,
    month: w.month,
    day: w.day,
    hour: w.hour,
    minute: w.minute,
    second: w.second,
  });
}

function observance(c: Change, rrule?: string): ICAL.Component {
  const o = new ICAL.Component(c.to > c.from ? 'daylight' : 'standard');
  o.addPropertyWithValue('dtstart', localStart(c));
  o.addPropertyWithValue('tzoffsetfrom', offset(c.from));
  o.addPropertyWithValue('tzoffsetto', offset(c.to));
  if (rrule) o.addPropertyWithValue('rrule', ICAL.Recur.fromString(rrule));
  return o;
}

/** The change that happens at `at` (the zone's offset just before and from then on). */
function changeAt(at: Temporal.ZonedDateTime): Change {
  return { at, from: at.subtract({ nanoseconds: 1 }).offsetNanoseconds, to: at.offsetNanoseconds };
}

/** Clock changes after `from`, up to and including `until`. */
function changes(tz: string, from: Temporal.Instant, until: Temporal.Instant): Change[] {
  const out: Change[] = [];
  let at = from.toZonedDateTimeISO(tz).getTimeZoneTransition('next');
  while (at && Temporal.Instant.compare(at.toInstant(), until) <= 0) {
    out.push(changeAt(at));
    at = at.getTimeZoneTransition('next');
  }
  return out;
}

const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** What must match every year under one yearly rule: month, weekday, time of day and offsets. */
function shape(c: Change): string {
  const w = wall(c);
  return `${w.month} ${w.dayOfWeek} ${w.hour}:${w.minute}:${w.second} ${c.from} ${c.to}`;
}

/**
 * The yearly RRULE for one change across years, as the zone data states it: the 1st (or 2nd…) or
 * last weekday of the month, or the weekday in a 7-day window, as Chile's "first Sunday on or after
 * 2 April" (BYDAY=SU;BYMONTHDAY=2,…,8). Null when the years don't follow one.
 */
function yearlyRule(years: readonly Change[]): string | null {
  const [first] = years;
  if (!first || years.some((c) => shape(c) !== shape(first))) return null;
  const w = wall(first);
  const day = DAYS[w.dayOfWeek - 1];
  const days = years.map((c) => wall(c).day);
  const base = `FREQ=YEARLY;BYMONTH=${w.month};BYDAY=`;
  const nth = Math.ceil((days[0] ?? 1) / 7);
  if (days.every((x) => Math.ceil(x / 7) === nth)) return `${base}${nth}${day}`;
  if (years.every((c) => wall(c).day + 7 > wall(c).daysInMonth)) return `${base}-1${day}`;
  const lo = Math.min(...days);
  if (Math.max(...days) - lo > 6) return null;
  return `${base}${day};BYMONTHDAY=${Array.from({ length: 7 }, (_, i) => lo + i).join(',')}`;
}

/** One yearly RRULE per change in a year, if the next YEARS_CHECKED years all follow them. */
function yearlyRules(tail: readonly Change[]): Array<{ change: Change; rule: string }> | null {
  const firstYear = tail[0]?.at.year;
  if (firstYear === undefined) return null;
  const perYear = tail.filter((c) => c.at.year === firstYear).length;
  if (tail.length !== perYear * YEARS_CHECKED) return null;
  const out: Array<{ change: Change; rule: string }> = [];
  for (let i = 0; i < perYear; i++) {
    const years = tail.filter((_, j) => j % perYear === i);
    if (years.some((c, y) => c.at.year !== firstYear + y)) return null;
    const rule = yearlyRule(years);
    if (!rule) return null;
    out.push({ change: years[0] as Change, rule });
  }
  return out;
}

/**
 * A VTIMEZONE for `tz` covering `first` to `last`, and the years after when `recurring`.
 * @example vtimezone('Europe/London', start, end, true) // VTIMEZONE with STANDARD and DAYLIGHT rules
 */
export function vtimezone(tz: string, first: Date, last: Date, recurring: boolean): ICAL.Component {
  const c = new ICAL.Component('vtimezone');
  c.addPropertyWithValue('tzid', tz);
  const from = Temporal.Instant.fromEpochMilliseconds(first.getTime());
  const until = Temporal.Instant.fromEpochMilliseconds(last.getTime());

  // The offset in force at the first time: the change that set it, or a fixed one since 1970.
  const prior = from.toZonedDateTimeISO(tz).add({ nanoseconds: 1 }).getTimeZoneTransition('previous');
  const startZdt = from.toZonedDateTimeISO(tz);
  const opening: Change = prior
    ? changeAt(prior)
    : {
        at: Temporal.ZonedDateTime.from({ timeZone: tz, year: 1970, month: 1, day: 1 }),
        from: startZdt.offsetNanoseconds,
        to: startZdt.offsetNanoseconds,
      };
  c.addSubcomponent(observance(opening));
  for (const ch of changes(tz, from, until)) c.addSubcomponent(observance(ch));

  if (recurring) {
    // From 1 January after the last written time: explicit changes up to then, then whole years.
    const year = until.toZonedDateTimeISO(tz).year + 1;
    const jan1 = (y: number): Temporal.Instant =>
      Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: 1, day: 1 }).toInstant();
    const before = jan1(year).subtract({ nanoseconds: 1 });
    for (const ch of changes(tz, until, before)) c.addSubcomponent(observance(ch));
    const tail = changes(tz, before, jan1(year + YEARS_CHECKED).subtract({ nanoseconds: 1 }));
    const rules = yearlyRules(tail);
    if (rules) for (const { change, rule } of rules) c.addSubcomponent(observance(change, rule));
    else for (const ch of tail) c.addSubcomponent(observance(ch));
  }
  return c;
}
