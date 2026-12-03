import { describe, expect, test } from 'bun:test';
import {
  byUrgency,
  type FreeDay,
  freeByDay,
  type PlanInput,
  type PlannedBlock,
  type PlanningHours,
  type PlanTask,
  planTasks,
  suggestUndated,
} from './plan';

const TZ = 'Europe/London';
const MON = Temporal.PlainDate.from('2026-12-07'); // a Monday; London is on UTC in December
const WEEKDAYS = 0b0111110; // bit 0 = Sunday
const EVERY_DAY = 0b1111111;
const HOURS: PlanningHours = { from: 9 * 60, to: 18 * 60, days: WEEKDAYS };

const d = (s: string): Date => new Date(s);
const iv = (start: string, end: string): { start: Date; end: Date } => ({ start: d(start), end: d(end) });
const local = (t: Date | undefined, tz = TZ): string =>
  Temporal.Instant.fromEpochMilliseconds(Number(t)).toZonedDateTimeISO(tz).toPlainDateTime().toString();

let n = 0;
const task = (t: Partial<PlanTask> = {}): PlanTask => ({
  id: `t${++n}`,
  estimateMinutes: 60,
  due: null,
  priority: 0,
  order: n,
  ...t,
});
const plan = (p: Partial<PlanInput> = {}): ReturnType<typeof planTasks> =>
  planTasks({
    tasks: [],
    busy: [],
    hours: HOURS,
    range: { from: MON, to: MON.add({ days: 4 }) },
    tz: TZ,
    now: d('2026-12-01T00:00:00Z'),
    ...p,
  });
const slots = (r: ReturnType<typeof planTasks>): string[][] =>
  r.blocks.map((b) => [b.taskId, local(b.start), local(b.end), b.late ? 'late' : '']);

describe('planTasks: placing', () => {
  test('places tasks back to back with a 10-minute gap from the hours start', () => {
    const a = task();
    const b = task({ estimateMinutes: 30 });
    expect(slots(plan({ tasks: [a, b] }))).toEqual([
      [a.id, '2026-12-07T09:00:00', '2026-12-07T10:00:00', ''],
      [b.id, '2026-12-07T10:10:00', '2026-12-07T10:40:00', ''],
    ]);
  });

  test('a task without an estimate takes 30 minutes', () => {
    const a = task({ estimateMinutes: null });
    expect(slots(plan({ tasks: [a] }))).toEqual([[a.id, '2026-12-07T09:00:00', '2026-12-07T09:30:00', '']]);
  });

  test('skips busy time; no gap is kept from events', () => {
    const a = task();
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-07T09:30:00Z')];
    expect(slots(plan({ tasks: [a], busy }))).toEqual([[a.id, '2026-12-07T09:30:00', '2026-12-07T10:30:00', '']]);
  });

  test('drops the gap when that is the only way to fit', () => {
    // 09:00–11:00 is the only free time all week: two 60-minute tasks fill it exactly.
    const busy = [
      iv('2026-12-07T11:00:00Z', '2026-12-07T18:00:00Z'),
      iv('2026-12-08T09:00:00Z', '2026-12-11T18:00:00Z'),
    ];
    const a = task();
    const b = task();
    expect(slots(plan({ tasks: [a, b], busy }))).toEqual([
      [a.id, '2026-12-07T09:00:00', '2026-12-07T10:00:00', ''],
      [b.id, '2026-12-07T10:00:00', '2026-12-07T11:00:00', ''],
    ]);
  });

  test('moves to the next allowed day when a day is full, skipping the weekend', () => {
    const range = { from: Temporal.PlainDate.from('2026-12-11'), to: Temporal.PlainDate.from('2026-12-14') }; // Fri–Mon
    const busy = [iv('2026-12-11T09:00:00Z', '2026-12-11T18:00:00Z')];
    const a = task();
    expect(slots(plan({ tasks: [a], busy, range }))).toEqual([
      [a.id, '2026-12-14T09:00:00', '2026-12-14T10:00:00', ''],
    ]);
  });

  test('keeps inside the planning hours', () => {
    const a = task({ estimateMinutes: 120 });
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-07T17:00:00Z')]; // only 17:00–18:00 left Monday
    expect(slots(plan({ tasks: [a], busy }))).toEqual([[a.id, '2026-12-08T09:00:00', '2026-12-08T11:00:00', '']]);
  });

  test('all-day hours (00:00–24:00, every day) fill to midnight', () => {
    const a = task({ estimateMinutes: 240 });
    const busy = [iv('2026-12-07T00:00:00Z', '2026-12-07T20:00:00Z')];
    const r = plan({ tasks: [a], busy, hours: { from: 0, to: 1440, days: EVERY_DAY } });
    expect(slots(r)).toEqual([[a.id, '2026-12-07T20:00:00', '2026-12-08T00:00:00', '']]);
  });

  test('no allowed days or empty hours places nothing', () => {
    const a = task();
    expect(plan({ tasks: [a], hours: { ...HOURS, days: 0 } }).unplaced).toEqual([
      { taskId: a.id, reason: 'no-time-in-range' },
    ]);
    expect(plan({ tasks: [a], hours: { from: 600, to: 600, days: WEEKDAYS } }).blocks).toEqual([]);
  });
});

describe('planTasks: now and the range', () => {
  test('a range starting today starts at now, rounded up to the quarter hour', () => {
    const a = task();
    const r = plan({ tasks: [a], now: d('2026-12-07T11:07:00Z') });
    expect(slots(r)).toEqual([[a.id, '2026-12-07T11:15:00', '2026-12-07T12:15:00', '']]);
  });

  test('after the hours today it starts on the next allowed day', () => {
    const a = task();
    const r = plan({ tasks: [a], now: d('2026-12-07T18:30:00Z') });
    expect(slots(r)).toEqual([[a.id, '2026-12-08T09:00:00', '2026-12-08T10:00:00', '']]);
  });

  test('a single-day range runs to the end of that day only', () => {
    const a = task();
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-07T18:00:00Z')];
    const r = plan({ tasks: [a], busy, range: { from: MON, to: MON } });
    expect(r.blocks).toEqual([]);
    expect(r.unplaced).toEqual([{ taskId: a.id, reason: 'no-time-in-range' }]);
  });

  test('a full range places everything that fits and reports the rest', () => {
    // 7 hours fit a day with 10-minute gaps, then an 8th at 17:00 without the gap.
    const tasks = Array.from({ length: 45 }, () => task());
    const r = plan({ tasks });
    expect(r.blocks).toHaveLength(40);
    expect(r.unplaced.map((u) => u.taskId)).toEqual(tasks.slice(40).map((t) => t.id));
    expect(local(r.blocks[39]?.start)).toBe('2026-12-11T17:00:00');
    for (const b of r.blocks) expect(b.late).toBe(false);
    const sorted = [...r.blocks].sort((x, y) => x.start.getTime() - y.start.getTime());
    for (const [i, b] of sorted.entries()) if (i) expect(b.start >= (sorted[i - 1] as PlannedBlock).end).toBe(true);
  });
});

describe('planTasks: order and due dates', () => {
  test('overdue first, then by due, then priority, then the given order', () => {
    const undatedLow = task({ priority: 1, order: 1 });
    const undatedHigh = task({ priority: 3, order: 2 });
    const undatedHighLater = task({ priority: 3, order: 3 });
    const dueWed = task({ due: d('2026-12-09T23:59:00Z') });
    const dueTueLow = task({ due: d('2026-12-08T23:59:00Z'), priority: 1 });
    const dueTueHigh = task({ due: d('2026-12-08T23:59:00Z'), priority: 3 });
    const overdue = task({ due: d('2026-12-05T12:00:00Z') });
    const r = plan({
      tasks: [undatedLow, undatedHigh, undatedHighLater, dueWed, dueTueLow, dueTueHigh, overdue],
      now: d('2026-12-07T09:00:00Z'),
    });
    expect(r.blocks.map((b) => b.taskId)).toEqual([
      overdue.id,
      dueTueHigh.id,
      dueTueLow.id,
      dueWed.id,
      undatedHigh.id,
      undatedHighLater.id,
      undatedLow.id,
    ]);
  });

  test('an overdue task goes in the earliest free time, flagged late', () => {
    const a = task({ due: d('2026-12-06T17:00:00Z') });
    const r = plan({ tasks: [a], now: d('2026-12-07T10:00:00Z') });
    expect(slots(r)).toEqual([[a.id, '2026-12-07T10:00:00', '2026-12-07T11:00:00', 'late']]);
  });

  test('a task ends by its due time', () => {
    const early = task({ due: d('2026-12-07T09:30:00Z') }); // 60 minutes can't end by 09:30
    const fine = task({ due: d('2026-12-07T12:00:00Z') });
    const r = plan({ tasks: [early, fine] });
    expect(slots(r)).toEqual([
      [early.id, '2026-12-07T09:00:00', '2026-12-07T10:00:00', 'late'],
      [fine.id, '2026-12-07T10:10:00', '2026-12-07T11:10:00', ''],
    ]);
  });

  test("a task that doesn't fit before its due is placed after it, flagged late", () => {
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-07T18:00:00Z')];
    const a = task({ due: d('2026-12-07T23:59:00Z') });
    expect(slots(plan({ tasks: [a], busy }))).toEqual([[a.id, '2026-12-08T09:00:00', '2026-12-08T10:00:00', 'late']]);
  });

  test('a due time after the range is not late when it fits in the range', () => {
    const a = task({ due: d('2026-12-20T12:00:00Z') });
    expect(slots(plan({ tasks: [a] }))).toEqual([[a.id, '2026-12-07T09:00:00', '2026-12-07T10:00:00', '']]);
  });

  test('unplaced reasons: due inside the range vs. undated or due after it', () => {
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-11T18:00:00Z')];
    const dueIn = task({ due: d('2026-12-08T23:59:00Z') });
    const overdue = task({ due: d('2026-12-01T12:00:00Z') });
    const dueAfter = task({ due: d('2026-12-20T12:00:00Z') });
    const undated = task();
    const r = plan({ tasks: [undated, dueAfter, dueIn, overdue], busy });
    expect(r.blocks).toEqual([]);
    expect(r.unplaced).toEqual([
      { taskId: overdue.id, reason: 'no-time-before-due' },
      { taskId: dueIn.id, reason: 'no-time-before-due' },
      { taskId: dueAfter.id, reason: 'no-time-in-range' },
      { taskId: undated.id, reason: 'no-time-in-range' },
    ]);
  });

  test('a task longer than any free stretch is unplaced without blocking later ones', () => {
    const big = task({ estimateMinutes: 600 });
    const small = task();
    const r = plan({ tasks: [big, small] });
    expect(r.unplaced).toEqual([{ taskId: big.id, reason: 'no-time-in-range' }]);
    expect(slots(r)).toEqual([[small.id, '2026-12-07T09:00:00', '2026-12-07T10:00:00', '']]);
  });
});

describe('planTasks: DST', () => {
  test('spring forward: 09:00 local on both sides of the change', () => {
    // London goes to BST on Sunday 2026-03-29.
    const range = { from: Temporal.PlainDate.from('2026-03-27'), to: Temporal.PlainDate.from('2026-03-30') };
    const busy = [iv('2026-03-27T09:00:00Z', '2026-03-27T18:00:00Z')]; // Friday full
    const a = task();
    const now = d('2026-03-01T00:00:00Z');
    const r = plan({ tasks: [a], busy, range, now, hours: { ...HOURS, days: EVERY_DAY } });
    expect(slots(r)).toEqual([[a.id, '2026-03-28T09:00:00', '2026-03-28T10:00:00', '']]);
    const b = task();
    const sun = plan({
      tasks: [b],
      now,
      range: { from: Temporal.PlainDate.from('2026-03-29'), to: Temporal.PlainDate.from('2026-03-29') },
      hours: { ...HOURS, days: EVERY_DAY },
    });
    expect(sun.blocks[0]?.start.toISOString()).toBe('2026-03-29T08:00:00.000Z');
    expect(local(sun.blocks[0]?.start)).toBe('2026-03-29T09:00:00');
  });

  test('fall back: 00:00–24:00 on the change day is 25 hours long', () => {
    // London goes back to GMT on Sunday 2026-10-25.
    const day = Temporal.PlainDate.from('2026-10-25');
    const a = task({ estimateMinutes: 240 });
    const busy = [iv('2026-10-24T23:00:00Z', '2026-10-25T20:00:00Z')]; // local 00:00–20:00 (21 h)
    const r = plan({
      tasks: [a],
      busy,
      now: d('2026-10-01T00:00:00Z'),
      range: { from: day, to: day },
      hours: { from: 0, to: 1440, days: EVERY_DAY },
    });
    expect(slots(r)).toEqual([[a.id, '2026-10-25T20:00:00', '2026-10-26T00:00:00', '']]);
    const free = freeByDay(
      [],
      [],
      { from: 0, to: 1440, days: EVERY_DAY },
      { from: day, to: day },
      TZ,
      d('2026-10-01T00:00:00Z'),
    );
    expect(free[0]?.freeMinutes).toBe(25 * 60);
  });
});

describe('freeByDay', () => {
  const range = { from: MON, to: MON.add({ days: 6 }) };
  const now = d('2026-12-01T00:00:00Z');

  test('free minutes and the longest stretch per planning day, counting events and blocks', () => {
    const busy = [iv('2026-12-07T12:00:00Z', '2026-12-07T13:00:00Z')];
    const blocks = [iv('2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z')];
    const days = freeByDay(busy, blocks, HOURS, range, TZ, now);
    expect(days.map((x) => x.day.toString())).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(days[0]).toEqual({ day: MON, freeMinutes: 7 * 60, longestStretch: 5 * 60 });
    expect(days[1]).toEqual({ day: MON.add({ days: 1 }), freeMinutes: 9 * 60, longestStretch: 9 * 60 });
  });

  test('today counts from now, rounded up to the quarter hour; past days are 0', () => {
    const days = freeByDay([], [], HOURS, range, TZ, d('2026-12-08T16:50:00Z'));
    expect(days[0]?.freeMinutes).toBe(0);
    expect(days[1]).toEqual({ day: MON.add({ days: 1 }), freeMinutes: 60, longestStretch: 60 });
  });

  test('whole minutes when busy time ends mid-minute', () => {
    const busy = [iv('2026-12-07T09:00:00Z', '2026-12-07T12:00:30Z')];
    expect(freeByDay(busy, [], HOURS, range, TZ, now)[0]).toEqual({
      day: MON,
      freeMinutes: 6 * 60 - 1,
      longestStretch: 6 * 60 - 1,
    });
  });
});

describe('byUrgency', () => {
  test('overdue first, then by due, undated last, then priority and order', () => {
    const now = d('2026-12-07T08:00:00Z');
    const undated = task({ priority: 3 });
    const later = task({ due: d('2026-12-09T00:00:00Z') });
    const soon = task({ due: d('2026-12-08T00:00:00Z') });
    const overdue = task({ due: d('2026-12-01T00:00:00Z') });
    expect(byUrgency([undated, later, soon, overdue], now).map((t) => t.id)).toEqual([
      overdue.id,
      soon.id,
      later.id,
      undated.id,
    ]);
  });
});

describe('suggestUndated', () => {
  const day = (date: string, freeMinutes: number, longestStretch: number): FreeDay => ({
    day: Temporal.PlainDate.from(date),
    freeMinutes,
    longestStretch,
  });

  test('up to 5 undated tasks that fit the longest stretch, highest priority first', () => {
    const tasks = [
      task({ priority: 1 }),
      task({ priority: 3, estimateMinutes: 180 }), // too long for 120
      task({ priority: 2 }),
      task({ priority: 3 }),
      task({ due: d('2026-12-09T12:00:00Z') }), // dated
      task({ estimateMinutes: null }),
      task(),
      task(),
    ];
    const out = suggestUndated([day('2026-12-07', 180, 120)], tasks);
    expect(out).toEqual([
      {
        day: Temporal.PlainDate.from('2026-12-07'),
        freeMinutes: 180,
        taskIds: [3, 2, 0, 5, 6].map((i) => (tasks[i] as PlanTask).id),
      },
    ]);
  });

  test('skips days under an hour free and days where nothing fits', () => {
    const tasks = [task({ estimateMinutes: 90 })];
    expect(suggestUndated([day('2026-12-07', 59, 59), day('2026-12-08', 120, 60)], tasks)).toEqual([]);
  });
});
