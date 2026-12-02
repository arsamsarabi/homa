import { expect, test } from 'bun:test';
import type { Poll, PollCandidate } from '@/schemas';
import {
  busyCells,
  candidateLabel,
  cannot,
  dragRun,
  drop,
  finalLabel,
  marksOf,
  move,
  type PaintCell,
  paintLayout,
  rank,
  slotLabel,
  startBallot,
  tripLabel,
  tripMonths,
  unrank,
} from './polls';

const poll = (responded: boolean, ranked: string[] = [], no: string[] = []): Poll =>
  ({
    slots: ['a', 'b', 'c'].map((id) => ({ id, start: '2026-12-04T19:00:00Z', end: '2026-12-04T20:30:00Z' })),
    participants: [{ id: 'p', userId: 'u', name: 'Ada', required: false, responded, holds: false }],
    answers: [{ participantId: 'p', ranked, cannot: no }],
    me: { participantId: 'p', organizer: false },
  }) as unknown as Poll;

test('a slot reads as its day and times in the zone', () => {
  expect(slotLabel('2026-12-04T19:00:00Z', '2026-12-04T20:30:00Z', 'en-GB', 'Europe/London')).toBe(
    'Fri 4 Dec, 19:00 – 20:30',
  );
});

test('before answering, clashes start under can’t; after, the saved answer', () => {
  expect(startBallot(poll(false), ['b'])).toEqual({ ranked: [], unranked: ['a', 'c'], cannot: ['b'] });
  expect(startBallot(poll(true, ['c', 'a'], ['b']), ['a'])).toEqual({
    ranked: ['c', 'a'],
    unranked: [],
    cannot: ['b'],
  });
});

test('rows move between the groups and within the order', () => {
  let b = { ranked: [], unranked: ['a', 'b', 'c'], cannot: [] } as ReturnType<typeof startBallot>;
  b = rank(rank(b, 'b'), 'a');
  expect(b.ranked).toEqual(['b', 'a']);
  expect(move(b, 'a', -1).ranked).toEqual(['a', 'b']);
  expect(move(b, 'b', -1)).toBe(b);
  b = cannot(b, 'b');
  expect(b).toEqual({ ranked: ['a'], unranked: ['c'], cannot: ['b'] });
  expect(unrank(b, 'b').unranked).toEqual(['c', 'b']);
});

test('a drop puts the slot at its place in the group it lands in', () => {
  const b = { ranked: ['a', 'b'], unranked: ['c'], cannot: [] };
  expect(drop(b, 'c', 'ranked', 1)).toEqual({ ranked: ['a', 'c', 'b'], unranked: [], cannot: [] });
  expect(drop(b, 'a', 'ranked', 1)).toEqual({ ranked: ['b', 'a'], unranked: ['c'], cannot: [] });
  expect(drop(b, 'b', 'cannot', 9)).toEqual({ ranked: ['a'], unranked: ['c'], cannot: ['b'] });
});

test('busy cells mark the half hours someone is busy', () => {
  const monday = new Date('2030-12-02T00:00:00Z');
  const cells = busyCells(
    [monday],
    'UTC',
    [{ userId: 'sam', busy: [{ start: '2030-12-02T09:10:00Z', end: '2030-12-02T10:00:00Z' }] }],
    (wall: Date): Date => wall,
  );
  expect([...cells.keys()]).toEqual(['0:540', '0:570']);
  expect(cells.get('0:540')).toEqual(['sam']);
});

test('a trip reads as its first and last day and its nights', () => {
  expect(tripLabel('2031-08-07T23:00:00Z', '2031-08-12T23:00:00Z', 4, 'en-GB', 'Europe/London')).toBe(
    'Fri 8 Aug – Tue 12 Aug · 4 nights',
  );
  expect(tripLabel('2031-08-07T23:00:00Z', '2031-08-09T23:00:00Z', 1, 'en-GB', 'Europe/London')).toContain('· 1 night');
  // West of UTC across the autumn clock change: the last day is still 4 Nov.
  expect(tripLabel('2031-11-01T07:00:00Z', '2031-11-05T08:00:00Z', 4, 'en-GB', 'America/Los_Angeles')).toBe(
    'Sat 1 Nov – Tue 4 Nov · 4 nights',
  );
  expect(tripLabel('2031-08-07T23:00:00Z', '2031-08-12T23:00:00Z', 4, 'fa', 'Europe/London')).toContain('· 4 شب');
});

test('trip cells group by month, then by week from the week start', () => {
  const def = {
    mode: 'trip',
    from: '2031-07-30',
    to: '2031-08-04',
    tz: 'UTC',
    minNights: 1,
    maxNights: 2,
    startDays: null,
    weekend: false,
  } as const;
  const months = tripMonths(paintLayout(def), 1);
  const iso = (m: ReturnType<typeof tripMonths>): string[][][] =>
    m.map((w) => w.map((d) => d.map((c) => c.day.toISOString().slice(8, 10))));
  // Wed 30 Jul – Mon 4 Aug, weeks from Monday.
  expect(iso(months)).toEqual([[['30', '31']], [['01', '02', '03'], ['04']]]);
});

test('window cells sit on their day and half-hour row', () => {
  const def = {
    mode: 'window',
    from: '2031-08-01',
    to: '2031-08-01',
    tz: 'Europe/London',
    dayFrom: 1080,
    dayTo: 1140,
    durationMinutes: 30,
  } as const;
  expect(paintLayout(def).map((c) => [c.day.toISOString(), c.slot])).toEqual([
    ['2031-08-01T00:00:00.000Z', 0],
    ['2031-08-01T00:00:00.000Z', 1],
  ]);
});

test('a window drag paints the days × half hours between its ends', () => {
  const def = {
    mode: 'window',
    from: '2031-08-01',
    to: '2031-08-03',
    tz: 'UTC',
    dayFrom: 600,
    dayTo: 720,
    durationMinutes: 30,
  } as const;
  const cells = paintLayout(def);
  const hhmm = (ms: number): string => new Date(ms).toISOString().slice(8, 16);
  // From 1 Aug 10:30 to 2 Aug 11:00: two days, two half hours each.
  expect(dragRun(cells, cells[1] as PaintCell, cells[6] as PaintCell).map(hhmm)).toEqual([
    '01T10:30',
    '01T11:00',
    '02T10:30',
    '02T11:00',
  ]);
});

test('marks read from a levels string, one char per cell; unknown cells are left out', () => {
  const def = {
    mode: 'trip',
    from: '2031-08-01',
    to: '2031-08-04',
    tz: 'UTC',
    minNights: 1,
    maxNights: 1,
    startDays: null,
    weekend: false,
  } as const;
  expect([...marksOf(def, 'fm-c')]).toEqual([
    [Date.UTC(2031, 7, 1), 'free'],
    [Date.UTC(2031, 7, 2), 'maybe'],
    [Date.UTC(2031, 7, 4), 'cannot'],
  ]);
  expect(marksOf(def, '').size).toBe(0);
});

test('a finalized trip reads in UTC wherever you are; other polls read in your zone', () => {
  const trip = { mode: 'trip', finalStart: '2031-08-01T00:00:00Z', finalEnd: '2031-08-04T00:00:00Z' } as const;
  expect(finalLabel(trip, 'en', 'America/Los_Angeles')).toBe('Fri 1 Aug – Sun 3 Aug · 2 nights');
  expect(finalLabel({ ...trip, finalStart: null }, 'en', 'UTC')).toBeNull();
  const window = { mode: 'window', finalStart: '2031-08-01T17:00:00Z', finalEnd: '2031-08-01T19:00:00Z' } as const;
  expect(finalLabel(window, 'en', 'Europe/London')).toBe(
    slotLabel(window.finalStart, window.finalEnd, 'en', 'Europe/London'),
  );
});

test('window times read in the poll’s zone, not the viewer’s', () => {
  const window = {
    mode: 'window',
    tz: 'Europe/London',
    finalStart: '2031-08-01T17:00:00Z',
    finalEnd: '2031-08-01T19:00:00Z',
  } as const;
  expect(finalLabel(window, 'en', 'America/Los_Angeles')).toBe(
    slotLabel(window.finalStart, window.finalEnd, 'en', 'Europe/London'),
  );
  const win = { mode: 'window', tz: 'Europe/London' } as Poll;
  const c = { start: window.finalStart, end: window.finalEnd, nights: null } as PollCandidate;
  expect(candidateLabel(win, c, 'en')).toBe(slotLabel(c.start, c.end, 'en', 'Europe/London'));
});
