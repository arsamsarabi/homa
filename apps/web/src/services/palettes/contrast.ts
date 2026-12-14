// WCAG 2.2 contrast. Text needs 4.5:1; UI colours (calendar swatches, person dots) need 3:1.

function channel(hex: string, start: number): number {
  const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const raw = hex.replace('#', '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  return 0.2126 * channel(full, 0) + 0.7152 * channel(full, 2) + 0.0722 * channel(full, 4);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  return [
    Number.parseInt(raw.slice(0, 2), 16),
    Number.parseInt(raw.slice(2, 4), 16),
    Number.parseInt(raw.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number): string =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Mix `hex` toward black or white until it meets `min` against `against`. Leaves a passing colour alone. */
export function ensureContrast(hex: string, against: string, min: number): string {
  if (contrastRatio(hex, against) >= min) return hex;
  const [r, g, b] = hexToRgb(hex);
  const towardBlack = contrastRatio('#000000', against) > contrastRatio('#ffffff', against);
  for (let step = 1; step <= 20; step++) {
    const t = step / 20;
    const next = towardBlack
      ? rgbToHex(r * (1 - t), g * (1 - t), b * (1 - t))
      : rgbToHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
    if (contrastRatio(next, against) >= min) return next;
  }
  return towardBlack ? '#000000' : '#ffffff';
}
