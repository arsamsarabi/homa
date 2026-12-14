import { describe, expect, test } from 'bun:test';
import { contrastRatio, ensureContrast } from './contrast';
import { FAMILIES, isSignedOutPalettePath, PALETTES, PALETTES_BY_SCHEME, resolvePalette } from './palettes';

describe('palette resolution', () => {
  test('System uses Homa light on a light device and Homa dark on a dark device', () => {
    expect(resolvePalette('system', 'light').id).toBe('homa-light');
    expect(resolvePalette('system', 'dark').id).toBe('homa-dark');
    expect(resolvePalette(null, 'dark').id).toBe('homa-dark');
  });

  test('picking Gruvbox dark locks dark Gruvbox even when the device is light', () => {
    const palette = resolvePalette('gruvbox-dark', 'light');
    expect(palette.id).toBe('gruvbox-dark');
    expect(palette.scheme).toBe('dark');
    expect(palette.family).toBe('gruvbox');
  });

  test('the palettes are split by scheme, each led by Homa', () => {
    expect(PALETTES_BY_SCHEME.light[0]?.id).toBe('homa-light');
    expect(PALETTES_BY_SCHEME.dark[0]?.id).toBe('homa-dark');
    expect(PALETTES).toHaveLength(FAMILIES.length * 2);
  });

  test('signed-out paths ignore the account palette', () => {
    expect(isSignedOutPalettePath('/sign-in')).toBe(true);
    expect(isSignedOutPalettePath('/p/guest-token')).toBe(true);
    expect(isSignedOutPalettePath('/b/ada/office')).toBe(true);
    expect(isSignedOutPalettePath('/settings')).toBe(false);
  });
});

describe('palette contrast', () => {
  test.each(PALETTES.map((p) => [p.id, p]))(
    '%s body and card text meet 4.5:1, primary text meets 4.5:1',
    (_id, palette) => {
      const t = palette.tokens;
      expect(contrastRatio(t.foreground, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.foreground, t.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.mutedForeground, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.mutedForeground, t.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.primaryForeground, t.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.primary, t.background)).toBeGreaterThanOrEqual(3);
    },
  );

  test('ensureContrast leaves a passing colour and lifts a failing one', () => {
    expect(ensureContrast('#22223b', '#f9f5f2', 4.5)).toBe('#22223b');
    const lifted = ensureContrast('#fbf1c7', '#f9f5d7', 3);
    expect(contrastRatio(lifted, '#f9f5d7')).toBeGreaterThanOrEqual(3);
  });
});
