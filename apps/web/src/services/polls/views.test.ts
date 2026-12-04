import { expect, test } from 'bun:test';
import type { Poll } from '@/schemas';
import {
  calendarSpots,
  candidatesAt,
  eventsIn,
  heatStep,
  overlaps,
  peopleColumns,
  personColors,
  pollHeat,
} from './views';

const person = (id: string, name: string, extra: object = {}) => ({
  id,
  userId: `u-${id}`,
  guest: false,
  name,
  email: null,
  required: false,
  responded: true,
  holds: false,
  ...extra,
});

const base = {
  organizer: { id: 'u-org', name: 'Org' },
  participants: [person('a', 'Ada Lovelace'), person('org', 'Org'), person('b', 'sam')],
  slots: [],
  answers: [],
  marks: [],
  window: null,
  trip: null,
  day: null,
  tz: 'UTC',
  durationMinutes: 60,
};
const mk = (o: object): Poll => ({ ...base, ...o }) as unknown as Poll;

test('the organizer is colour 0, then the rest in order', () => {
  const m = personColors(mk({ mode: 'slots' }));
  expect([...m.keys()]).toEqual(['org', 'a', 'b']);
  expect(m.get('org')?.color).toBe('blue');
  expect(m.get('a')?.color).toBe('orange');
});

test('a guest view finds the organizer by name', () => {
  const guests = [
    person('a', 'Ada', { userId: null }),
    person('org', 'Org', { userId: null }),
    person('g', '', { guest: true, email: 'zed@x.io' }),
  ];
  const m = personColors(mk({ mode: 'slots', organizer: { id: null, name: 'Org' }, participants: guests }));
  expect([...m.keys()]).toEqual(['org', 'a', 'g']);
  expect(m.get('g')?.initials).toBe('Z');
});

test('colours repeat from the eleventh person', () => {
  const many = Array.from({ length: 12 }, (_, i) => person(`p${i}`, `P${i}`));
  const m = personColors(mk({ mode: 'slots', organizer: { id: 'u-p0', name: 'P0' }, participants: many }));
  expect(m.get('p10')?.color).toBe(m.get('p0')?.color);
  expect([...m.values()].every((v) => v.initials)).toBe(true);
});

test('initials come from the first letters of up to two words', () => {
  const m = personColors(
    mk({
      mode: 'slots',
      participants: [person('org', 'Org'), person('a', 'Ada Lovelace'), person('b', 'sam'), person('c', 'علی رضایی')],
    }),
  );
  expect(m.get('a')?.initials).toBe('AL');
  expect(m.get('b')?.initials).toBe('S');
  expect(m.get('c')?.initials).toBe('عر');
});

test('slot heat: ranked is free, cannot is cannot, the rest unknown', () => {
  const h = pollHeat(
    mk({
      mode: 'slots',
      slots: [{ id: 's1', start: '2026-12-04T19:00:00Z', end: '2026-12-04T20:00:00Z' }],
      answers: [
        { participantId: 'a', ranked: ['s1'], cannot: [] },
        { participantId: 'b', ranked: [], cannot: ['s1'] },
      ],
    }),
  );
  expect(h.total).toBe(3);
  expect(h.cells).toEqual([
    {
      at: Date.parse('2026-12-04T19:00:00Z'),
      end: Date.parse('2026-12-04T20:00:00Z'),
      slotId: 's1',
      free: ['a'],
      maybe: [],
      cannot: ['b'],
      unknown: ['org'],
      points: 1,
    },
  ]);
});

test('trip heat: a cell per day, maybe counts half', () => {
  const h = pollHeat(
    mk({
      mode: 'trip',
      window: { from: '2031-08-08', to: '2031-08-09' },
      trip: { minNights: 1, maxNights: 1, startDays: null, weekend: false },
      marks: [
        { participantId: 'a', levels: 'fm' },
        { participantId: 'b', levels: 'c-' },
      ],
    }),
  );
  expect(h.cells.length).toBe(2);
  expect(h.cells[0]).toMatchObject({ free: ['a'], cannot: ['b'], unknown: ['org'], points: 1, slotId: null });
  expect(h.cells[1]).toMatchObject({ maybe: ['a'], points: 0.5 });
  expect(h.cells[0]?.end).toBe(h.cells[1]?.at as number);
});

test('window heat: a cell per half hour', () => {
  const h = pollHeat(
    mk({
      mode: 'window',
      window: { from: '2031-08-08', to: '2031-08-08' },
      day: { from: 600, to: 660 },
      marks: [{ participantId: 'a', levels: 'fm' }],
    }),
  );
  expect(h.cells.length).toBe(2);
  expect((h.cells[0]?.end ?? 0) - (h.cells[0]?.at ?? 0)).toBe(30 * 60_000);
  expect(h.cells[1]?.points).toBe(0.5);
});

test('heat steps: 0 only for nobody, 5 only for everybody', () => {
  expect(heatStep(0, 6)).toBe(0);
  expect(heatStep(0.5, 6)).toBe(1);
  expect(heatStep(5.5, 6)).toBe(4);
  expect(heatStep(6, 6)).toBe(5);
  expect(heatStep(0, 0)).toBe(0);
});

const ev = (start: string, end: string, allDay = false) =>
  ({ start, end, allDay, summary: 'x' }) as unknown as import('@/schemas').Occurrence;

test('calendar spots: window cells on their wall day and minute; slots in the viewer zone', () => {
  const win = mk({
    mode: 'window',
    tz: 'Europe/London',
    window: { from: '2031-08-08', to: '2031-08-08' },
    day: { from: 600, to: 660 },
  });
  const spots = calendarSpots(win, pollHeat(win).cells, 'UTC');
  expect(spots.map((s) => [s.day.toISOString().slice(0, 10), s.minute])).toEqual([
    ['2031-08-08', 600],
    ['2031-08-08', 630],
  ]);
  const slots = mk({ mode: 'slots', slots: [{ id: 's', start: '2031-08-08T23:30:00Z', end: '2031-08-09T00:30:00Z' }] });
  const [s] = calendarSpots(slots, pollHeat(slots).cells, 'Europe/London');
  expect([s?.day.toISOString().slice(0, 10), s?.minute]).toEqual(['2031-08-09', 30]);
});

test('your events: timed ones overlap a timed cell; all-day ones only count on day cells', () => {
  const win = mk({ mode: 'window', window: { from: '2031-08-08', to: '2031-08-08' }, day: { from: 600, to: 660 } });
  const [a, b] = calendarSpots(win, pollHeat(win).cells, 'UTC');
  const list = [
    ev('2031-08-08T10:15:00Z', '2031-08-08T10:30:00Z'),
    ev('2031-08-08T00:00:00Z', '2031-08-09T00:00:00Z', true),
  ];
  expect(eventsIn(list, a as never, false, 'UTC')).toHaveLength(1);
  expect(eventsIn(list, b as never, false, 'UTC')).toHaveLength(0);
  expect(eventsIn(list, a as never, true, 'UTC')).toHaveLength(2);
});

test('candidates at an instant: the first three that include it', () => {
  const c = (start: string, end: string) => ({ start, end });
  const p = mk({
    candidates: [
      c('2031-08-01T00:00:00Z', '2031-08-03T00:00:00Z'),
      c('2031-08-02T00:00:00Z', '2031-08-04T00:00:00Z'),
      c('2031-08-01T00:00:00Z', '2031-08-02T00:00:00Z'),
      c('2031-07-31T00:00:00Z', '2031-08-03T00:00:00Z'),
      c('2031-07-30T00:00:00Z', '2031-08-03T00:00:00Z'),
    ],
  });
  expect(candidatesAt(p, Date.parse('2031-08-02T12:00:00Z')).map((x) => x.start)).toEqual([
    '2031-08-01T00:00:00Z',
    '2031-08-02T00:00:00Z',
    '2031-07-31T00:00:00Z',
  ]);
});

test('overlap: no required person can not, and free + maybe reach the quorum (everyone when unset)', () => {
  const cell = (o: object) => ({
    at: 0,
    end: 1,
    slotId: null,
    free: [],
    maybe: [],
    cannot: [],
    unknown: [],
    points: 0,
    ...o,
  });
  const req = mk({
    mode: 'trip',
    quorum: null,
    participants: [person('a', 'A', { required: true }), person('b', 'B'), person('c', 'C')],
  });
  expect(overlaps(req, cell({ free: ['a', 'b'], maybe: ['c'] }))).toBe(true);
  expect(overlaps(req, cell({ free: ['a', 'b'], unknown: ['c'] }))).toBe(false);
  const two = { ...req, quorum: 2 } as Poll;
  expect(overlaps(two, cell({ free: ['a'], maybe: ['b'], cannot: ['c'] }))).toBe(true);
  expect(overlaps(two, cell({ free: ['b', 'c'], cannot: ['a'] }))).toBe(false);
});

test('people columns: a day per window column, or its half hours when zoomed', () => {
  const p = mk({
    mode: 'window',
    tz: 'UTC',
    window: { from: '2031-08-01', to: '2031-08-02' },
    day: { from: 18 * 60, to: 19 * 60 },
  });
  const { cells } = pollHeat(p);
  const days = peopleColumns(p, cells, 'UTC', null);
  expect(days).toHaveLength(2);
  expect(days[0]?.cells).toHaveLength(2);
  expect(days[0]?.at).toBe(Date.parse('2031-08-01T18:00:00Z'));
  expect(days[0]?.end).toBe(Date.parse('2031-08-01T19:00:00Z'));
  const zoomed = peopleColumns(p, cells, 'UTC', Date.parse('2031-08-02T00:00:00Z'));
  expect(zoomed.map((c) => c.at)).toEqual([Date.parse('2031-08-02T18:00:00Z'), Date.parse('2031-08-02T18:30:00Z')]);
  const trip = mk({
    mode: 'trip',
    window: { from: '2031-08-01', to: '2031-08-03' },
    trip: { minNights: 1, maxNights: 1 },
  });
  expect(peopleColumns(trip, pollHeat(trip).cells, 'UTC', null)).toHaveLength(3);
});

test('painted heat: every cell, in full, for several people', () => {
  const h = pollHeat(
    mk({
      mode: 'window',
      window: { from: '2031-08-08', to: '2031-08-08' },
      day: { from: 600, to: 690 },
      marks: [
        { participantId: 'a', levels: 'fmc' },
        { participantId: 'b', levels: 'f-m' },
      ],
    }),
  );
  const at = Date.parse('2031-08-08T10:00:00Z');
  const half = 30 * 60_000;
  expect(h).toEqual({
    total: 3,
    cells: [
      { at, end: at + half, slotId: null, free: ['a', 'b'], maybe: [], cannot: [], unknown: ['org'], points: 2 },
      {
        at: at + half,
        end: at + 2 * half,
        slotId: null,
        free: [],
        maybe: ['a'],
        cannot: [],
        unknown: ['org', 'b'],
        points: 0.5,
      },
      {
        at: at + 2 * half,
        end: at + 3 * half,
        slotId: null,
        free: [],
        maybe: ['b'],
        cannot: ['a'],
        unknown: ['org'],
        points: 0.5,
      },
    ],
  });
});
