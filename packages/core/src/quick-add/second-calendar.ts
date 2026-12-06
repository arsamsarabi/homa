// Quick-add dates in the person's second calendar: "25 Kislev", "Agrahayana 14", "8월 15일". Only
// the calendar they chose is read, so its month names can't be mistaken for words in a title.
// Jalali dates are always read (rules.ts). Intl does the calendar maths: a date is found by
// walking the days ahead, so no calendar arithmetic lives here.
import { normalize } from './lexicon';
import { type Facts, type RuleContext, rule, setDate } from './rules';

const DAY = 86_400_000;

/** Second calendars whose days differ from the Gregorian ones; year-only calendars need nothing. */
export const QUICK_ADD_CALENDARS = ['hebrew', 'indian', 'dangi'] as const;
export type QuickAddCalendar = (typeof QUICK_ADD_CALENDARS)[number];

const NATIVE: Record<QuickAddCalendar, string> = { hebrew: 'he', indian: 'hi', dangi: 'ko' };
/** Gregorian year = calendar year + this, for a year said with the date (Korean years aren't read). */
const YEAR_OFFSET: Partial<Record<QuickAddCalendar, number>> = { hebrew: -3761, indian: 78 };

const fmt = (locale: string, cal: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(`${locale}-u-ca-${cal}-nu-latn`, { ...o, timeZone: 'UTC' });

type Day = { year: number; month: string; day: number };
const readers = new Map<QuickAddCalendar, (d: Date) => Day>();
/** The year, month (Intl's English name, or "4bis" style numbers for Korean) and day of a date. */
function reader(cal: QuickAddCalendar): (d: Date) => Day {
  let read = readers.get(cal);
  if (!read) {
    const f = fmt('en', cal, { year: 'numeric', month: cal === 'dangi' ? 'numeric' : 'long', day: 'numeric' });
    read = (d: Date): Day => {
      const p: Record<string, string> = {};
      for (const { type, value } of f.formatToParts(d)) p[type] = value;
      return { year: Number.parseInt(p.year ?? '', 10), month: p.month ?? '', day: Number(p.day) };
    };
    readers.set(cal, read);
  }
  return read;
}

/**
 * The first day from `today` (or, with a year, in that year) whose month and day match. Undefined
 * when there is none, such as 30 of a 29-day month.
 */
function find(
  cal: QuickAddCalendar,
  c: RuleContext,
  month: (m: string) => boolean,
  day: number,
  year?: string,
): Date | undefined {
  const read = reader(cal);
  const offset = YEAR_OFFSET[cal];
  if (year && offset === undefined) return undefined;
  const y = Number(year);
  const from = year ? Date.UTC(y + (offset ?? 0), 0, 1) : c.today.getTime();
  for (let i = 0; i < (year ? 800 : 400); i++) {
    const d = new Date(from + i * DAY);
    const p = read(d);
    if (p.day === day && month(p.month) && (!year || p.year === y)) return d;
  }
  return undefined;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Month names in English, Farsi and the calendar's own script, normalized, to Intl's English name. */
function monthNames(cal: QuickAddCalendar): Map<string, string> {
  const locales = ['en', 'fa', NATIVE[cal]].map((l) => fmt(l, cal, { month: 'long' }));
  const out = new Map<string, string>();
  const read = reader(cal);
  // Two and a bit years from a Hebrew leap year (5787), so Adar I and Adar II are in.
  for (let i = 0; i < 800; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * DAY);
    const key = read(d).month;
    for (const f of locales) {
      const name = normalize(f.format(d));
      if (!out.has(name)) out.set(name, key);
      // Hebrew writes "25 בכסלו": the month with "ב" (of) in front.
      if (cal === 'hebrew' && f === locales[2] && !out.has(`ב${name}`)) out.set(`ב${name}`, key);
    }
  }
  return out;
}

/** "Adar" in a leap year is Adar II, where Purim and the other Adar dates fall. */
const sameMonth =
  (said: string) =>
  (m: string): boolean =>
    m === said || (said === 'Adar' && m === 'Adar II');

/** Korean months by ordinal, as Homa writes them in Farsi ("۲۷ ماه دهم"). */
const FA_ORDINALS = ['یکم', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم', 'دهم', 'یازدهم', 'دوازدهم'];

type CalendarRule = ReturnType<typeof rule>;

/** "to" between two days: "-", "to", "until", "till", "تا", "~". */
const TO = '\\s*(?:-|~|to|until|till|تا)\\s*';

/**
 * A range within one month, "3-7 Kislev": the last day is found, and the first is counted back
 * from it, so the range never runs across a month the person didn't say.
 */
function setRange(
  f: Facts,
  from: string | undefined,
  to: string | undefined,
  last: (day: number) => Date | undefined,
): boolean {
  const a = Number(from);
  const b = Number(to);
  if (!(a >= 1) || a >= b) return false;
  const end = last(b);
  return setDate(f, end && new Date(end.getTime() - (b - a) * DAY), end);
}
const cache = new Map<QuickAddCalendar, CalendarRule[]>();

/** The quick-add rules for dates in `cal`, run before the other rules. */
export function calendarRules(cal: string | undefined): readonly CalendarRule[] {
  if (!QUICK_ADD_CALENDARS.includes(cal as QuickAddCalendar)) return [];
  const k = cal as QuickAddCalendar;
  let rules = cache.get(k);
  if (rules) return rules;

  if (k === 'dangi') {
    const korean = (f: Facts, c: RuleContext, month: number, day: number, leap: boolean): boolean =>
      month >= 1 &&
      month <= 12 &&
      setDate(
        f,
        find(k, c, (m) => m === `${month}${leap ? 'bis' : ''}`, day),
      );
    const fa = [...FA_ORDINALS].sort((a, b) => b.length - a.length).join('|');
    const monthOf =
      (month: number, leap: boolean) =>
      (m: string): boolean =>
        m === `${month}${leap ? 'bis' : ''}`;
    const kRange = (f: Facts, c: RuleContext, month: number, leap: boolean, from?: string, to?: string): boolean =>
      month >= 1 && month <= 12 && setRange(f, from, to, (d) => find(k, c, monthOf(month, leap), d));
    rules = [
      // Ranges: "8월 14일-16일", "8월 14-16일", "8th month 14-16", "۱۴ تا ۱۶ ماه هشتم"
      rule(`(윤\\s*)?(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일?${TO}(\\d{1,2})\\s*일`, (m, f, c) =>
        kRange(f, c, Number(m[2]), m[1] !== undefined, m[3], m[4]),
      ),
      rule(`(\\d{1,2})(?:st|nd|rd|th)\\s+month(\\s*\\(leap\\))?\\s+(\\d{1,2})${TO}(\\d{1,2})`, (m, f, c) =>
        kRange(f, c, Number(m[1]), m[2] !== undefined, m[3], m[4]),
      ),
      rule(`(?:از\\s+)?(\\d{1,2})${TO}(\\d{1,2})\\s+ماه\\s+(${fa})(\\s*\\(کبیسه\\))?`, (m, f, c) =>
        kRange(f, c, FA_ORDINALS.indexOf(m[3] ?? '') + 1, m[4] !== undefined, m[1], m[2]),
      ),
      // "8월 15일", "윤4월 3일"
      rule('(윤\\s*)?(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일', (m, f, c) =>
        korean(f, c, Number(m[2]), Number(m[3]), m[1] !== undefined),
      ),
      // "8th month 15", "4th month (leap) 3"
      rule('(\\d{1,2})(?:st|nd|rd|th)\\s+month(\\s*\\(leap\\))?\\s+(\\d{1,2})', (m, f, c) =>
        korean(f, c, Number(m[1]), Number(m[3]), m[2] !== undefined),
      ),
      // "۱۵ ماه هشتم", "۳ ماه چهارم (کبیسه)"
      rule(`(\\d{1,2})\\s+ماه\\s+(${fa})(\\s*\\(کبیسه\\))?`, (m, f, c) =>
        korean(f, c, FA_ORDINALS.indexOf(m[2] ?? '') + 1, Number(m[1]), m[3] !== undefined),
      ),
    ];
  } else {
    const names = monthNames(k);
    const alt = [...names.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escapeRe)
      .join('|');
    const date = (f: Facts, c: RuleContext, name: string, day: string, year?: string): boolean => {
      const said = names.get(name);
      return said !== undefined && setDate(f, find(k, c, sameMonth(said), Number(day), year));
    };
    const span = (f: Facts, c: RuleContext, name: string, from?: string, to?: string, year?: string): boolean => {
      const said = names.get(name);
      return said !== undefined && setRange(f, from, to, (d) => find(k, c, sameMonth(said), d, year));
    };
    rules = [
      // Ranges: "3-7 Kislev", "from 3 to 7 Kislev 5788", "۳ تا ۷ کسلو", "Agrahayana 3-7"
      rule(`(?:from\\s+|از\\s+)?(\\d{1,2})${TO}(\\d{1,2})\\s*(${alt})(?:,?\\s+(\\d{4}))?`, (m, f, c) =>
        span(f, c, m[3] ?? '', m[1], m[2], m[4]),
      ),
      rule(`(?:from\\s+)?(${alt})\\s+(\\d{1,2})${TO}(\\d{1,2})(?:,?\\s+(\\d{4}))?`, (m, f, c) =>
        span(f, c, m[1] ?? '', m[2], m[3], m[4]),
      ),
      // "25 Kislev", "25 Kislev 5787", "۲۵ کسلو", "25 בכסלו", "14 अग्रहायण"
      rule(`(\\d{1,2})\\s*(${alt})(?:,?\\s+(\\d{4}))?`, (m, f, c) => date(f, c, m[2] ?? '', m[1] ?? '', m[3])),
      // "Kislev 25", "Agrahayana 14, 1948"
      rule(`(${alt})\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?`, (m, f, c) => date(f, c, m[1] ?? '', m[2] ?? '', m[3])),
    ];
  }
  cache.set(k, rules);
  return rules;
}
