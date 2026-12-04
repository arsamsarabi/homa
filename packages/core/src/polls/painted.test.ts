import { describe, expect, test } from 'bun:test';
import { type PaintDef, type Person, paintCandidates, paintCells, personOn, rankCandidates } from './painted';

const trip = (o: Partial<Extract<PaintDef, { mode: 'trip' }>> = {}): PaintDef => ({
  mode: 'trip',
  from: '2031-08-01',
  to: '2031-08-10',
  tz: 'Europe/London',
  minNights: 2,
  maxNights: 2,
  startDays: null,
  weekend: false,
  ...o,
});
const win = (o: Partial<Extract<PaintDef, { mode: 'window' }>> = {}): PaintDef => ({
  mode: 'window',
  from: '2031-03-03',
  to: '2031-03-03',
  tz: 'Europe/London',
  dayFrom: 18 * 60,
  dayTo: 21 * 60,
  durationMinutes: 120,
  ...o,
});
const day = (d: string, tz = 'Europe/London'): number =>
  Temporal.PlainDate.from(d).toZonedDateTime({ timeZone: tz }).epochMilliseconds;

describe('paintCells', () => {
  test('a trip has one cell per day, at local midnight', () => {
    const cells = paintCells(trip());
    expect(cells).toHaveLength(10);
    expect(cells[0]?.getTime()).toBe(day('2031-08-01'));
  });
  test('a window has half-hours inside the daily hours', () => {
    expect(paintCells(win()).map((c) => c.toISOString())).toEqual([
      '2031-03-03T18:00:00.000Z',
      '2031-03-03T18:30:00.000Z',
      '2031-03-03T19:00:00.000Z',
      '2031-03-03T19:30:00.000Z',
      '2031-03-03T20:00:00.000Z',
      '2031-03-03T20:30:00.000Z',
    ]);
  });
  test('a day that loses an hour keeps every local half-hour once', () => {
    const cells = paintCells(
      win({ from: '2031-03-30', to: '2031-03-30', dayFrom: 0, dayTo: 240, durationMinutes: 30 }),
    );
    expect(new Set(cells.map((c) => c.getTime())).size).toBe(cells.length);
  });
});

describe('paintCandidates over the repeated autumn hour', () => {
  test('every window candidate covers only paintable cells', () => {
    const def = win({ from: '2031-10-26', to: '2031-10-26', dayFrom: 0, dayTo: 240, durationMinutes: 120 });
    const cells = new Set(paintCells(def).map((c) => c.getTime()));
    const found = paintCandidates(def);
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) for (const cell of c.cells) expect(cells.has(cell.getTime())).toBe(true);
  });
});

describe('paintCandidates', () => {
  test('a trip covers nights + 1 days and stays inside the window', () => {
    const c = paintCandidates(trip());
    expect(c).toHaveLength(8); // starts 1..8 Aug, 2 nights each
    expect(c[0]?.cells).toHaveLength(3);
    expect(c[0]?.nights).toBe(2);
  });
  test('start days limit the first day (bit 0 is Sunday)', () => {
    // 1 Aug 2031 is a Friday: bit 5.
    const c = paintCandidates(trip({ startDays: 1 << 5 }));
    expect(c.map((x) => x.start.getTime())).toEqual([day('2031-08-01'), day('2031-08-08')]);
  });
  test('weekend needs a Saturday night inside the trip', () => {
    const c = paintCandidates(trip({ minNights: 1, maxNights: 1, weekend: true }));
    expect(c.map((x) => x.start.getTime())).toEqual([day('2031-08-02'), day('2031-08-09')]);
  });
  test('a window start must end by the daily end', () => {
    expect(paintCandidates(win()).map((x) => x.start.toISOString())).toEqual([
      '2031-03-03T18:00:00.000Z',
      '2031-03-03T18:30:00.000Z',
      '2031-03-03T19:00:00.000Z',
    ]);
    expect(paintCandidates(win())[0]?.cells).toHaveLength(4);
  });
});

describe('personOn', () => {
  const cells = [new Date(1), new Date(2)];
  const m = (a: string | undefined, b: string | undefined): Map<number, 'free' | 'maybe' | 'cannot'> =>
    new Map(
      [
        [1, a],
        [2, b],
      ].filter((x): x is [number, 'free' | 'maybe' | 'cannot'] => Boolean(x[1])),
    );
  test.each([
    ['free', 'free', 'free'],
    ['free', 'maybe', 'maybe'],
    ['maybe', 'cannot', 'cannot'],
    ['free', undefined, 'unknown'],
    [undefined, 'cannot', 'cannot'],
  ] as const)('%s + %s = %s', (a, b, want) => expect(personOn(cells, m(a, b))).toBe(want));
});

describe('rankCandidates', () => {
  const c = paintCandidates(win());
  const all = (level: 'free' | 'maybe' | 'cannot'): Map<number, typeof level> =>
    new Map(paintCells(win()).map((x) => [x.getTime(), level]));
  const p = (id: string, marks: Map<number, 'free' | 'maybe' | 'cannot'>, required = false): Person => ({
    participantId: id,
    required,
    marks,
  });

  test("a required person who can't makes it ineligible", () => {
    const r = rankCandidates(c, [p('a', all('cannot'), true), p('b', all('free'))], 1);
    expect(r.every((x) => !x.eligible)).toBe(true);
    expect(r[0]?.reason).toEqual({ requiredCannot: ['a'] });
  });
  test('maybe counts half a point and toward the quorum', () => {
    const r = rankCandidates(c, [p('a', all('maybe')), p('b', all('free'))], null);
    expect(r[0]).toMatchObject({ points: 1.5, eligible: true, free: ['b'], maybe: ['a'] });
  });
  test('ties go to fewer maybes, then the earlier start', () => {
    const late = new Map(all('free'));
    late.set(c[0]?.start.getTime() ?? 0, 'maybe');
    const r = rankCandidates(c, [p('a', late)], null);
    expect(r.map((x) => x.start.toISOString())).toEqual([
      '2031-03-03T18:30:00.000Z',
      '2031-03-03T19:00:00.000Z',
      '2031-03-03T18:00:00.000Z',
    ]);
  });
  test('longer trips win a tie, and at most `max` come back', () => {
    const t = trip({ minNights: 1, maxNights: 3 });
    const free = new Map(paintCells(t).map((x) => [x.getTime(), 'free' as const]));
    const r = rankCandidates(paintCandidates(t), [p('a', free)], null, 5);
    expect(r).toHaveLength(5);
    expect(r[0]?.nights).toBe(3);
  });
});
