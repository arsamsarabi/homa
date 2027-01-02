import { describe, expect, test } from 'bun:test';
import { FREE_LIMITS, limitsOf, PAID_LIMITS } from './plans';

describe('plan limits', () => {
  test('free keeps two connections and no API keys', () => {
    expect(FREE_LIMITS.connections).toBe(2);
    expect(FREE_LIMITS.apiKeys).toBe(false);
  });
  test('pro and family are the same set', () => {
    expect(limitsOf('pro')).toEqual(PAID_LIMITS);
    expect(limitsOf('family')).toEqual(PAID_LIMITS);
    expect(PAID_LIMITS.connections).toBeNull();
  });
});
