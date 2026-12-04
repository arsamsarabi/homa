import { describe, expect, test } from 'bun:test';
import { type BookingRules, bookableSlots, slotStepMinutes, slotsByDay, usernameBase } from './booking';

const TZ = 'Europe/London';
const RULES: BookingRules = {
  durationMinutes: 30,
  hours: { from: 9 * 60, to: 11 * 60, days: 0b0111110 }, // Monday to Friday, 09:00–11:00
  bufferBefore: 0,
  bufferAfter: 0,
  minNoticeMinutes: 0,
  maxDaysAhead: 30,
};
// Monday 2026-12-07; London is on UTC in December.
const MON = { from: new Date('2026-12-07T00:00:00Z'), to: new Date('2026-12-08T00:00:00Z') };
const NOW = new Date('2026-12-01T00:00:00Z');
const iv = (start: string, end: string): { start: Date; end: Date } => ({ start: new Date(start), end: new Date(end) });
const hhmm = (ds: readonly Date[], tz = TZ): string[] =>
  ds.map((d) =>
    Temporal.Instant.fromEpochMilliseconds(d.getTime()).toZonedDateTimeISO(tz).toPlainTime().toString().slice(0, 5),
  );
type Over = Partial<Omit<Parameters<typeof bookableSlots>[0], 'rules'>> & { rules?: Partial<BookingRules> };
const slots = (over: Over = {}): Date[] =>
  bookableSlots({ busy: [], range: MON, tz: TZ, now: NOW, ...over, rules: { ...RULES, ...over.rules } });

describe('bookableSlots', () => {
  test('steps through the hours by the duration, ending by the hours end', () => {
    expect(hhmm(slots())).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });

  test('steps at most 30 minutes, so an hour-long type starts on the half hour too', () => {
    expect(slotStepMinutes(15)).toBe(15);
    expect(slotStepMinutes(60)).toBe(30);
    expect(hhmm(slots({ rules: { durationMinutes: 60 } }))).toEqual(['09:00', '09:30', '10:00']);
  });

  test('only on the hours’ days', () => {
    const sat = { from: new Date('2026-12-12T00:00:00Z'), to: new Date('2026-12-14T00:00:00Z') };
    expect(slots({ range: sat })).toEqual([]);
  });

  test('busy time and the buffers around a slot rule it out', () => {
    const busy = [iv('2026-12-07T09:30:00Z', '2026-12-07T10:00:00Z')];
    expect(hhmm(slots({ busy }))).toEqual(['09:00', '10:00', '10:30']);
    expect(hhmm(slots({ busy, rules: { bufferAfter: 15 } }))).toEqual(['10:00', '10:30']);
    expect(hhmm(slots({ busy, rules: { bufferBefore: 15 } }))).toEqual(['09:00', '10:30']);
  });

  test('minimum notice and maximum days ahead', () => {
    expect(hhmm(slots({ now: new Date('2026-12-07T08:30:00Z'), rules: { minNoticeMinutes: 60 } }))).toEqual([
      '09:30',
      '10:00',
      '10:30',
    ]);
    // Slots must start before now + 1 day.
    expect(hhmm(slots({ now: new Date('2026-12-06T09:45:00Z'), rules: { maxDaysAhead: 1 } }))).toEqual([
      '09:00',
      '09:30',
    ]);
  });

  test('hours are in the type’s zone, whatever the range', () => {
    const tehran = slots({ tz: 'Asia/Tehran', range: { from: new Date('2026-12-06T12:00:00Z'), to: MON.to } });
    expect(tehran.map((d) => d.toISOString())).toEqual([
      '2026-12-07T05:30:00.000Z',
      '2026-12-07T06:00:00.000Z',
      '2026-12-07T06:30:00.000Z',
      '2026-12-07T07:00:00.000Z',
    ]);
  });

  test('daylight saving: clocks forward keeps slots their length and drops a skipped duplicate', () => {
    // London, Sunday 2026-03-29: 01:00 GMT becomes 02:00 BST.
    const rules = { hours: { from: 0, to: 4 * 60, days: 0b1111111 }, durationMinutes: 60 };
    const range = { from: new Date('2026-03-28T23:00:00Z'), to: new Date('2026-03-29T05:00:00Z') };
    const got = slots({ rules, range, now: new Date('2026-03-01T00:00:00Z') });
    // 01:00 and 01:30 don't exist and move to 02:00 and 02:30 BST, which are offered once.
    expect(hhmm(got)).toEqual(['00:00', '00:30', '02:00', '02:30', '03:00']);
    expect(got.map((d) => d.toISOString())).toEqual([
      '2026-03-29T00:00:00.000Z',
      '2026-03-29T00:30:00.000Z',
      '2026-03-29T01:00:00.000Z',
      '2026-03-29T01:30:00.000Z',
      '2026-03-29T02:00:00.000Z',
    ]);
  });

  test('daylight saving: clocks back offers a repeated hour once', () => {
    // London, Sunday 2026-10-25: 02:00 BST becomes 01:00 GMT.
    const rules = { hours: { from: 60, to: 3 * 60, days: 0b1111111 }, durationMinutes: 60 };
    const range = { from: new Date('2026-10-24T22:00:00Z'), to: new Date('2026-10-25T06:00:00Z') };
    const got = slots({ rules, range, now: new Date('2026-10-01T00:00:00Z') });
    expect(got.map((d) => d.toISOString())).toEqual([
      '2026-10-25T00:00:00.000Z', // 01:00 BST
      '2026-10-25T00:30:00.000Z', // 01:30 BST
      '2026-10-25T02:00:00.000Z', // 02:00 GMT
    ]);
  });
});

describe('slotsByDay', () => {
  test('groups starts by their date in the guest’s zone', () => {
    const got = slotsByDay([new Date('2026-12-07T20:00:00Z'), new Date('2026-12-07T21:00:00Z')], 'Asia/Tehran');
    expect(got.map((d) => [d.date, d.slots.length])).toEqual([
      ['2026-12-07', 1],
      ['2026-12-08', 1],
    ]);
  });
});

describe('usernameBase', () => {
  test('from the name, else the email, else "user"', () => {
    expect(usernameBase('Ada Lovelace', 'x@example.com')).toBe('ada-lovelace');
    expect(usernameBase('  Ada!! ', 'x@example.com')).toBe('ada');
    expect(usernameBase('--Ada---Lovelace--', 'x@example.com')).toBe('ada-lovelace');
    expect(usernameBase(`${'-'.repeat(50_000)}xyz`, 'x@example.com')).toBe('xyz');
    expect(usernameBase('آدا', 'ada.l@example.com')).toBe('ada-l');
    expect(usernameBase('x', 'yo@example.com')).toBe('user');
    expect(usernameBase('a'.repeat(40), 'x@example.com')).toHaveLength(26);
  });
});
