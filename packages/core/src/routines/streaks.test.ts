import { describe, expect, test } from 'bun:test';
import type { Run, RunStatus } from './place';
import { isMissed, routineStats, weekOf } from './streaks';

const TZ = 'Europe/London';
const MONDAY = 1;
const SUNDAY = 0;
const NOW = new Date('2026-12-10T12:00:00Z'); // Thursday; this week starts Mon 7 Dec

const run = (start: string, status: RunStatus): Run => {
  const s = new Date(start);
  return { start: s, end: new Date(s.getTime() + 3_600_000), status };
};
/** `count` done runs in the week of `monday`. */
const doneWeek = (monday: string, count: number): Run[] =>
  Array.from({ length: count }, (_, i) => run(`${Temporal.PlainDate.from(monday).add({ days: i })}T06:00:00Z`, 'done'));

describe('weekOf', () => {
  test('respects the week-start day', () => {
    const sun = new Date('2026-12-13T12:00:00Z');
    expect(weekOf(sun, MONDAY, TZ).toString()).toBe('2026-12-07');
    expect(weekOf(sun, SUNDAY, TZ).toString()).toBe('2026-12-13');
    expect(weekOf(sun, 6, TZ).toString()).toBe('2026-12-12'); // Saturday start
  });

  test('uses the local date in the zone', () => {
    // 23:30 UTC Sunday is already Monday in Tehran.
    const t = new Date('2026-12-13T23:30:00Z');
    expect(weekOf(t, MONDAY, TZ).toString()).toBe('2026-12-07');
    expect(weekOf(t, MONDAY, 'Asia/Tehran').toString()).toBe('2026-12-14');
  });
});

describe('isMissed', () => {
  test('open and ended more than 24 hours ago', () => {
    const r = run('2026-12-08T06:00:00Z', 'open'); // ends 07:00 on the 8th
    expect(isMissed(r, new Date('2026-12-09T07:00:00Z'))).toBe(false);
    expect(isMissed(r, new Date('2026-12-09T07:00:01Z'))).toBe(true);
    expect(isMissed({ ...r, status: 'done' }, new Date('2026-12-20T00:00:00Z'))).toBe(false);
    expect(isMissed({ ...r, status: 'skipped' }, new Date('2026-12-20T00:00:00Z'))).toBe(false);
  });
});

describe('routineStats', () => {
  test('no runs', () => {
    const s = routineStats([], 3, MONDAY, TZ, NOW);
    expect(s.thisWeek).toEqual({ done: 0, target: 3 });
    expect(s.currentStreak).toBe(0);
    expect(s.bestStreak).toBe(0);
    expect(s.weeks).toHaveLength(12);
    expect(s.weeks[0]?.start).toBe('2026-09-21');
    expect(s.weeks[11]).toEqual({ start: '2026-12-07', done: 0, skipped: 0, missed: 0 });
  });

  test('counts done, skipped and missed per week', () => {
    const runs = [
      run('2026-12-07T06:00:00Z', 'done'),
      run('2026-12-08T06:00:00Z', 'skipped'),
      run('2026-12-08T18:00:00Z', 'open'), // missed: ended over a day before NOW
      run('2026-12-10T06:00:00Z', 'open'), // still open, not missed yet
      run('2026-12-03T06:00:00Z', 'done'), // last week
    ];
    const s = routineStats(runs, 3, MONDAY, TZ, NOW);
    expect(s.thisWeek).toEqual({ done: 1, target: 3 });
    expect(s.weeks[11]).toEqual({ start: '2026-12-07', done: 1, skipped: 1, missed: 1 });
    expect(s.weeks[10]).toEqual({ start: '2026-11-30', done: 1, skipped: 0, missed: 0 });
  });

  test('current streak counts back through full weeks; this week joins once met', () => {
    const past = [...doneWeek('2026-11-16', 2), ...doneWeek('2026-11-23', 2), ...doneWeek('2026-11-30', 3)];
    const notYet = routineStats([...past, ...doneWeek('2026-12-07', 1)], 2, MONDAY, TZ, NOW);
    expect(notYet.currentStreak).toBe(3);
    const met = routineStats([...past, ...doneWeek('2026-12-07', 2)], 2, MONDAY, TZ, NOW);
    expect(met.currentStreak).toBe(4);
    expect(met.thisWeek).toEqual({ done: 2, target: 2 });
  });

  test('a short week breaks the streak; best streak remembers the longest', () => {
    const runs = [
      ...doneWeek('2026-10-05', 2),
      ...doneWeek('2026-10-12', 2),
      ...doneWeek('2026-10-19', 2),
      ...doneWeek('2026-10-26', 1), // short
      ...doneWeek('2026-11-02', 2),
      // nothing 9 Nov – 29 Nov
      ...doneWeek('2026-11-30', 2),
    ];
    const s = routineStats(runs, 2, MONDAY, TZ, NOW);
    expect(s.bestStreak).toBe(3);
    expect(s.currentStreak).toBe(1); // last week; this week not met yet
  });

  test('last week not met means no current streak, even if earlier weeks were', () => {
    const s = routineStats([...doneWeek('2026-11-23', 2)], 2, MONDAY, TZ, NOW);
    expect(s.currentStreak).toBe(0);
    expect(s.bestStreak).toBe(1);
  });

  test('skipped and missed runs do not count toward the target', () => {
    const runs = [run('2026-12-01T06:00:00Z', 'skipped'), run('2026-12-02T06:00:00Z', 'open')];
    expect(routineStats(runs, 1, MONDAY, TZ, NOW).currentStreak).toBe(0);
  });

  test('week boundaries follow the week-start day', () => {
    // Done on Sun 6 Dec and Mon 7 Dec: one week when weeks start Sunday, two when Monday.
    const runs = [run('2026-12-06T10:00:00Z', 'done'), run('2026-12-07T10:00:00Z', 'done')];
    const sunday = routineStats(runs, 2, SUNDAY, TZ, NOW);
    expect(sunday.thisWeek.done).toBe(2);
    expect(sunday.currentStreak).toBe(1);
    expect(sunday.weeks[11]?.start).toBe('2026-12-06');
    const monday = routineStats(runs, 2, MONDAY, TZ, NOW);
    expect(monday.thisWeek.done).toBe(1);
    expect(monday.currentStreak).toBe(0);
  });

  test('runs after this week are ignored', () => {
    const s = routineStats([run('2026-12-15T06:00:00Z', 'done')], 1, MONDAY, TZ, NOW);
    expect(s.thisWeek.done).toBe(0);
    expect(s.bestStreak).toBe(0);
  });

  test('streaks across a clock change', () => {
    // Weeks of 19 Oct (BST to GMT on Sun 25 Oct) and 26 Oct. A Sunday 23:30 GMT run stays in its week.
    const runs = [
      run('2026-10-19T06:00:00Z', 'done'),
      run('2026-10-25T23:30:00Z', 'done'),
      ...doneWeek('2026-10-26', 2),
    ];
    const s = routineStats(runs, 2, MONDAY, TZ, new Date('2026-10-28T12:00:00Z'));
    expect(s.currentStreak).toBe(2);
    expect(s.weeks.slice(-2).map((w) => [w.start, w.done])).toEqual([
      ['2026-10-19', 2],
      ['2026-10-26', 2],
    ]);
  });
});
