import { Radio, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { type ChangeEvent, type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings, useUpdateSettings } from '@/hooks/settings';
import {
  FAMILIES,
  type FamilyId,
  PALETTES_BY_SCHEME,
  type PaletteId,
  type PalettePreference,
  type Scheme,
} from '@/services/palettes';
import classes from './AppearanceSection.module.css';

const SCHEMES: readonly Scheme[] = ['light', 'dark'];

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function Swatches({ hexes }: { hexes: readonly string[] }): JSX.Element {
  return (
    <span className={classes.swatches} aria-hidden>
      {hexes.map((hex) => (
        <span key={hex} className={classes.swatch} style={{ backgroundColor: hex }} />
      ))}
    </span>
  );
}

/** Settings → General: System, then light and dark palettes. Saves at once, like language. */
export function AppearanceSection(): JSX.Element {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  const [query, setQuery] = useState('');
  const selected: PalettePreference = settings.data?.palette ?? 'system';
  const name = (family: FamilyId): string => t(`settings.appearance.families.${family}`);
  const pick = (palette: PalettePreference): void => {
    if (palette === selected) return;
    update.mutate({ palette });
  };
  const sections = useMemo(
    () =>
      SCHEMES.map((scheme) => ({
        scheme,
        palettes: PALETTES_BY_SCHEME[scheme].filter((p) => plain(name(p.family)).includes(plain(query))),
      })).filter((section) => section.palettes.length > 0),
    [query, t],
  );
  const showSystem = plain(t('settings.appearance.system')).includes(plain(query)) || query.trim() === '';

  return (
    <Stack id="appearance" gap="md">
      <div>
        <Title order={2}>{t('settings.appearance.title')}</Title>
        <Text size="sm">{t('settings.appearance.hint')}</Text>
      </div>
      <TextInput
        type="search"
        label={t('settings.appearance.search')}
        value={query}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => setQuery(e.currentTarget.value)}
      />
      <Radio.Group
        aria-label={t('settings.appearance.title')}
        value={selected}
        onChange={(value: string): void => pick(value as PalettePreference)}
      >
        <Stack gap="md">
          {showSystem && (
            <Radio
              value="system"
              label={t('settings.appearance.system')}
              description={t('settings.appearance.systemHint')}
            />
          )}
          {sections.map(({ scheme, palettes }) => (
            <Stack key={scheme} gap="xs" role="region" aria-label={t(`settings.appearance.${scheme}`)}>
              <Text fw={600} size="sm">
                {t(`settings.appearance.${scheme}`)}
              </Text>
              <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} spacing="xs">
                {palettes.map((p) => {
                  const family = FAMILIES.find((f) => f.id === p.family);
                  const id = p.id as PaletteId;
                  return (
                    <div key={id} className={classes.card} data-selected={selected === id || undefined}>
                      <Swatches hexes={family?.swatches[scheme] ?? []} />
                      <Radio value={id} label={name(p.family)} />
                    </div>
                  );
                })}
              </SimpleGrid>
            </Stack>
          ))}
        </Stack>
      </Radio.Group>
      {showSystem || sections.length > 0 ? null : (
        <Text role="status" size="sm">
          {t('settings.appearance.none')}
        </Text>
      )}
    </Stack>
  );
}
