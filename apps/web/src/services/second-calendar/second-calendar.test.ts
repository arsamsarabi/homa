import { describe, expect, test } from 'bun:test';
import { i18n } from '@/lib/i18n';
import { rangeFor } from '@/services/dates';
import { dangi, secondCalendar, secondDateOf } from './second-calendar';

const day = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const en = i18n.getFixedT('en');
const fa = i18n.getFixedT('fa');
const sat = day('2026-12-05');
const thu = day('2026-11-19');

describe('day labels', () => {
  test('none is no calendar', () => {
    expect(secondCalendar('none', 'interface', 'en', en)).toBeNull();
  });

  test('in the interface language', () => {
    expect(secondCalendar('hebrew', 'interface', 'en', en)?.day?.(sat)).toBe('25 Kislev');
    expect(secondCalendar('jalali', 'interface', 'en', en)?.day?.(sat)).toBe('14 Azar');
    expect(secondCalendar('indian', 'interface', 'en', en)?.day?.(sat)).toMatch(/Agrahayana/);
    expect(secondCalendar('hebrew', 'interface', 'fa', fa)?.day?.(sat)).toBe('۲۵ کسلو');
  });

  test("in the calendar's own script", () => {
    expect(secondCalendar('hebrew', 'native', 'en', en)?.day?.(sat)).toMatch(/כסלו/);
    expect(secondCalendar('dangi', 'native', 'en', en)?.day?.(sat)).toBe('10월 27일');
    expect(secondCalendar('jalali', 'native', 'en', en)?.day?.(sat)).toMatch(/آذر/);
  });

  test('Korean months in Homa words, a leap month marked', () => {
    expect(secondCalendar('dangi', 'interface', 'en', en)?.day?.(sat)).toBe('10th month 27');
    expect(secondCalendar('dangi', 'interface', 'fa', fa)?.day?.(sat)).toBe('۲۷ ماه دهم');
    // 2025 had a leap 6th month.
    const leap = day('2025-08-10');
    expect(dangi(leap)).toMatchObject({ month: 6, leap: true });
    expect(secondCalendar('dangi', 'interface', 'en', en)?.day?.(leap)).toMatch(/^6th month \(leap\) \d+$/);
  });

  test('year-only calendars add no day label', () => {
    for (const c of ['japanese', 'roc', 'buddhist'] as const)
      expect(secondCalendar(c, 'interface', 'en', en)?.day).toBeNull();
  });
});

describe('titles', () => {
  test('Jalali covers the dates shown', () => {
    const j = secondCalendar('jalali', 'interface', 'en', en);
    expect(j?.title('day', thu, rangeFor('day', thu, 1))).toMatch(/^28 Aban 1405/);
    // November 2026 runs from 10 Aban to 9 Azar.
    expect(j?.title('month', thu, rangeFor('month', thu, 1))).toMatch(/^Aban.*Azar 1405/);
  });

  test('year-only calendars show the year', () => {
    expect(secondCalendar('japanese', 'interface', 'en', en)?.title('month', sat, rangeFor('month', sat, 1))).toMatch(
      /^(Reiwa 8|8 Reiwa)$/,
    ); // ICU versions differ on the order;
    expect(secondCalendar('buddhist', 'interface', 'en', en)?.title('day', sat, rangeFor('day', sat, 1))).toBe(
      '2569 BE',
    );
  });

  test('Korean in Homa words', () => {
    const k = secondCalendar('dangi', 'interface', 'en', en);
    expect(k?.title('day', sat, rangeFor('day', sat, 1))).toBe('10th month 27');
    expect(k?.title('month', sat, rangeFor('month', sat, 1))).toBe('10th month – 11th month');
  });
});

describe('occasions', () => {
  const on = (c: 'hebrew' | 'dangi' | 'japanese', iso: string): string[] =>
    secondCalendar(c, 'interface', 'en', en)?.occasions(day(iso)) ?? [];

  test('Hebrew holidays', () => {
    expect(on('hebrew', '2026-09-12')).toEqual(['roshHashanah']);
    expect(on('hebrew', '2026-09-13')).toEqual(['roshHashanah']);
    expect(on('hebrew', '2026-09-21')).toEqual(['yomKippur']);
    expect(on('hebrew', '2026-09-26')).toEqual(['sukkot']);
    expect(on('hebrew', '2026-04-02')).toEqual(['passover']);
    expect(on('hebrew', '2026-05-22')).toEqual(['shavuot']);
  });

  test('Hanukkah runs eight days, into Tevet', () => {
    expect(on('hebrew', '2026-12-04')).toEqual([]);
    expect(on('hebrew', '2026-12-05')).toEqual(['hanukkah']);
    expect(on('hebrew', '2026-12-12')).toEqual(['hanukkah']);
    expect(on('hebrew', '2026-12-13')).toEqual([]);
  });

  test('Purim is in Adar, or Adar II in a leap year', () => {
    expect(on('hebrew', '2026-03-03')).toEqual(['purim']);
    expect(on('hebrew', '2027-03-23')).toEqual(['purim']);
    expect(on('hebrew', '2027-02-21')).toEqual([]); // 14 Adar I
  });

  test('Seollal and Chuseok, with the days either side', () => {
    expect(['2026-02-16', '2026-02-17', '2026-02-18'].map((d) => on('dangi', d))).toEqual([
      ['seollal'],
      ['seollal'],
      ['seollal'],
    ]);
    expect(on('dangi', '2026-02-19')).toEqual([]);
    expect(on('dangi', '2026-09-25')).toEqual(['chuseok']);
  });

  test('year-only calendars mark nothing', () => {
    expect(on('japanese', '2026-01-01')).toEqual([]);
  });
});

describe('date field hints', () => {
  test('a date or date-time value in the second calendar', () => {
    const hebrew = secondCalendar('hebrew', 'interface', 'en', en);
    expect(secondDateOf(hebrew, '2026-12-05')).toBe('25 Kislev');
    expect(secondDateOf(hebrew, '2026-12-05T15:30')).toBe('25 Kislev');
  });

  test('nothing for no calendar, a year-only one, or an unfinished date', () => {
    expect(secondDateOf(null, '2026-12-05')).toBeUndefined();
    expect(secondDateOf(secondCalendar('japanese', 'interface', 'en', en), '2026-12-05')).toBeUndefined();
    expect(secondDateOf(secondCalendar('hebrew', 'interface', 'en', en), '')).toBeUndefined();
    expect(secondDateOf(secondCalendar('hebrew', 'interface', 'en', en), '2026-13-45')).toBeUndefined();
  });
});
