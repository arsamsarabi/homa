import { ActionIcon, Group, SimpleGrid, Text, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { type Month, monthWeeks } from '@/services/booking';
import { calendarLocale } from '@/services/locale';
import classes from './PublicBooking.module.css';

type Props = {
  month: Month;
  /** Dates with free times, and how many. */
  counts: ReadonlyMap<string, number>;
  selected: string | null;
  canGoBack: boolean;
  loading: boolean;
  onMonth: (step: -1 | 1) => void;
  onPick: (date: string) => void;
};

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);

/** A month of days; days with free times are buttons, the rest are dimmed and not pickable. */
export function MonthPicker({ month, counts, selected, canGoBack, loading, onMonth, onPick }: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const { locale, weekStart } = calendarLocale(i18n.language);
  const fmt = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
  const title = fmt({ month: 'long', year: 'numeric' }).format(
    utc(`${month.year}-${String(month.month).padStart(2, '0')}-01`),
  );
  const weeks = monthWeeks(month, weekStart);
  const weekday = fmt({ weekday: 'narrow' });
  const weekdayLong = fmt({ weekday: 'long' });
  const full = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
  const day = fmt({ day: 'numeric' });
  // 2030-01-06 is a Sunday.
  const heads = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2030, 0, 6 + ((weekStart + i) % 7))));
  const rtl = i18n.dir() === 'rtl';
  return (
    <section aria-labelledby="booking-month" aria-busy={loading}>
      <Group justify="space-between" mb="xs">
        <ActionIcon
          variant="subtle"
          size={44}
          aria-label={t('publicBooking.prevMonth')}
          disabled={!canGoBack}
          onClick={(): void => onMonth(-1)}
        >
          {rtl ? <IconChevronRight size={20} aria-hidden /> : <IconChevronLeft size={20} aria-hidden />}
        </ActionIcon>
        <Text fw={600} id="booking-month" aria-live="polite">
          {title}
        </Text>
        <ActionIcon
          variant="subtle"
          size={44}
          aria-label={t('publicBooking.nextMonth')}
          onClick={(): void => onMonth(1)}
        >
          {rtl ? <IconChevronLeft size={20} aria-hidden /> : <IconChevronRight size={20} aria-hidden />}
        </ActionIcon>
      </Group>
      <SimpleGrid cols={7} spacing={4} verticalSpacing={4}>
        {heads.map((d) => (
          <Text key={d.getTime()} size="xs" c="dimmed" ta="center" aria-hidden>
            {weekday.format(d)}
          </Text>
        ))}
        {weeks.flat().map((date, i) => {
          if (!date) return <span key={`blank-${i}`} />;
          const count = counts.get(date) ?? 0;
          const label = `${full.format(utc(date))}, ${
            count ? t('publicBooking.times', { count }) : t('publicBooking.noTimes')
          }`;
          return (
            <UnstyledButton
              key={date}
              className={classes.day}
              disabled={count === 0}
              aria-pressed={selected === date}
              data-selected={selected === date || undefined}
              aria-label={label}
              title={weekdayLong.format(utc(date))}
              onClick={(): void => onPick(date)}
            >
              {day.format(utc(date))}
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      {!loading && counts.size === 0 && (
        <Text size="sm" c="dimmed" mt="xs">
          {t('publicBooking.noneThisMonth')}
        </Text>
      )}
      <VisuallyHidden>{loading ? t('common.loading') : ''}</VisuallyHidden>
    </section>
  );
}
