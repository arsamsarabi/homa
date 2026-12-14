// Colour palettes Homa ships. Homa's brand is the default family; Citron, Ember, Catppuccin,
// Frappé and Gruvbox follow Tanoor's families. Each family has a light and a dark palette.
// System follows the device with Homa light or Homa dark. A named palette locks both colour and scheme.

export type Scheme = 'light' | 'dark';

export const FAMILY_IDS = ['homa', 'citron', 'ember', 'catppuccin', 'frappe', 'gruvbox'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];
export type PaletteId = `${FamilyId}-${Scheme}`;
export type PalettePreference = 'system' | PaletteId;

export const PALETTE_PREFERENCES: readonly PalettePreference[] = [
  'system',
  'homa-light',
  'homa-dark',
  'citron-light',
  'citron-dark',
  'ember-light',
  'ember-dark',
  'catppuccin-light',
  'catppuccin-dark',
  'frappe-light',
  'frappe-dark',
  'gruvbox-light',
  'gruvbox-dark',
] as const satisfies readonly PalettePreference[];

export interface PaletteTokens {
  readonly background: string;
  readonly foreground: string;
  readonly card: string;
  readonly muted: string;
  readonly mutedForeground: string;
  readonly primary: string;
  readonly primaryForeground: string;
  readonly primaryHover: string;
  readonly border: string;
  readonly destructive: string;
}

export interface Palette {
  readonly id: PaletteId;
  readonly family: FamilyId;
  readonly scheme: Scheme;
  readonly tokens: PaletteTokens;
}

export interface Family {
  readonly id: FamilyId;
  /** Picker swatches, light palette first: background, foreground, primary, muted. */
  readonly swatches: Readonly<Record<Scheme, readonly string[]>>;
}

const HOMA_LIGHT: PaletteTokens = {
  background: '#f9f5f2',
  foreground: '#22223b',
  card: '#fefcfb',
  muted: '#f4f3f7',
  mutedForeground: '#4a4e69',
  primary: '#4a4e69',
  primaryForeground: '#fefcfb',
  primaryHover: '#3f4259',
  border: '#cac9d9',
  destructive: '#c92a2a',
};

const HOMA_DARK: PaletteTokens = {
  background: '#16162a',
  foreground: '#f2e9e4',
  card: '#22223b',
  muted: '#2c2c48',
  mutedForeground: '#a99ca7',
  primary: '#c9ada7',
  primaryForeground: '#22223b',
  primaryHover: '#dbc4be',
  border: '#4a4e69',
  destructive: '#fa5252',
};

const CITRON_LIGHT: PaletteTokens = {
  background: '#f6f3f3',
  foreground: '#46344e',
  card: '#fffdfd',
  muted: '#ece7e8',
  mutedForeground: '#5a5560',
  primary: '#46344e',
  primaryForeground: '#faed26',
  primaryHover: '#3a2a41',
  border: '#dcd3d4',
  destructive: '#a82c2c',
};

const CITRON_DARK: PaletteTokens = {
  background: '#1c141f',
  foreground: '#f4f0f2',
  card: '#2a1f30',
  muted: '#33273a',
  mutedForeground: '#bfb2bb',
  primary: '#faed26',
  primaryForeground: '#2c2033',
  primaryHover: '#fff45c',
  border: '#43344c',
  destructive: '#f28b8b',
};

const EMBER_LIGHT: PaletteTokens = {
  background: '#f7f1e6',
  foreground: '#2a1d17',
  card: '#fffbf4',
  muted: '#efe5d3',
  mutedForeground: '#6b5547',
  primary: '#a8432a',
  primaryForeground: '#fff8ee',
  primaryHover: '#923822',
  border: '#ddd0bb',
  destructive: '#b3261e',
};

const EMBER_DARK: PaletteTokens = {
  background: '#17110e',
  foreground: '#f3e9da',
  card: '#241a15',
  muted: '#2e221c',
  mutedForeground: '#c4b3a2',
  primary: '#e8875c',
  primaryForeground: '#1a0f0a',
  primaryHover: '#f09a73',
  border: '#3a2c24',
  destructive: '#f28b8b',
};

const CATPPUCCIN_LIGHT: PaletteTokens = {
  background: '#e6e9ef',
  foreground: '#4c4f69',
  card: '#eff1f5',
  muted: '#dce0e8',
  mutedForeground: '#5c5f77',
  primary: '#8839ef',
  primaryForeground: '#eff1f5',
  primaryHover: '#7531ce',
  border: '#bcc0cc',
  destructive: '#ac0c2f',
};

const CATPPUCCIN_DARK: PaletteTokens = {
  background: '#181825',
  foreground: '#cdd6f4',
  card: '#1e1e2e',
  muted: '#313244',
  mutedForeground: '#a6adc8',
  primary: '#cba6f7',
  primaryForeground: '#1e1e2e',
  primaryHover: '#d2b2f8',
  border: '#45475a',
  destructive: '#f38ba8',
};

const FRAPPE_LIGHT: PaletteTokens = {
  background: '#e6e9ef',
  foreground: '#4c4f69',
  card: '#eff1f5',
  muted: '#dce0e8',
  mutedForeground: '#5c5f77',
  primary: '#1e66f5',
  primaryForeground: '#f9fbff',
  primaryHover: '#1a58d3',
  border: '#bcc0cc',
  destructive: '#ac0c2f',
};

const FRAPPE_DARK: PaletteTokens = {
  background: '#292c3c',
  foreground: '#c6d0f5',
  card: '#303446',
  muted: '#414559',
  mutedForeground: '#b5bfe2',
  primary: '#8caaee',
  primaryForeground: '#232634',
  primaryHover: '#9cb6f0',
  border: '#51576d',
  destructive: '#f0b3b4',
};

const GRUVBOX_LIGHT: PaletteTokens = {
  background: '#fbf1c7',
  foreground: '#3c3836',
  card: '#f9f5d7',
  muted: '#ebdbb2',
  mutedForeground: '#504945',
  primary: '#79740e',
  primaryForeground: '#fffbea',
  primaryHover: '#68640c',
  border: '#d5c4a1',
  destructive: '#9d0006',
};

const GRUVBOX_DARK: PaletteTokens = {
  background: '#1d2021',
  foreground: '#ebdbb2',
  card: '#282828',
  muted: '#3c3836',
  mutedForeground: '#bdae93',
  primary: '#b8bb26',
  primaryForeground: '#282828',
  primaryHover: '#c2c544',
  border: '#504945',
  destructive: '#fd8e81',
};

const TOKENS: Readonly<Record<PaletteId, PaletteTokens>> = {
  'homa-light': HOMA_LIGHT,
  'homa-dark': HOMA_DARK,
  'citron-light': CITRON_LIGHT,
  'citron-dark': CITRON_DARK,
  'ember-light': EMBER_LIGHT,
  'ember-dark': EMBER_DARK,
  'catppuccin-light': CATPPUCCIN_LIGHT,
  'catppuccin-dark': CATPPUCCIN_DARK,
  'frappe-light': FRAPPE_LIGHT,
  'frappe-dark': FRAPPE_DARK,
  'gruvbox-light': GRUVBOX_LIGHT,
  'gruvbox-dark': GRUVBOX_DARK,
};

/** The default family first, then Tanoor's five in the same order as Tanoor. */
export const FAMILIES: readonly Family[] = FAMILY_IDS.map((id) => ({
  id,
  swatches: {
    light: [
      TOKENS[`${id}-light`].background,
      TOKENS[`${id}-light`].foreground,
      id === 'citron' ? '#faed26' : TOKENS[`${id}-light`].primary,
      TOKENS[`${id}-light`].muted,
    ],
    dark: [
      TOKENS[`${id}-dark`].background,
      TOKENS[`${id}-dark`].foreground,
      TOKENS[`${id}-dark`].primary,
      TOKENS[`${id}-dark`].muted,
    ],
  },
}));

export const DEFAULT_FAMILY: FamilyId = 'homa';

export const PALETTES: readonly Palette[] = FAMILIES.flatMap((f) =>
  (['light', 'dark'] as const).map((scheme) => ({
    id: `${f.id}-${scheme}` as PaletteId,
    family: f.id,
    scheme,
    tokens: TOKENS[`${f.id}-${scheme}`],
  })),
);

export function isFamilyId(value: unknown): value is FamilyId {
  return FAMILY_IDS.some((id) => id === value);
}

export function isPaletteId(value: unknown): value is PaletteId {
  return PALETTES.some((p) => p.id === value);
}

export function isPalettePreference(value: unknown): value is PalettePreference {
  return value === 'system' || isPaletteId(value);
}

export const PALETTES_BY_SCHEME: Readonly<Record<Scheme, readonly Palette[]>> = {
  light: PALETTES.filter((p) => p.scheme === 'light'),
  dark: PALETTES.filter((p) => p.scheme === 'dark'),
};

/**
 * The palette to show. System (and a missing choice) uses Homa in the device scheme.
 * A named palette ignores the device.
 * @example resolvePalette('system', 'dark').id // → 'homa-dark'
 */
export function resolvePalette(preference: PalettePreference | null | undefined, systemScheme: Scheme): Palette {
  if (preference && preference !== 'system' && isPaletteId(preference)) {
    const chosen = PALETTES.find((p) => p.id === preference);
    if (chosen) return chosen;
  }
  const fallback = PALETTES.find((p) => p.id === `homa-${systemScheme}`);
  if (!fallback) throw new Error(`No Homa ${systemScheme} palette`);
  return fallback;
}

/** Pages that never take the account palette: they follow the device with Homa. */
export function isSignedOutPalettePath(path: string): boolean {
  return (
    path === '/sign-in' ||
    path === '/sign-up' ||
    path === '/setup' ||
    path === '/forgot-password' ||
    path === '/reset-password' ||
    path === '/verify-email' ||
    path.startsWith('/p/') ||
    path.startsWith('/b/')
  );
}
