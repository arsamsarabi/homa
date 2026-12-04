import { expect, test } from 'bun:test';
import { fixedWindow } from './rate-limit';

test('a fixed window allows `limit` hits per key, then resets', () => {
  const allow = fixedWindow(2, 1000);
  expect([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2)]).toEqual([true, true, false, true]);
  expect(allow('a', 1000)).toBe(true);
});

test('past 10,000 keys it drops expired windows first, then the oldest, never a live busy one', () => {
  const allow = fixedWindow(1, 1000);
  allow('busy', 5000);
  for (let i = 0; i < 9_999; i++) allow(`old${i}`, 0);
  // Full: the old windows expired by now, so they go and "busy" keeps its count.
  allow('new', 5001);
  expect(allow('busy', 5002)).toBe(false);
  for (let i = 0; i < 10_000; i++) allow(`live${i}`, 5003);
  // All live: the oldest ("busy") went to make room, so it starts again.
  expect(allow('busy', 5004)).toBe(true);
});
