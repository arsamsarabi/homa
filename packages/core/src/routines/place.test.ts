import { describe, expect, test } from 'bun:test';
import { type PlaceInput, placeRuns, type RoutineRules, type Run } from './place';

const TZ = 'Europe/London';
const MON = Temporal.PlainDate.from('2026-12-07'); // a Monday; London is on UTC in December
const EVERY_DAY = 0b1111111;
const bits = (...days: number[]): number => days.reduce((m, d) => m | (1 << d), 0); // 0 = Sunday

const d = (s: string): Date => new Date(s);
const iv = (start: string, end: string): { start: Date; end: Date } => ({ start: d(start), end: d(end) });
const iso = (runs: { start: Date; end: Date }[]): string[][] =>
  runs.map((r) => [r.start.toISOString(), r.end.toISOString()]);
const local = (t: Date, tz = TZ): string =>
  Temporal.Instant.fromEpochMilliseconds(t.getTime()).toZonedDateTimeISO(tz).toPlainDateTime().toString();

const routine = (r: Partial<RoutineRules> = {}): RoutineRules => ({
  durationMinutes: 60,
  perWeek: 3,
  days: EVERY_DAY,
  timeOfDay: 'morning',
  ...r,
});
const place = (
  p: Partial<Omit<PlaceInput, 'routine'>> & { routine?: Partial<RoutineRules> } = {},
): ReturnType<typeof placeRuns> =>
  placeRuns({
    busy: [],
    existing: [],
    weekStart: MON,
    tz: TZ,
    now: d('2026-12-01T00:00:00Z'),
    ...p,
    routine: routine(p.routine),
  });

describe('placeRuns: days', () => {
  test('spreads runs evenly over the week, one a day, at the window start', () => {
    expect(iso(place())).toEqual([
      ['2026-12-07T06:00:00.000Z', '2026-12-07T07:00:00.000Z'],
      ['2026-12-09T06:00:00.000Z', '2026-12-09T07:00:00.000Z'],
      ['2026-12-11T06:00:00.000Z', '2026-12-11T07:00:00.000Z'],
    ]);
  });

  test('keeps to the allowed weekdays', () => {
    const runs = place({ routine: { perWeek: 2, days: bits(2, 4) } }); // Tue, Thu
    expect(runs.map((r) => local(r.start))).toEqual(['2026-12-08T06:00:00', '2026-12-10T06:00:00']);
  });

  test('bit 0 is Sunday', () => {
    const runs = place({ routine: { perWeek: 1, days: bits(0) } });
    expect(runs.map((r) => local(r.start))).toEqual(['2026-12-13T06:00:00']);
  });

  test('no allowed days places nothing', () => {
    expect(place({ routine: { days: 0 } })).toEqual([]);
  });

  test('a target above the allowed days doubles up, still spread', () => {
    const runs = place({ routine: { perWeek: 4, days: bits(1, 3) } }); // Mon, Wed
    expect(runs.map((r) => local(r.start))).toEqual([
      '2026-12-07T06:00:00',
      '2026-12-07T07:15:00', // second run on the day keeps the 15-minute buffer
      '2026-12-09T06:00:00',
      '2026-12-09T07:15:00',
    ]);
  });

  test('every day twice a week fills each allowed day before doubling', () => {
    const runs = place({ routine: { perWeek: 14 } });
    expect(runs).toHaveLength(14);
    const perDay = new Map<string, number>();
    for (const r of runs) perDay.set(local(r.start).slice(0, 10), (perDay.get(local(r.start).slice(0, 10)) ?? 0) + 1);
    expect([...perDay.values()]).toEqual([2, 2, 2, 2, 2, 2, 2]);
  });
});

describe('placeRuns: time of day', () => {
  test.each([
    ['morning', '06:00'],
    ['afternoon', '12:00'],
    ['evening', '17:00'],
    ['any', '07:00'],
  ] as const)('%s starts at %s', (timeOfDay, start) => {
    const runs = place({ routine: { timeOfDay, perWeek: 1 } });
    expect(local(runs[0]?.start ?? new Date(0))).toBe(`2026-12-07T${start}:00`);
  });

  test('runs never cross the end of the window', () => {
    // Evening is 17:00–22:00; busy until 21:30 leaves no hour.
    const busy = [iv('2026-12-07T17:00:00Z', '2026-12-07T21:30:00Z')];
    const runs = place({ routine: { timeOfDay: 'evening', perWeek: 1, days: bits(1) }, busy });
    expect(runs).toEqual([]);
  });

  test('custom window in minutes', () => {
    const runs = place({ routine: { timeOfDay: 'custom', windowFrom: 13 * 60 + 30, windowTo: 15 * 60, perWeek: 1 } });
    expect(iso(runs)).toEqual([['2026-12-07T13:30:00.000Z', '2026-12-07T14:30:00.000Z']]);
  });

  test('custom window can run to midnight', () => {
    const runs = place({
      routine: { timeOfDay: 'custom', windowFrom: 23 * 60, windowTo: 1440, perWeek: 1, durationMinutes: 60 },
    });
    expect(iso(runs)).toEqual([['2026-12-07T23:00:00.000Z', '2026-12-08T00:00:00.000Z']]);
  });

  test('an invalid custom window places nothing', () => {
    expect(place({ routine: { timeOfDay: 'custom', windowFrom: 600, windowTo: 600 } })).toEqual([]);
    expect(place({ routine: { timeOfDay: 'custom' } })).toEqual([]);
  });
});

describe('placeRuns: busy and buffers', () => {
  test('keeps 15 minutes either side of busy time', () => {
    const busy = [iv('2026-12-07T06:00:00Z', '2026-12-07T08:00:00Z')];
    const runs = place({ routine: { perWeek: 1, days: bits(1) }, busy });
    expect(iso(runs)).toEqual([['2026-12-07T08:15:00.000Z', '2026-12-07T09:15:00.000Z']]);
  });

  test('a run before busy time ends 15 minutes before it', () => {
    // 06:00–07:00 would touch the 07:00 meeting; the buffered stretch starts after it.
    const busy = [iv('2026-12-07T07:00:00Z', '2026-12-07T07:30:00Z')];
    const runs = place({ routine: { perWeek: 1, days: bits(1) }, busy });
    expect(iso(runs)).toEqual([['2026-12-07T07:45:00.000Z', '2026-12-07T08:45:00.000Z']]);
  });

  test('drops the buffer when that is the only way to fit the day', () => {
    // Free 09:00–10:00 only: an hour fits exactly with no buffer.
    const busy = [
      iv('2026-12-07T06:00:00Z', '2026-12-07T09:00:00Z'),
      iv('2026-12-07T10:00:00Z', '2026-12-07T12:00:00Z'),
    ];
    const runs = place({ routine: { perWeek: 1, days: bits(1) }, busy });
    expect(iso(runs)).toEqual([['2026-12-07T09:00:00.000Z', '2026-12-07T10:00:00.000Z']]);
  });

  test('moves to another day when a day has too little room', () => {
    const busy = [iv('2026-12-07T06:00:00Z', '2026-12-07T11:30:00Z')];
    const runs = place({ routine: { perWeek: 1, days: bits(1, 2) }, busy });
    expect(runs.map((r) => local(r.start))).toEqual(['2026-12-08T06:00:00']);
  });

  test('places fewer when the week is full', () => {
    const busy = [iv('2026-12-07T00:00:00Z', '2026-12-14T00:00:00Z')];
    expect(place({ busy })).toEqual([]);
    const someRoom = [iv('2026-12-07T00:00:00Z', '2026-12-12T00:00:00Z')]; // Sat and Sun free
    expect(place({ busy: someRoom })).toHaveLength(2);
  });

  test('existing runs are busy too', () => {
    const existing: Run[] = [{ ...iv('2026-12-07T06:00:00Z', '2026-12-07T07:00:00Z'), status: 'open' }];
    const runs = place({ routine: { perWeek: 2, days: bits(1, 2) }, existing });
    expect(runs.map((r) => local(r.start))).toEqual(['2026-12-08T06:00:00']); // one a day: Monday has its run
    const doubled = place({ routine: { perWeek: 3, days: bits(1, 2) }, existing });
    expect(doubled.map((r) => local(r.start))).toEqual(['2026-12-07T07:15:00', '2026-12-08T06:00:00']);
  });
});

describe('placeRuns: the target', () => {
  test('existing runs of any status in the week count toward it', () => {
    const existing: Run[] = [
      { ...iv('2026-12-07T06:00:00Z', '2026-12-07T07:00:00Z'), status: 'done' },
      { ...iv('2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z'), status: 'skipped' },
    ];
    const runs = place({ existing });
    expect(runs).toHaveLength(1);
    expect(local(runs[0]?.start ?? new Date(0)).slice(0, 10)).not.toMatch(/2026-12-0[78]/);
  });

  test('runs outside the week do not count', () => {
    const existing: Run[] = [{ ...iv('2026-12-06T06:00:00Z', '2026-12-06T07:00:00Z'), status: 'open' }];
    expect(place({ existing })).toHaveLength(3);
  });

  test('a met target places nothing', () => {
    const existing: Run[] = [1, 2, 3].map((i) => ({
      ...iv(`2026-12-0${7 + i}T06:00:00Z`, `2026-12-0${7 + i}T07:00:00Z`),
      status: 'open' as const,
    }));
    expect(place({ existing })).toEqual([]);
  });

  test('skips days that already have a run', () => {
    const existing: Run[] = [{ ...iv('2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z'), status: 'open' }];
    const runs = place({ routine: { perWeek: 3 }, existing });
    expect(runs).toHaveLength(2);
    expect(runs.some((r) => local(r.start).startsWith('2026-12-07'))).toBe(false);
  });
});

describe('placeRuns: the past', () => {
  test('never places before now, rounding up to the quarter hour', () => {
    const runs = place({ routine: { perWeek: 1, days: bits(3) }, now: d('2026-12-09T07:07:00Z') }); // Wednesday
    expect(iso(runs)).toEqual([['2026-12-09T07:15:00.000Z', '2026-12-09T08:15:00.000Z']]);
  });

  test('spreads the rest of the week from today', () => {
    // Thursday 13:00: Thursday's morning has gone, so Fri, Sat, Sun.
    const runs = place({ now: d('2026-12-10T13:00:00Z') });
    expect(runs.map((r) => local(r.start))).toEqual([
      '2026-12-11T06:00:00',
      '2026-12-12T06:00:00',
      '2026-12-13T06:00:00',
    ]);
  });

  test('a week in the past places nothing', () => {
    expect(place({ now: d('2026-12-20T00:00:00Z') })).toEqual([]);
  });
});

describe('placeRuns: daylight saving', () => {
  test('spring forward (London, 28 March 2027): runs stay at 06:00 local', () => {
    const runs = place({
      routine: { perWeek: 7 },
      weekStart: Temporal.PlainDate.from('2027-03-22'),
      now: d('2027-03-01T00:00:00Z'),
    });
    expect(runs.map((r) => local(r.start))).toEqual([
      '2027-03-22T06:00:00',
      '2027-03-23T06:00:00',
      '2027-03-24T06:00:00',
      '2027-03-25T06:00:00',
      '2027-03-26T06:00:00',
      '2027-03-27T06:00:00',
      '2027-03-28T06:00:00',
    ]);
    expect(runs[6]?.start.toISOString()).toBe('2027-03-28T05:00:00.000Z'); // BST
  });

  test('fall back (London, 25 October 2026): runs stay at 06:00 local and the week ends at local midnight', () => {
    const weekStart = Temporal.PlainDate.from('2026-10-19');
    const runs = place({ routine: { perWeek: 7 }, weekStart, now: d('2026-10-01T00:00:00Z') });
    expect(runs.map((r) => local(r.start).slice(11))).toEqual(Array(7).fill('06:00:00'));
    expect(runs[0]?.start.toISOString()).toBe('2026-10-19T05:00:00.000Z'); // BST
    expect(runs[6]?.start.toISOString()).toBe('2026-10-25T06:00:00.000Z'); // GMT
    // A run at 23:30 on Sunday local (GMT) belongs to this week, not the next.
    const existing: Run[] = [{ ...iv('2026-10-25T23:30:00Z', '2026-10-26T00:00:00Z'), status: 'done' }];
    expect(place({ routine: { perWeek: 1 }, weekStart, existing, now: d('2026-10-01T00:00:00Z') })).toEqual([]);
  });

  test('a custom window that starts in the skipped hour starts when clocks resume', () => {
    const runs = place({
      routine: { timeOfDay: 'custom', windowFrom: 60, windowTo: 180, perWeek: 1, days: bits(0) },
      weekStart: Temporal.PlainDate.from('2027-03-22'),
      now: d('2027-03-01T00:00:00Z'),
    });
    expect(runs.map((r) => local(r.start))).toEqual(['2027-03-28T02:00:00']);
  });
});
