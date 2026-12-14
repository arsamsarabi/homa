import { Checkbox, Group } from '@mantine/core';
import { type JSX, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_WORK_WEEK_DAYS, type Settings } from '@/schemas';
import { calendarLocale } from '@/services/locale';
import classes from './WorkWeekDays.module.css';

const weekdayOf = (d: number, locale: string, weekday: 'narrow' | 'long'): string =>
  new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(Date.UTC(2026, 10, 15 + d));

/** Settings → General: one row of work-week day boxes, in the account week order. */
export function WorkWeekDays({
  value,
  weekStart,
  onChange,
}: {
  value: Settings['workWeekDays'];
  weekStart: number | null | undefined;
  onChange: (days: number[]) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const start = weekStart ?? calendarLocale(i18n.language).weekStart;
  const days = value ?? [...DEFAULT_WORK_WEEK_DAYS];
  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = (start + i) % 7;
        return {
          value: String(d),
          short: weekdayOf(d, i18n.language, 'narrow'),
          long: weekdayOf(d, i18n.language, 'long'),
        };
      }),
    [start, i18n.language],
  );
  return (
    <Checkbox.Group
      label={t('settings.workWeekDays')}
      description={t('settings.workWeekDaysHint')}
      value={days.map(String)}
      onChange={(picked: string[]): void => {
        if (picked.length < 1 || picked.length > 7) return;
        const next = picked.map(Number).filter((d) => d >= 0 && d <= 6);
        if (next.length < 1) return;
        onChange(next);
      }}
    >
      <Group mt="xs" gap="xs">
        {week.map((d) => (
          <Checkbox
            key={d.value}
            value={d.value}
            label={d.short}
            aria-label={d.long}
            className={classes.day}
            disabled={days.length === 1 && days[0] === Number(d.value)}
          />
        ))}
      </Group>
    </Checkbox.Group>
  );
}
