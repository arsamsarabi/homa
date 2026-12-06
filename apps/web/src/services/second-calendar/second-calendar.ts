// The second calendar beside the Gregorian one (docs/design/second-calendars.md): how its dates are
// written, the toolbar title, and the occasions it marks. Intl does the calendar maths; days are wall
// dates (UTC midnights).
import type { TFunction } from 'i18next';
import type { SecondaryCalendar, SecondaryCalendarScript, View } from '@/schemas';
import { addDays, type DayRange } from '@/services/dates';
import { type Occasion as PersianOccasion, occasionsOn as persianOccasions } from '@/services/jalali';

type Calendar = Exclude<SecondaryCalendar, 'none'>;

/** Intl's name for each calendar, the locale of its own script, and whether only its year differs. */
const CALENDARS: Record<Calendar, { intl: string; native: string; yearOnly?: true }> = {
  jalali: { intl: 'persian', native: 'fa-IR' },
  hebrew: { intl: 'hebrew', native: 'he-IL' },
  dangi: { intl: 'dangi', native: 'ko-KR' },
  indian: { intl: 'indian', native: 'hi-IN' },
  japanese: { intl: 'japanese', native: 'ja-JP', yearOnly: true },
  roc: { intl: 'roc', native: 'zh-TW', yearOnly: true },
  buddhist: { intl: 'buddhist', native: 'th-TH', yearOnly: true },
};

export const HEBREW_OCCASIONS = [
  'roshHashanah',
  'yomKippur',
  'sukkot',
  'hanukkah',
  'purim',
  'passover',
  'shavuot',
] as const;
export const KOREAN_OCCASIONS = ['seollal', 'chuseok'] as const;
export type Occasion = PersianOccasion | (typeof HEBREW_OCCASIONS)[number] | (typeof KOREAN_OCCASIONS)[number];

export type SecondCalendar = {
  /** The setting it came from ("hebrew"), so quick add can read dates in it. */
  calendar: Calendar;
  /** The day in this calendar, "25 Kislev"; null when it shares the Gregorian days (year-only calendars). */
  day: ((d: Date) => string) | null;
  /** The toolbar line: the date for a day view, else the months (or years) the view covers. */
  title: (view: View, date: Date, range: DayRange) => string;
  /** The occasions this calendar marks on a day. */
  occasions: (d: Date) => Occasion[];
  /** For the date picker: a day's month title and day number; null for year-only calendars. */
  month: MonthWriter | null;
};

export type MonthWriter = {
  /** "Azar 1405", "Kislev 5787": the month a day falls in. */
  title: (d: Date) => string;
  /** The day's number in this calendar, in the script's digits: "۱۵". */
  dayNumber: (d: Date) => string;
  /** The day's number as a number, to find where months start. */
  dayOf: (d: Date) => number;
};

const fmt = (locale: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
const part = (f: Intl.DateTimeFormat, d: Date, type: Intl.DateTimeFormatPartTypes): string =>
  f.formatToParts(d).find((p) => p.type === type)?.value ?? '';

// Hebrew months by their Intl English names: leap years renumber the months after Shevat.
const hebrewParts = fmt('en-u-ca-hebrew', { month: 'long', day: 'numeric' });
const hebrew = (d: Date): { month: string; day: number } => ({
  month: part(hebrewParts, d, 'month'),
  day: Number(part(hebrewParts, d, 'day')),
});

function hebrewOccasions(d: Date): Occasion[] {
  const { month, day } = hebrew(d);
  const out: Occasion[] = [];
  if (month === 'Tishri' && day <= 2) out.push('roshHashanah');
  if (month === 'Tishri' && day === 10) out.push('yomKippur');
  if (month === 'Tishri' && day === 15) out.push('sukkot');
  // Eight days from 25 Kislev, running into Tevet.
  for (let i = 0; i < 8; i++) {
    const h = hebrew(addDays(d, -i));
    if (h.month === 'Kislev' && h.day === 25) {
      out.push('hanukkah');
      break;
    }
  }
  if ((month === 'Adar' || month === 'Adar II') && day === 14) out.push('purim');
  if (month === 'Nisan' && day === 15) out.push('passover');
  if (month === 'Sivan' && day === 6) out.push('shavuot');
  return out;
}

// Korean months by number; Intl marks a leap month with "bis" ("4bis").
const dangiParts = fmt('en-u-ca-dangi', { month: 'numeric', day: 'numeric' });
export const dangi = (d: Date): { month: number; leap: boolean; day: number } => {
  const m = part(dangiParts, d, 'month');
  return { month: Number.parseInt(m, 10), leap: m.endsWith('bis'), day: Number(part(dangiParts, d, 'day')) };
};

function koreanOccasions(d: Date): Occasion[] {
  // The day itself, with the day before and after, never in a leap month.
  const around = (month: number, day: number): boolean =>
    [-1, 0, 1].some((i) => {
      const k = dangi(addDays(d, i));
      return !k.leap && k.month === month && k.day === day;
    });
  const out: Occasion[] = [];
  if (around(1, 1)) out.push('seollal');
  if (around(8, 15)) out.push('chuseok');
  return out;
}

const OCCASIONS: Partial<Record<Calendar, (d: Date) => Occasion[]>> = {
  jalali: persianOccasions,
  hebrew: hebrewOccasions,
  dangi: koreanOccasions,
};

/** The first and last day a view's title covers: a month view covers only its month. */
function span(view: View, date: Date, range: DayRange): [Date, Date] {
  if (view !== 'month') return [range.from, addDays(range.to, -1)];
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  return [new Date(Date.UTC(y, m, 1)), new Date(Date.UTC(y, m + 1, 0))];
}

/**
 * The second calendar for a setting, or null for none. `language` is the interface language; with
 * the `native` script, dates are written in the calendar's own locale instead.
 */
export function secondCalendar(
  calendar: SecondaryCalendar,
  script: SecondaryCalendarScript,
  language: string,
  t: TFunction,
): SecondCalendar | null {
  if (calendar === 'none') return null;
  const c = CALENDARS[calendar];
  const base = script === 'native' ? c.native : language === 'fa' ? 'fa-IR' : 'en-GB';
  const locale = `${base}-u-ca-${c.intl}`;
  const occasions = OCCASIONS[calendar] ?? ((): Occasion[] => []);
  const dayParts = fmt(locale, { day: 'numeric' });
  const dayNumber = (d: Date): string => part(dayParts, d, 'day');
  const enDay = fmt(`en-u-ca-${c.intl}-nu-latn`, { day: 'numeric' });
  const dayOf = (d: Date): number => Number(part(enDay, d, 'day'));

  if (c.yearOnly) {
    const year = fmt(locale, { year: 'numeric' });
    return {
      calendar,
      day: null,
      title: (view: View, date: Date, range: DayRange): string => year.formatRange(...span(view, date, range)),
      occasions,
      month: null,
    };
  }

  // Intl writes Korean months as "Mo10" in English and Farsi, so Homa words them itself.
  if (calendar === 'dangi' && script === 'interface') {
    const num = new Intl.NumberFormat(language === 'fa' ? 'fa-IR' : 'en-GB', { useGrouping: false });
    const dangiYear = fmt('en-u-ca-dangi', { year: 'numeric' });
    const month = (d: Date): string => {
      const k = dangi(d);
      const name = t(`secondCalendar.koreanMonth.${k.month}`);
      return k.leap ? t('secondCalendar.leapMonth', { month: name }) : name;
    };
    const day = (d: Date): string => t('secondCalendar.koreanDay', { month: month(d), day: num.format(dangi(d).day) });
    return {
      calendar,
      day,
      title: (view: View, date: Date, range: DayRange): string => {
        if (view === 'day') return day(date);
        const [from, to] = span(view, date, range);
        const [a, b] = [month(from), month(to)];
        return a === b ? a : `${a} – ${b}`;
      },
      occasions,
      month: {
        // The Gregorian year the Korean year starts in: Intl gives it as relatedYear.
        title: (d: Date): string =>
          `${month(d)} ${num.format(Number(part(dangiYear, d, 'relatedYear' as Intl.DateTimeFormatPartTypes)))}`,
        dayNumber,
        dayOf,
      },
    };
  }

  const dayMonth = fmt(locale, { day: 'numeric', month: 'short' });
  const fullDate = fmt(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const monthYear = fmt(locale, { month: 'long', year: 'numeric' });
  return {
    calendar,
    day: (d: Date): string => dayMonth.format(d),
    title: (view: View, date: Date, range: DayRange): string =>
      view === 'day' ? fullDate.format(date) : monthYear.formatRange(...span(view, date, range)),
    occasions,
    month: { title: (d: Date): string => monthYear.format(d), dayNumber, dayOf },
  };
}

/**
 * A date field's value ("2026-12-05", or with a time) in the second calendar: "25 Kislev".
 * Undefined with no second calendar, a year-only one, or no whole date yet.
 */
export function secondDateOf(second: SecondCalendar | null, value: string): string | undefined {
  if (!second?.day || !/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? undefined : second.day(d);
}

export type MonthGrid = {
  /** The month's first day, and the first days of the months before and after it. */
  start: Date;
  prev: Date;
  next: Date;
  /** The month's days in weeks from `weekStart`, with null before the first day. */
  cells: (Date | null)[];
};

/** The second-calendar month a day falls in, laid out for a picker. Days are UTC midnights. */
export function monthGrid(month: MonthWriter, day: Date, weekStart: number): MonthGrid {
  const startOf = (d: Date): Date => addDays(d, 1 - month.dayOf(d));
  const start = startOf(day);
  // Months run 29 to 31 days in these calendars: step from day 28 to the next first.
  let next = addDays(start, 28);
  while (month.dayOf(next) !== 1) next = addDays(next, 1);
  const lead = (start.getUTCDay() - weekStart + 7) % 7;
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let d = start; d < next; d = addDays(d, 1)) cells.push(d);
  return { start, prev: startOf(addDays(start, -1)), next, cells };
}
