import { describe, expect, test } from 'bun:test';
import { guestLinks } from './guest-links';

const links = guestLinks('s'.repeat(32));
const id = '7f9c0a62-3c1e-4d7b-9a43-2f1e0d5c6b7a';

describe('guest links', () => {
  test('round trip', () => {
    expect(links.read('guest', links.make('guest', id, 1))).toEqual({ id, version: 1 });
  });
  test('wrong version, kind, tamper or junk are null', () => {
    const t = links.make('guest', id, 1);
    expect(links.check('guest', t, 2)).toBe(false);
    expect(links.check('guest', t, 1)).toBe(true);
    expect(links.read('join', t)).toBeNull();
    expect(links.read('guest', `${t}x`)).toBeNull();
    expect(links.read('guest', 'nope')).toBeNull();
  });
  test('shape check', () => {
    expect(links.looksLike(links.make('join', id, 3))).toBe(true);
    expect(links.looksLike('abc')).toBe(false);
  });
});
