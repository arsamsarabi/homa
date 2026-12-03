import { describe, expect, test } from 'bun:test';
import {
  blockAt,
  clashingIds,
  isLate,
  newKey,
  placeOn,
  rangeDays,
  rangeError,
  rangeOf,
  replan,
  shift,
  wallMinutes,
  wallParts,
} from './plan';

const TZ = 'Europe/London';
const custom = { from: '2026-12-10', to: '2026-12-12' };

describe('plan ranges', () => {
  test('presets run from today to the end of the day, week or month', () => {
    // 2026-12-02 is a Wednesday.
    expect(rangeOf('today', '2026-12-02', 1, custom)).toEqual({ from: '2026-12-02', to: '2026-12-02' });
    expect(rangeOf('week', '2026-12-02', 1, custom)).toEqual({ from: '2026-12-02', to: '2026-12-06' });
    expect(rangeOf('week', '2026-12-02', 6, custom)).toEqual({ from: '2026-12-02', to: '2026-12-04' });
    expect(rangeOf('month', '2026-12-02', 1, custom)).toEqual({ from: '2026-12-02', to: '2026-12-31' });
    expect(rangeOf('custom', '2026-12-02', 1, custom)).toBe(custom);
  });

  test('a range must start today or later, be in order and be at most 31 days', () => {
    expect(rangeError({ from: '2026-12-02', to: '2027-01-01' }, '2026-12-02')).toBeUndefined();
    expect(rangeError({ from: '2026-12-02', to: '2027-01-02' }, '2026-12-02')).toBe('long');
    expect(rangeError({ from: '2026-12-01', to: '2026-12-03' }, '2026-12-02')).toBe('past');
    expect(rangeError({ from: '2026-12-05', to: '2026-12-03' }, '2026-12-02')).toBe('order');
    expect(rangeError({ from: '', to: '' }, '2026-12-02')).toBe('past');
    expect(rangeDays({ from: '2026-12-30', to: '2027-01-01' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('editing the proposal', () => {
  const b = { taskId: 'a', start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T09:30:00.000Z' };

  test('shift keeps the length; blockAt reads the wall time in the zone', () => {
    expect(shift(b, -15)).toEqual({ taskId: 'a', start: '2026-12-03T08:45:00.000Z', end: '2026-12-03T09:15:00.000Z' });
    // Tehran is UTC+3:30.
    expect(blockAt('a', '2026-12-03', '10:00', 45, 'Asia/Tehran')).toEqual({
      taskId: 'a',
      start: '2026-12-03T06:30:00.000Z',
      end: '2026-12-03T07:15:00.000Z',
    });
    expect(wallParts('2026-12-03T06:30:00.000Z', 'Asia/Tehran')).toEqual({ day: '2026-12-03', time: '10:00' });
    expect(wallMinutes('2026-12-03T06:30:00.000Z', '2026-12-03', 'Asia/Tehran')).toBe(600);
  });

  test('late means ending after the due; clashes are overlaps with busy time or another block', () => {
    expect(isLate(b, null)).toBe(false);
    expect(isLate(b, '2026-12-03T09:30:00.000Z')).toBe(false);
    expect(isLate(b, '2026-12-03T09:15:00.000Z')).toBe(true);
    const c = { taskId: 'c', start: '2026-12-03T09:20:00.000Z', end: '2026-12-03T10:00:00.000Z' };
    const d = { taskId: 'd', start: '2026-12-03T11:00:00.000Z', end: '2026-12-03T12:00:00.000Z' };
    const busy = [{ start: '2026-12-03T11:30:00.000Z', end: '2026-12-03T13:00:00.000Z' }];
    expect([...clashingIds([b, c, d], busy)].sort()).toEqual(['a', 'c', 'd']);
    expect(clashingIds([b, d], []).size).toBe(0);
  });
});

describe('placing with core', () => {
  const hours = { from: 540, to: 1080, days: 127 };
  const now = new Date('2026-12-01T00:00:00Z');
  const task = { id: 't', estimateMinutes: 60, due: null, priority: 0, order: 0 };

  test('placeOn takes the earliest free stretch that day, around busy time and proposed blocks', () => {
    const busy = [{ start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T10:00:00.000Z' }];
    const blocks = [{ taskId: 'x', start: '2026-12-03T10:00:00.000Z', end: '2026-12-03T11:00:00.000Z' }];
    expect(placeOn(task, '2026-12-03', { busy, blocks, hours, tz: TZ, now })).toEqual({
      taskId: 't',
      start: '2026-12-03T11:00:00.000Z',
      end: '2026-12-03T12:00:00.000Z',
    });
    const full = [{ start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T18:00:00.000Z' }];
    expect(placeOn(task, '2026-12-03', { busy: full, blocks: [], hours, tz: TZ, now })).toBeNull();
  });

  test('replan uses the given estimates', () => {
    const r = replan({
      tasks: [{ ...task, estimateMinutes: 120 }],
      busy: [],
      hours,
      range: { from: '2026-12-03', to: '2026-12-03' },
      tz: TZ,
      now,
    });
    expect(r.blocks).toEqual([{ taskId: 't', start: '2026-12-03T09:00:00.000Z', end: '2026-12-03T11:00:00.000Z' }]);
  });
});

test('newKey is a v4 UUID, also without crypto.randomUUID', () => {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  expect(newKey()).toMatch(uuid);
  const was = crypto.randomUUID;
  // @ts-expect-error a non-secure context has no randomUUID
  crypto.randomUUID = undefined;
  try {
    expect(newKey()).toMatch(uuid);
  } finally {
    crypto.randomUUID = was;
  }
});
