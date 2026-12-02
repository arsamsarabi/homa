import { Chip, Group, Text } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale } from '@/hooks/locale';
import classes from './Routines.module.css';

/** The allowed weekdays as chips from your week start, like the 7c start days; `value` is a Sunday-first bitmask. */
export function DayChips({
  value,
  onChange,
  error,
}: {
  value: number;
  onChange: (days: number) => void;
  error?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { locale, weekStart } = useCalendarLocale();
  // 2030-01-06 is a Sunday, so day i of the week starting at `weekStart` is bit (weekStart + i) % 7.
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const bit = (weekStart + i) % 7;
    const at = new Date(Date.UTC(2030, 0, 6 + bit));
    const name = (weekday: 'narrow' | 'long'): string =>
      new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(at);
    return { bit, short: name('narrow'), long: name('long') };
  });
  const chosen = weekdays.filter((d) => value & (1 << d.bit)).map((d) => String(d.bit));
  return (
    <fieldset className={classes.fieldset} aria-label={t('routines.fields.days')}>
      <Text component="legend" size="sm" fw={500} mb={4}>
        {t('routines.fields.days')}
      </Text>
      <Chip.Group
        multiple
        value={chosen}
        onChange={(v: string[]): void => onChange(v.reduce((m, b) => m | (1 << Number(b)), 0))}
      >
        <Group gap="xs">
          {weekdays.map((d) => (
            <Chip key={d.bit} value={String(d.bit)} size="xs" aria-label={d.long} className={classes.target}>
              {d.short}
            </Chip>
          ))}
        </Group>
      </Chip.Group>
      {error && (
        <Text size="xs" c="red" mt={4} role="alert">
          {error}
        </Text>
      )}
    </fieldset>
  );
}
