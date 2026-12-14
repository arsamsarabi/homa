import { describe, expect, test } from 'bun:test';
import { SWATCHES } from '@/pages/settings/calendars/swatches';
import { contrastRatio, ensureContrast } from './contrast';
import { PALETTES } from './palettes';

const PERSON_LIGHT = [
  '#1971c2',
  '#e8590c',
  '#099268',
  '#7048e8',
  '#5c940d',
  '#e03131',
  '#0c8599',
  '#d6336c',
  '#c47200',
  '#3b5bdb',
] as const;
const PERSON_DARK = [
  '#4dabf7',
  '#ffa94d',
  '#38d9a9',
  '#9775fa',
  '#a9e34b',
  '#ff8787',
  '#3bc9db',
  '#f783ac',
  '#ffd43b',
  '#748ffc',
] as const;

describe('data-view colours on every palette', () => {
  test.each(PALETTES.map((p) => [p.id, p]))(
    '%s calendar swatches stay 3:1 after a contrast lift if needed',
    (_id, palette) => {
      for (const hex of SWATCHES) {
        const shown = ensureContrast(hex, palette.tokens.background, 3);
        expect(contrastRatio(shown, palette.tokens.background)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(ensureContrast(hex, palette.tokens.card, 3), palette.tokens.card)).toBeGreaterThanOrEqual(
          3,
        );
      }
    },
  );

  test.each(PALETTES.map((p) => [p.id, p]))('%s person colours stay 3:1 on the page', (_id, palette) => {
    const colours = palette.scheme === 'light' ? PERSON_LIGHT : PERSON_DARK;
    for (const hex of colours) {
      const shown = ensureContrast(hex, palette.tokens.background, 3);
      expect(contrastRatio(shown, palette.tokens.background)).toBeGreaterThanOrEqual(3);
    }
  });
});
