import { describe, expect, test } from 'bun:test';
import { parseQuickAdd } from './parse';

// Saturday 5 December 2026 (25 Kislev 5787, 14 Agrahayana 1948, Korean 10th month 27).
const now = new Date('2026-12-05T10:00:00Z');
const parse = (text: string, secondCalendar?: string) =>
  parseQuickAdd(text, { now, tz: 'UTC', weekStart: 1, secondCalendar });
const day = (s: string): string => `${s}T00:00:00.000Z`;

describe('quick add in the second calendar', () => {
  test.each([
    ['hebrew', 'Party 25 Kislev', 'Party', day('2026-12-05')],
    ['hebrew', 'Party kislev 30', 'Party', day('2026-12-10')],
    ['hebrew', 'Seder 15 Nisan 7pm', 'Seder', '2027-04-22T19:00:00.000Z'],
    // A leap year: Adar is Adar II, where Purim falls.
    ['hebrew', 'Purim 14 Adar', 'Purim', day('2027-03-23')],
    ['hebrew', 'Hanukkah 25 בכסלו 5788', 'Hanukkah', day('2027-12-25')],
    ['hebrew', 'جشن ۲۵ کسلو', 'جشن', day('2026-12-05')],
    ['indian', 'Visit Agrahayana 14', 'Visit', day('2026-12-05')],
    ['indian', 'New year 1 चैत्र', 'New year', day('2027-03-22')],
    ['dangi', 'Chuseok 8월 15일', 'Chuseok', day('2027-09-15')],
    ['dangi', 'Chuseok 8th month 15', 'Chuseok', day('2027-09-15')],
    ['dangi', 'چوسوک ۱۵ ماه هشتم', 'چوسوک', day('2027-09-15')],
    ['dangi', 'Seollal 1st month 1', 'Seollal', day('2027-02-07')],
  ])('%s: %s', (cal, text, title, start) => {
    const q = parse(text, cal);
    expect(q.title).toBe(title);
    expect(q.start.toISOString()).toBe(start);
    expect(q.defaulted).toBe(false);
  });

  test.each([
    ['hebrew', 'Trip 3-7 Kislev 5788', 'Trip', day('2027-12-03'), day('2027-12-08')],
    ['hebrew', 'Trip Kislev 26 - 29', 'Trip', day('2026-12-06'), day('2026-12-10')],
    ['hebrew', 'سفر از ۲۶ تا ۲۹ کسلو', 'سفر', day('2026-12-06'), day('2026-12-10')],
    ['indian', 'Trip 15-17 Agrahayana', 'Trip', day('2026-12-06'), day('2026-12-09')],
    ['dangi', 'Chuseok 8월 14일-16일', 'Chuseok', day('2027-09-14'), day('2027-09-17')],
    ['dangi', 'Chuseok 8th month 14-16', 'Chuseok', day('2027-09-14'), day('2027-09-17')],
    ['dangi', 'چوسوک ۱۴ تا ۱۶ ماه هشتم', 'چوسوک', day('2027-09-14'), day('2027-09-17')],
  ])('range, %s: %s', (cal, text, title, start, end) => {
    const q = parse(text, cal);
    expect(q.title).toBe(title);
    expect(q.allDay).toBe(true);
    expect(q.start.toISOString()).toBe(start);
    expect(q.end.toISOString()).toBe(end);
  });

  test('a range that runs past the end of the month is not read', () => {
    expect(parse('Trip 28-31 Kislev', 'hebrew').defaulted).toBe(true);
  });

  test('another calendar or none leaves the month names in the title', () => {
    for (const cal of [undefined, 'japanese', 'indian']) {
      const q = parse('Party 25 Kislev', cal);
      expect(q.title).toBe('Party 25 Kislev');
      expect(q.defaulted).toBe(true);
    }
  });

  test('a day the month does not have stays in the title', () => {
    expect(parse('Party 13월 1일', 'dangi').title).toBe('Party 13월 1일');
    expect(parse('Party 31 Kislev', 'hebrew').defaulted).toBe(true);
  });
});
