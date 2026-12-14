import type { ComboboxItem, ComboboxLikeRenderOptionInput } from '@mantine/core';
import { Group, Select, Stack, Text, Title } from '@mantine/core';
import { type JSX, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings, useUpdateSettings } from '@/hooks/settings';
import {
  FAMILIES,
  type FamilyId,
  isPaletteId,
  PALETTES,
  PALETTES_BY_SCHEME,
  type PaletteId,
  resolvePalette,
  type Scheme,
} from '@/services/palettes';
import classes from './AppearanceSection.module.css';

const SCHEMES: readonly Scheme[] = ['light', 'dark'];

function Swatches({ hexes }: { hexes: readonly string[] }): JSX.Element {
  return (
    <span className={classes.swatches} aria-hidden>
      {hexes.map((hex) => (
        <span key={hex} className={classes.swatch} style={{ backgroundColor: hex }} />
      ))}
    </span>
  );
}

function deviceScheme(): Scheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Settings → General: searchable light and dark palettes. Saves at once, like language. */
export function AppearanceSection(): JSX.Element {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  const shown = resolvePalette(settings.data?.palette, deviceScheme());
  const name = (family: FamilyId): string => t(`settings.appearance.families.${family}`);
  const pick = (palette: PaletteId): void => {
    if (palette === shown.id) return;
    update.mutate({ palette });
  };
  const data = useMemo(
    () =>
      SCHEMES.map((scheme) => ({
        group: t(`settings.appearance.${scheme}`),
        items: PALETTES_BY_SCHEME[scheme].map((p) => ({ value: p.id, label: name(p.family) })),
      })),
    [t],
  );
  const family = FAMILIES.find((f) => f.id === shown.family);

  return (
    <Stack id="appearance" gap="md">
      <div>
        <Title order={2}>{t('settings.appearance.title')}</Title>
        <Text size="sm">{t('settings.appearance.hint')}</Text>
      </div>
      <Select
        aria-label={t('settings.appearance.title')}
        placeholder={t('settings.appearance.search')}
        data={data}
        value={shown.id}
        onChange={(value: string | null): void => {
          if (value && isPaletteId(value)) pick(value);
        }}
        searchable
        allowDeselect={false}
        nothingFoundMessage={t('settings.appearance.none')}
        className={classes.palette}
        leftSection={<Swatches hexes={family?.swatches[shown.scheme] ?? []} />}
        leftSectionWidth={72}
        renderOption={({ option }: ComboboxLikeRenderOptionInput<ComboboxItem>): JSX.Element => {
          const palette = PALETTES.find((p) => p.id === option.value);
          const fam = FAMILIES.find((f) => f.id === palette?.family);
          return (
            <Group gap="sm" wrap="nowrap" className={classes.option}>
              <Swatches hexes={fam?.swatches[palette?.scheme ?? 'light'] ?? []} />
              {option.label}
            </Group>
          );
        }}
      />
    </Stack>
  );
}
