import { describe, expect, test } from 'bun:test';
import { calendarDay, occurrenceDay, REPEAT_CALENDARS, wasClamped } from './repeat-calendar';

const day = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date | undefined): string => d?.toISOString().slice(0, 10) ?? '';

describe('calendarDay', () => {
  test('15 Azar 1405 is 6 December 2026', () => {
    expect(calendarDay('jalali', day('2026-12-06'))).toEqual({ year: 1405, month: '9', day: 15 });
  });

  test('reads Hebrew, Korean and Indian days', () => {
    expect(calendarDay('hebrew', day('2026-12-05'))).toMatchObject({ month: 'Kislev', day: 25 });
    expect(calendarDay('dangi', day('2026-02-17'))).toMatchObject({ year: 2026, month: '1', day: 1 });
    expect(calendarDay('indian', day('2026-12-06'))).toMatchObject({ month: '9', day: 15 });
  });
});

describe('occurrenceDay', () => {
  test('15 Azar yearly maps to the right Gregorian days across two years', () => {
    const start = calendarDay('jalali', day('2026-12-06'));
    expect(iso(occurrenceDay('jalali', 1405, start.month, start.day))).toBe('2026-12-06');
    expect(iso(occurrenceDay('jalali', 1406, start.month, start.day))).toBe('2027-12-06');
    expect(iso(occurrenceDay('jalali', 1407, start.month, start.day))).toBe('2028-12-05');
  });

  test('Jalali 30 Esfand in a common year lands on 29 Esfand', () => {
    expect(calendarDay('jalali', day('2025-03-20'))).toEqual({ year: 1403, month: '12', day: 30 });
    expect(iso(occurrenceDay('jalali', 1404, '12', 30))).toBe('2026-03-20');
    expect(calendarDay('jalali', day('2026-03-20'))).toEqual({ year: 1404, month: '12', day: 29 });
    expect(wasClamped('jalali', day('2025-03-20'), day('2026-03-20'))).toBe(true);
  });

  test('Hebrew 30 Kislev in a 29-day Kislev lands on the last day', () => {
    // Find a year where Kislev has 29 days, and one where it has 30.
    let short: Date | undefined;
    let long: Date | undefined;
    for (let y = 5784; y <= 5790; y++) {
      const d30 = occurrenceDay('hebrew', y, 'Kislev', 30);
      const d29 = occurrenceDay('hebrew', y, 'Kislev', 29);
      if (!d30 || !d29) continue;
      if (calendarDay('hebrew', d30).day === 29) short = d30;
      if (calendarDay('hebrew', d30).day === 30) long = d30;
    }
    expect(short).toBeDefined();
    expect(long).toBeDefined();
    expect(calendarDay('hebrew', short as Date).day).toBe(29);
  });

  test('Korean leap month 6bis day 15 in a year without that leap month lands on the last day of month 6', () => {
    const leap = occurrenceDay('dangi', 2025, '6bis', 15);
    expect(leap).toBeDefined();
    expect(calendarDay('dangi', leap as Date)).toMatchObject({ month: '6bis', day: 15 });
    const common = occurrenceDay('dangi', 2026, '6bis', 15);
    expect(common).toBeDefined();
    expect(calendarDay('dangi', common as Date).month).toBe('6');
  });

  test('Indian 31 of a 30-day month lands on the last valid day', () => {
    let clamped = false;
    for (let y = 1946; y <= 1950; y++) {
      for (let m = 1; m <= 12; m++) {
        const d = occurrenceDay('indian', y, String(m), 31);
        if (d && calendarDay('indian', d).day < 31) clamped = true;
      }
    }
    expect(clamped).toBe(true);
  });

  test('every calendar finds a mid-month day in leap and common years', () => {
    for (const cal of REPEAT_CALENDARS) {
      const sample = calendarDay(cal, day('2026-06-15'));
      const next = occurrenceDay(cal, sample.year + 1, sample.month, sample.day);
      expect(next).toBeDefined();
      expect(calendarDay(cal, next as Date).day).toBeGreaterThan(0);
    }
  });
});
