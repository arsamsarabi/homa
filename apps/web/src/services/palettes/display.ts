import { ensureContrast } from './contrast';
import { type Palette, resolvePalette } from './palettes';

let current: Palette = resolvePalette('system', 'light');

/** ThemedApp records the palette that is showing, so data colours can lift only when they fail 3:1. */
export function setCurrentPalette(palette: Palette): void {
  current = palette;
}

export function currentPalette(): Palette {
  return current;
}

/** Keep the stored colour; lift it for display only when it fails 3:1 on this palette's page or card. */
export function displayDataColor(hex: string): string {
  if (!hex.startsWith('#')) return hex;
  return ensureContrast(ensureContrast(hex, current.tokens.background, 3), current.tokens.card, 3);
}
