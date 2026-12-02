import { Card, SimpleGrid, Stack, Text, Title, VisuallyHidden } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import type { Routine } from '@/schemas';
import classes from './Routines.module.css';

/** This week, the current and best streaks, and the last 12 weeks as bars with their numbers (and a table). */
export function RoutineStats({ routine: r }: { routine: Routine }): JSX.Element {
  const { t } = useTranslation();
  const formats = useDateFormats(useCalendarLocale());
  const { thisWeek, currentStreak, bestStreak, weeks } = r.stats;
  const top = Math.max(thisWeek.target, ...weeks.map((w) => w.done), 1);
  const weekLabel = (start: string): string => formats.shortDayMonth.format(new Date(`${start}T00:00:00Z`));
  const stat = (label: string, value: string): JSX.Element => (
    <Card withBorder padding="sm">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fw={700} size="lg">
        {value}
      </Text>
    </Card>
  );
  return (
    <Stack component="section" aria-label={t('routines.stats.label')}>
      <SimpleGrid cols={{ base: 1, xs: 3 }}>
        {stat(t('routines.stats.thisWeek'), t('routines.stats.thisWeekValue', thisWeek))}
        {stat(t('routines.stats.currentStreak'), t('routines.stats.weeks', { count: currentStreak }))}
        {stat(t('routines.stats.bestStreak'), t('routines.stats.weeks', { count: bestStreak }))}
      </SimpleGrid>
      <Title order={2} size="h4">
        {t('routines.chart.title')}
      </Title>
      {/* The bars are for the eye; the table below says the same for screen readers. */}
      <div className={classes.chart} aria-hidden>
        {weeks.map((w) => (
          <div key={w.start} className={classes.bar} title={weekLabel(w.start)}>
            <span>{w.done}</span>
            <div
              className={`${classes.fill} ${w.done >= thisWeek.target ? classes.met : ''}`}
              style={{ blockSize: `${(w.done / top) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <VisuallyHidden>
        <table>
          <caption>{t('routines.chart.caption', { count: thisWeek.target })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('routines.chart.week')}</th>
              <th scope="col">{t('routines.chart.done')}</th>
              <th scope="col">{t('routines.chart.skipped')}</th>
              <th scope="col">{t('routines.chart.missed')}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}>
                <th scope="row">{weekLabel(w.start)}</th>
                <td>{w.done}</td>
                <td>{w.skipped}</td>
                <td>{w.missed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>
    </Stack>
  );
}
