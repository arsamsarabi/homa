// Mantine theme for a resolved palette. Homa keeps the brand theme; other families swap tokens only.
import {
  type CSSVariablesResolver,
  createTheme,
  type MantineColorsTuple,
  type MantineThemeOverride,
  virtualColor,
} from '@mantine/core';
import { PALETTES, type Palette, type PaletteTokens } from '@/services/palettes';
import { cssVariablesResolver, theme } from './theme';

function parse(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  return [
    Number.parseInt(raw.slice(0, 2), 16),
    Number.parseInt(raw.slice(2, 4), 16),
    Number.parseInt(raw.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const h = (n: number): string => Math.round(n).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function lightScale(t: PaletteTokens): MantineColorsTuple {
  return [
    t.card,
    mix(t.card, t.primary, 0.12),
    mix(t.card, t.primary, 0.24),
    mix(t.card, t.primary, 0.4),
    mix(t.card, t.primary, 0.55),
    mix(t.card, t.primary, 0.75),
    t.primary,
    t.primaryHover,
    mix(t.primary, t.foreground, 0.35),
    t.foreground,
  ];
}

function darkAccent(t: PaletteTokens): MantineColorsTuple {
  return [
    mix(t.card, t.primary, 0.2),
    mix(t.card, t.primary, 0.35),
    mix(t.card, t.primary, 0.5),
    mix(t.primary, t.foreground, 0.15),
    t.primary,
    t.primaryHover,
    mix(t.primary, t.foreground, 0.35),
    mix(t.primary, t.foreground, 0.5),
    mix(t.primary, t.foreground, 0.7),
    t.foreground,
  ];
}

function darkScale(t: PaletteTokens): MantineColorsTuple {
  return [
    t.foreground,
    mix(t.foreground, t.card, 0.25),
    t.mutedForeground,
    mix(t.mutedForeground, t.card, 0.4),
    t.border,
    t.muted,
    t.card,
    t.background,
    mix(t.background, '#000000', 0.25),
    mix(t.background, '#000000', 0.45),
  ];
}

function tokensFor(family: Palette['family'], scheme: Palette['scheme']): PaletteTokens {
  const found = PALETTES.find((p) => p.family === family && p.scheme === scheme);
  if (!found) throw new Error(`No ${family} ${scheme} palette`);
  return found.tokens;
}

export function themeFor(palette: Palette): MantineThemeOverride {
  if (palette.family === 'homa') return theme;
  const light = tokensFor(palette.family, 'light');
  const dark = tokensFor(palette.family, 'dark');
  return createTheme({
    colors: {
      grape: lightScale(light),
      almond: darkAccent(dark),
      dark: darkScale(dark),
      primary: virtualColor({ name: 'primary', light: 'grape', dark: 'almond' }),
    },
    primaryColor: 'primary',
    primaryShade: { light: 6, dark: 4 },
    autoContrast: true,
    white: light.card,
    black: light.foreground,
    fontFamily: theme.fontFamily,
    headings: theme.headings,
    defaultRadius: theme.defaultRadius,
    components: theme.components,
  });
}

export function resolverFor(palette: Palette): CSSVariablesResolver {
  if (palette.family === 'homa') return cssVariablesResolver;
  const light = tokensFor(palette.family, 'light');
  const dark = tokensFor(palette.family, 'dark');
  return () => ({
    variables: {},
    light: {
      '--mantine-color-body': light.background,
      '--mantine-color-text': light.foreground,
      '--mantine-color-dimmed': light.mutedForeground,
      '--mantine-color-placeholder': light.mutedForeground,
      '--mantine-color-primary-contrast': light.primaryForeground,
      '--mantine-primary-color-contrast': light.primaryForeground,
    },
    dark: {
      '--mantine-color-body': dark.background,
      '--mantine-color-text': dark.foreground,
      '--mantine-color-dimmed': dark.mutedForeground,
      '--mantine-color-placeholder': dark.mutedForeground,
      '--mantine-color-primary-contrast': dark.primaryForeground,
      '--mantine-primary-color-contrast': dark.primaryForeground,
      // Mantine's dark light-variant darkens the lightest shade. Here that shade is the
      // page text, so the wash lands mid-grey and the label stays dark.
      '--mantine-color-almond-light': dark.muted,
      '--mantine-color-almond-light-hover': mix(dark.muted, dark.foreground, 0.12),
      '--mantine-color-almond-light-color': dark.foreground,
      '--mantine-color-primary-light': dark.muted,
      '--mantine-color-primary-light-hover': mix(dark.muted, dark.foreground, 0.12),
      '--mantine-color-primary-light-color': dark.foreground,
      '--mantine-primary-color-light': dark.muted,
      '--mantine-primary-color-light-hover': mix(dark.muted, dark.foreground, 0.12),
      '--mantine-primary-color-light-color': dark.foreground,
    },
  });
}
