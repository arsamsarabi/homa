// Yearly repeats on a second calendar (Jalali, Hebrew, Korean Dangi, Indian national). Days are
// wall dates (UTC midnights). Intl does the calendar maths: a day is found by walking, so there
// is no calendar arithmetic. Year-only calendars (Japanese era, Minguo, Thai Buddhist) cannot
// hold a yearly date.

const DAY = 86_400_000;

/** Calendars that can hold a yearly date. Matches the day-and-month second calendars. */
export const REPEAT_CALENDARS = ['jalali', 'hebrew', 'dangi', 'indian'] as const;
export type RepeatCalendar = (typeof REPEAT_CALENDARS)[number];

export const isRepeatCalendar = (v: unknown): v is RepeatCalendar =>
  typeof v === 'string' && (REPEAT_CALENDARS as readonly string[]).includes(v);

/** A day in one of those calendars. `month` is Intl's English name, or "4"/"4bis" for Korean. */
export type CalendarDay = { year: number; month: string; day: number };

const INTL: Record<RepeatCalendar, string> = {
  jalali: 'persian',
  hebrew: 'hebrew',
  dangi: 'dangi',
  indian: 'indian',
};

const fmt = (cal: RepeatCalendar, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(`en-u-ca-${INTL[cal]}-nu-latn`, { ...o, timeZone: 'UTC' });

const readers = new Map<RepeatCalendar, (d: Date) => CalendarDay>();

function reader(cal: RepeatCalendar): (d: Date) => CalendarDay {
  let read = readers.get(cal);
  if (!read) {
    const f = fmt(cal, {
      year: 'numeric',
      month: cal === 'dangi' || cal === 'jalali' || cal === 'indian' ? 'numeric' : 'long',
      day: 'numeric',
    });
    read = (d: Date): CalendarDay => {
      const p: Record<string, string> = {};
      for (const { type, value } of f.formatToParts(d)) p[type] = value;
      // Dangi has relatedYear (the Gregorian year the Korean year starts in), not year.
      const year = Number.parseInt(p.year ?? p.relatedYear ?? '', 10);
      return { year, month: p.month ?? '', day: Number(p.day) };
    };
    readers.set(cal, read);
  }
  return read;
}

/** The calendar year, month and day of a wall date. */
export const calendarDay = (cal: RepeatCalendar, day: Date): CalendarDay => reader(cal)(day);

/** Gregorian year to start walking from, a little before the calendar year begins. */
function walkFrom(cal: RepeatCalendar, year: number): number {
  if (cal === 'jalali') return Date.UTC(year + 621, 1, 1);
  if (cal === 'hebrew') return Date.UTC(year - 3761, 7, 1);
  if (cal === 'indian') return Date.UTC(year + 78, 2, 1);
  // Dangi relatedYear: Korean New Year falls in January or February of that Gregorian year.
  return Date.UTC(year - 1, 11, 1);
}

function sameMonth(a: string, b: string): boolean {
  return a === b;
}

/** The last day of `month` in `year`, or of the corresponding non-leap month when that month is gone. */
function lastDayOf(cal: RepeatCalendar, year: number, month: string): Date | undefined {
  const read = reader(cal);
  const from = walkFrom(cal, year);
  let last: Date | undefined;
  let lastFallback: Date | undefined;
  const fallback =
    month === 'Adar II' || month === 'Adar I' ? 'Adar' : month.endsWith('bis') ? month.slice(0, -3) : month;
  for (let i = 0; i < 450; i++) {
    const d = new Date(from + i * DAY);
    const p = read(d);
    if (p.year !== year) {
      if (last || lastFallback) break;
      continue;
    }
    if (sameMonth(p.month, month)) last = d;
    else if (fallback !== month && sameMonth(p.month, fallback)) lastFallback = d;
  }
  return last ?? lastFallback;
}

/**
 * The Gregorian wall date of `day` in `year` of `cal`, or the last valid day of that month when
 * the day is missing (30 Esfand in a common year, 30 Adar I in a common year).
 */
export function occurrenceDay(cal: RepeatCalendar, year: number, month: string, day: number): Date | undefined {
  const read = reader(cal);
  const from = walkFrom(cal, year);
  let lastInMonth: Date | undefined;
  for (let i = 0; i < 450; i++) {
    const d = new Date(from + i * DAY);
    const p = read(d);
    if (p.year !== year) {
      if (lastInMonth) break;
      continue;
    }
    if (!sameMonth(p.month, month)) continue;
    lastInMonth = d;
    if (p.day === day) return d;
  }
  return lastInMonth ?? lastDayOf(cal, year, month);
}

/** True when the occurrence landed on the last valid day because `day` is missing that year. */
export function wasClamped(cal: RepeatCalendar, seriesStart: Date, occurrence: Date): boolean {
  const orig = calendarDay(cal, seriesStart);
  const shown = calendarDay(cal, occurrence);
  return orig.day !== shown.day || orig.month !== shown.month;
}

/** The wall date (UTC midnight) of an instant in `tz`. All-day events use UTC. */
export function wallDate(instant: Date, tz: string): Date {
  const z = Temporal.Instant.fromEpochMilliseconds(instant.getTime()).toZonedDateTimeISO(tz);
  return new Date(Date.UTC(z.year, z.month - 1, z.day));
}

/** An instant at the wall time of `start` on wall date `day` in `tz`. */
export function onWallDate(day: Date, start: Date, tz: string): Date {
  const wall = Temporal.Instant.fromEpochMilliseconds(start.getTime()).toZonedDateTimeISO(tz);
  return new Date(
    Temporal.PlainDateTime.from({
      year: day.getUTCFullYear(),
      month: day.getUTCMonth() + 1,
      day: day.getUTCDate(),
      hour: wall.hour,
      minute: wall.minute,
      second: wall.second,
    }).toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds,
  );
}
