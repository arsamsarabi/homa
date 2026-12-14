import { describe, expect, test } from 'bun:test';
import type { Routine, RoutineRun } from '@/schemas';
import { formOf, hhmmOf, routineBody, routineErrors, routinesIn, splitRuns } from './routines';

const routine = (id: string, extra: Partial<Routine> = {}): Routine => ({
  id,
  title: id,
  color: '#7d7fa3',
  notes: null,
  durationMinutes: 60,
  perWeek: 3,
  days: 127,
  timeOfDay: 'any',
  windowFrom: null,
  windowTo: null,
  calendarId: 'c1',
  reminderMinutes: null,
  participants: [],
  nudge: true,
  tz: 'Europe/London',
  pausedAt: null,
  archivedAt: null,
  stats: { thisWeek: { done: 0, target: 3 }, currentStreak: 0, bestStreak: 0, weeks: [] },
  nextRun: null,
  unplacedThisWeek: 0,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  ...extra,
});
const run = (id: string, start: string, end: string): RoutineRun => ({
  id,
  routineId: 'r',
  eventId: null,
  start,
  end,
  status: 'open',
  missed: false,
  checkedAt: null,
  completionNote: null,
});
const DEFAULTS = { calendarId: 'c1', tz: 'Asia/Tehran', color: '#669070' };

describe('routines', () => {
  test('filters: archived wins over paused', () => {
    const list = [
      routine('a'),
      routine('p', { pausedAt: '2026-11-02T00:00:00Z' }),
      routine('x', { pausedAt: '2026-11-02T00:00:00Z', archivedAt: '2026-11-03T00:00:00Z' }),
    ];
    expect(routinesIn(list, 'active').map((r) => r.id)).toEqual(['a']);
    expect(routinesIn(list, 'paused').map((r) => r.id)).toEqual(['p']);
    expect(routinesIn(list, 'archived').map((r) => r.id)).toEqual(['x']);
  });

  test('sessions split at now: upcoming soonest first, past latest first', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    const { upcoming, past } = splitRuns(
      [
        run('later', '2026-12-04T08:00:00Z', '2026-12-04T09:00:00Z'),
        run('old', '2026-11-28T08:00:00Z', '2026-11-28T09:00:00Z'),
        run('now', '2026-12-02T11:30:00Z', '2026-12-02T12:30:00Z'),
        run('recent', '2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z'),
      ],
      now,
    );
    expect(upcoming.map((r) => r.id)).toEqual(['now', 'later']);
    expect(past.map((r) => r.id)).toEqual(['recent', 'old']);
  });

  test('a new routine starts with the defaults and a body in the given zone', () => {
    const f = { ...formOf(undefined, DEFAULTS), title: ' Gym ' };
    expect(routineErrors(f)).toEqual({});
    expect(routineBody(f)).toEqual({
      title: 'Gym',
      color: '#669070',
      notes: null,
      durationMinutes: 60,
      perWeek: 3,
      days: 127,
      timeOfDay: 'any',
      windowFrom: null,
      windowTo: null,
      calendarId: 'c1',
      reminderMinutes: null,
      participants: [],
      nudge: true,
      tz: 'Asia/Tehran',
    });
  });

  test('checks: title, sessions a week, days, calendar', () => {
    const f = { ...formOf(undefined, { ...DEFAULTS, calendarId: '' }), perWeek: 15, days: 0 };
    expect(routineErrors(f)).toEqual({
      title: 'titleRequired',
      perWeek: 'perWeekRange',
      days: 'daysRequired',
      calendarId: 'calendarRequired',
    });
    expect(routineErrors({ ...f, title: 'x', perWeek: '', days: 2, calendarId: 'c' })).toEqual({
      perWeek: 'perWeekRange',
    });
  });

  test('a custom window needs its start first and room for a session; it is sent only for custom', () => {
    const base = { ...formOf(routine('r'), DEFAULTS), timeOfDay: 'custom' as const };
    expect(routineErrors({ ...base, windowFrom: 600, windowTo: 600 }).window).toBe('windowOrder');
    expect(routineErrors({ ...base, windowFrom: 600, windowTo: 630 }).window).toBe('windowShort');
    expect(routineErrors({ ...base, windowFrom: 600, windowTo: 1440 }).window).toBeUndefined();
    expect(routineBody({ ...base, windowFrom: 600, windowTo: 1440 })).toMatchObject({
      windowFrom: 600,
      windowTo: 1440,
    });
    // Morning is 06:00–12:00, so a 7-hour session doesn't fit.
    expect(routineErrors({ ...base, timeOfDay: 'morning', durationMinutes: 420 }).window).toBe('windowShort');
  });

  test('times read as HH:MM', () => {
    expect(hhmmOf(0)).toBe('00:00');
    expect(hhmmOf(570)).toBe('09:30');
    expect(hhmmOf(1440)).toBe('24:00');
  });
});
