import { ActionIcon, Group, Text, VisuallyHidden } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type CSSProperties, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { layoutColumns, type Placed } from '@/services/calendar-layout';
import type { Span } from '@/services/dates';
import { isLate, type PlanBlock, type PlanInterval, rangeDays, wallMinutes } from '@/services/plan';
import { wallOf } from '@/services/zones';
import { usePlan } from './model';
import classes from './Plan.module.css';

const HOUR_PX = 48;
const DAY_MINUTES = 1440;
const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);
/** Busy time or a proposed block on one day, in minutes from its midnight. */
type Lane = Span & { from: number; to: number } & ({ busy: PlanInterval; block?: never } | { block: PlanBlock });

/**
 * The preview: your busy time (grey, "Busy") and the proposed blocks (dashed, with the task) in shared lanes,
 * a day for Today, else a week at a time. Read-only: moving is in the list beside it, so the
 * calendar's drag grid (tied to the calendar page) isn't reused here.
 */
export function PreviewGrid(): JSX.Element {
  const { t } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const [page, setPage] = useState(0);
  const all = rangeDays(m.range);
  const pages = Math.max(1, Math.ceil(all.length / 7));
  const days = all.slice(page * 7, page * 7 + 7);
  const { busy, blocks, clashes } = m.proposal;

  // Clip an interval to a day, in minutes from its midnight; null when it misses the day.
  const onDay = (i: PlanInterval, day: string): { from: number; to: number } | null => {
    const from = Math.max(0, wallMinutes(i.start, day, m.tz));
    const to = Math.min(DAY_MINUTES, wallMinutes(i.end, day, m.tz));
    return to > from ? { from, to } : null;
  };
  // The planning hours, widened to whole hours and to any block placed outside them.
  const spans = days.flatMap((d) => blocks.flatMap((b) => onDay(b, d) ?? []));
  const top = Math.floor(Math.min(m.hours.from, ...spans.map((s) => s.from)) / 60) * 60;
  const bottom = Math.ceil(Math.max(m.hours.to, ...spans.map((s) => s.to)) / 60) * 60;
  const px = (minutes: number): number => ((minutes - top) / 60) * HOUR_PX;
  // Busy time and proposed blocks share one overlap layout, so a clash sits beside what it clashes with.
  const place = (s: { from: number; to: number; col: number; cols: number }): CSSProperties => ({
    insetBlockStart: Math.max(0, px(s.from)),
    height: Math.max(14, px(Math.min(s.to, bottom)) - Math.max(0, px(s.from))),
    insetInlineStart: `calc(${(s.col / s.cols) * 100}% + 2px)`,
    width: `calc(${100 / s.cols}% - 4px)`,
  });
  const lanes = (d: string): Placed<Lane>[] => {
    const at = (m: number): Date => new Date(m * 60_000);
    const shown = (s: { from: number; to: number } | null): s is { from: number; to: number } =>
      s !== null && s.to > top && s.from < bottom;
    return layoutColumns<Lane>([
      ...busy.flatMap((b) => {
        const s = onDay(b, d);
        return shown(s) ? [{ busy: b, ...s, start: at(s.from), end: at(s.to) }] : [];
      }),
      ...blocks.flatMap((b) => {
        const s = onDay(b, d);
        return s ? [{ block: b, ...s, start: at(s.from), end: at(s.to) }] : [];
      }),
    ]);
  };
  const range = (i: PlanInterval): string =>
    formats.time.formatRange(wallOf(new Date(i.start), m.tz), wallOf(new Date(i.end), m.tz));
  const hourLabels = Array.from({ length: (bottom - top) / 60 }, (_, i) => top + i * 60);

  return (
    <section aria-label={t('plan.gridLabel')}>
      {pages > 1 && (
        <Group justify="space-between" mb="xs">
          <ActionIcon
            variant="default"
            size="lg"
            className={classes.target}
            aria-label={t('plan.prevWeek')}
            disabled={page === 0}
            onClick={(): void => setPage(page - 1)}
          >
            <IconChevronLeft size={16} aria-hidden className={classes.chevron} />
          </ActionIcon>
          <Text size="sm" fw={500} aria-live="polite">
            {t('plan.weekOf', {
              from: formats.shortDayMonth.format(dayDate(days[0] ?? m.range.from)),
              to: formats.shortDayMonth.format(dayDate(days.at(-1) ?? m.range.to)),
            })}
          </Text>
          <ActionIcon
            variant="default"
            size="lg"
            className={classes.target}
            aria-label={t('plan.nextWeek')}
            disabled={page >= pages - 1}
            onClick={(): void => setPage(page + 1)}
          >
            <IconChevronRight size={16} aria-hidden className={classes.chevron} />
          </ActionIcon>
        </Group>
      )}
      <div
        className={classes.grid}
        style={
          {
            '--days': days.length,
            '--height': `${px(bottom)}px`,
            '--hour': `${HOUR_PX}px`,
          } as CSSProperties
        }
      >
        <div />
        {days.map((d) => (
          <div key={d} className={classes.dayHead} aria-hidden>
            {formats.dayHeader.format(dayDate(d))}
          </div>
        ))}
        <div className={classes.gutter} aria-hidden>
          {hourLabels.map((h) => (
            <span key={h} style={{ insetBlockStart: px(h) }}>
              {formats.time.format(new Date(Date.UTC(2030, 0, 1, 0, h)))}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <ul key={d} className={classes.day} aria-label={formats.weekdayLong.format(dayDate(d))}>
            {lanes(d).flatMap((s) => {
              const b = s.block;
              if (!b)
                return [
                  <li key={`busy-${s.busy.start}`} className={classes.busy} style={place(s)}>
                    {t('calendar.busy')}
                    <VisuallyHidden>, {range(s.busy)}</VisuallyHidden>
                  </li>,
                ];
              const task = m.byId.get(b.taskId);
              if (!task) return [];
              const late = isLate(b, task.due);
              const clash = clashes.has(b.taskId);
              return [
                <li key={b.taskId} className={classes.proposed} style={place(s)} data-clash={clash || undefined}>
                  <bdi className={classes.mark}>{task.title}</bdi>
                  <VisuallyHidden>, {range(b)}</VisuallyHidden>
                  {late && <span> · {t('plan.late')}</span>}
                  {clash && <span> · {t('plan.clash')}</span>}
                </li>,
              ];
            })}
          </ul>
        ))}
      </div>
    </section>
  );
}
