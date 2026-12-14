import { describe, expect, test } from 'bun:test';
import { Button, Chip, MantineProvider } from '@mantine/core';
import { render } from '@testing-library/react';
import { contrastRatio } from '@/services/palettes/contrast';
import { PALETTES } from '@/services/palettes/palettes';
import { resolverFor, themeFor } from './palette-theme';

function css(el: Element, name: string): string {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

function resolveVar(el: Element, value: string): string {
  const v = value.trim();
  if (!v.startsWith('var(')) return v;
  const inner = v.slice(4, v.lastIndexOf(')')).split(',')[0]?.trim() ?? '';
  const next = css(el, inner) || css(document.documentElement, inner);
  return next ? resolveVar(el, next) : v;
}

function toHex(color: string): string {
  const raw = color.trim();
  if (raw.startsWith('#')) {
    return raw.length === 4 ? `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}` : raw.toLowerCase();
  }
  const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error(`Unparsed colour ${color}`);
  const h = (n: string): string => Number(n).toString(16).padStart(2, '0');
  return `#${h(m[1] ?? '0')}${h(m[2] ?? '0')}${h(m[3] ?? '0')}`;
}

describe('filled button contrast', () => {
  test.each(PALETTES.map((p) => [p.id, p]))('%s filled-button text is at least 4.5:1 on the fill', (_id, palette) => {
    const { container } = render(
      <MantineProvider
        theme={themeFor(palette)}
        cssVariablesResolver={resolverFor(palette)}
        forceColorScheme={palette.scheme}
        env="test"
      >
        <Button>Save</Button>
      </MantineProvider>,
    );
    const button = container.querySelector('button');
    if (!button) throw new Error('Filled button did not render');
    const text = toHex(resolveVar(button, css(button, '--button-color')));
    const fill = toHex(
      resolveVar(button, css(button, '--button-bg') || css(document.documentElement, '--mantine-primary-color-filled')),
    );
    expect(contrastRatio(text, fill)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(PALETTES.map((p) => [p.id, p]))('%s checked chip text is at least 4.5:1 on the fill', (_id, palette) => {
    const { container } = render(
      <MantineProvider
        theme={themeFor(palette)}
        cssVariablesResolver={resolverFor(palette)}
        forceColorScheme={palette.scheme}
        env="test"
      >
        <Chip defaultChecked>Mon</Chip>
      </MantineProvider>,
    );
    const chip = container.querySelector('.mantine-Chip-root');
    if (!chip) throw new Error('Chip did not render');
    const text = toHex(resolveVar(chip, css(chip, '--chip-color')));
    const fill = toHex(
      resolveVar(chip, css(chip, '--chip-bg') || css(document.documentElement, '--mantine-primary-color-filled')),
    );
    expect(contrastRatio(text, fill)).toBeGreaterThanOrEqual(4.5);
  });
});
