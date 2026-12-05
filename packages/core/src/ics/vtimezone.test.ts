import { describe, expect, test } from 'bun:test';
import ICAL from 'ical.js';
import { type SerializableEvent, serializeEvent } from './export';
import { vtimezone } from './vtimezone';

const d = (s: string): Date => new Date(s);

/**
 * Wall-clock times that a strict client turns into UTC with our VTIMEZONE, against Temporal. Checks
 * every 6 hours of the given years from `first` on, which crosses each clock change (skipped and repeated hours
 * aside, where clients and Temporal may pick different sides).
 */
function mismatches(tz: string, first: Date, last: Date, recurring: boolean, years: readonly number[]): string[] {
  const zone = new ICAL.Timezone(vtimezone(tz, first, last, recurring));
  const out: string[] = [];
  for (const year of years) {
    let w = Temporal.PlainDateTime.from({ year, month: 1, day: 1, hour: 3 });
    while (w.year === year) {
      // A skipped or repeated hour has no single answer: compare only times that exist once.
      const once = w
        .toZonedDateTime(tz, { disambiguation: 'earlier' })
        .equals(w.toZonedDateTime(tz, { disambiguation: 'later' }));
      const zdt = w.toZonedDateTime(tz);
      const t = ICAL.Time.fromData({ year: w.year, month: w.month, day: w.day, hour: w.hour }, zone);
      if (once && zdt.epochMilliseconds >= first.getTime() && t.toUnixTime() * 1000 !== zdt.epochMilliseconds)
        out.push(`${tz} ${w.toString()}`);
      w = w.add({ hours: 6 });
    }
  }
  return out;
}

const start = d('2026-03-16T09:00:00Z');

describe('vtimezone', () => {
  test('a series: right offsets for the next 15 years, from yearly rules', () => {
    for (const tz of [
      'Europe/London',
      'America/New_York',
      'Australia/Sydney',
      'Pacific/Auckland',
      'America/Santiago',
    ]) {
      expect(mismatches(tz, start, start, true, [2026, 2027, 2033, 2041])).toEqual([]);
    }
    const london = vtimezone('Europe/London', start, start, true).toString();
    expect(london).toContain('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU');
    expect(london).toContain('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU');
  });

  test('zones without clock changes keep their one offset, including half-hour ones', () => {
    for (const tz of ['Asia/Tehran', 'Asia/Kolkata', 'Asia/Tokyo']) {
      expect(mismatches(tz, start, start, true, [2026, 2035])).toEqual([]);
    }
    expect(vtimezone('Asia/Tehran', start, start, true).toString()).toContain('TZOFFSETTO:+0330');
  });

  test('a single event covers its own range only', () => {
    const c = vtimezone('Europe/Paris', d('2026-10-24T09:00:00Z'), d('2026-10-26T09:00:00Z'), false);
    expect(
      mismatches('Europe/Paris', d('2026-10-24T09:00:00Z'), d('2026-10-26T09:00:00Z'), false, [2026]).filter((m) =>
        m.includes('2026-10-2'),
      ),
    ).toEqual([]);
    expect(c.getAllSubcomponents().map((o) => o.name)).toEqual(['daylight', 'standard']);
    expect(c.toString()).not.toContain('RRULE');
  });

  test('serializeEvent writes one for timed events in a zone, none for UTC or all-day ones', () => {
    const e: SerializableEvent = {
      uid: 'a@homa',
      summary: 'Stand-up',
      description: null,
      location: null,
      startAt: start,
      endAt: d('2026-03-16T09:15:00Z'),
      allDay: false,
      tz: 'Europe/London',
      rrule: 'FREQ=WEEKLY',
      exdates: [],
      rdates: [],
    };
    const text = serializeEvent(e);
    expect(text.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(text).toContain('TZID:Europe/London');
    expect(text.indexOf('BEGIN:VTIMEZONE')).toBeLessThan(text.indexOf('BEGIN:VEVENT'));
    expect(serializeEvent({ ...e, tz: 'UTC' })).not.toContain('VTIMEZONE');
    expect(serializeEvent({ ...e, allDay: true })).not.toContain('VTIMEZONE');
  });
});
