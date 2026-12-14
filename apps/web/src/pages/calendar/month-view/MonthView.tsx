// Month view: whole weeks, up to three events per day. Drag an event to another day to move it.
import { Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { CSSProperties, JSX, MouseEvent, PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { EventChip } from '@/components';
import { HoldChip, holdKey } from '@/pages/calendar/hold-chip';
import { useCalendarPageModel, useDayHolds } from '@/pages/calendar/model';
import { occurrenceTitle } from '@/services/calendar-sharing';
import { isoDate, sameDay } from '@/services/dates';
import { draftLabel } from '@/services/event-form';
import classes from './MonthView.module.css';
import { SHOWN_PER_DAY, useMonthView } from './useMonthView';

export function MonthView(): JSX.Element {
  const { t } = useTranslation();
  const { formats, colors, second, today, editor, accessOf } = useCalendarPageModel();
  const phone = useMediaQuery('(max-width: 48em)', false);
  const m = useMonthView();
  const holds = useDayHolds();
  const draftTitle = editor.draft ? draftLabel(editor.draft, t('calendar.untitled')) : t('calendar.untitled');
  const labels = { busy: t('calendar.busy'), untitled: t('calendar.untitled') };

  return (
    <section
      aria-label={t('calendar.views.month')}
      className={classes.grid}
      style={{ '--weeks': m.days.length / 7 } as CSSProperties}
    >
      {m.days.slice(0, 7).map((d) => (
        <Text key={`h${d.getUTCDay()}`} size="xs" c="dimmed" ta="center" fw={500} className={classes.head}>
          {formats.weekdayShort.format(d)}
        </Text>
      ))}
      {m.days.map((d, i) => {
        const key = isoDate(d);
        const items = m.cells[i] ?? [];
        // Holds take whatever room the events leave; the rest count in "more".
        const dayHolds = holds[i] ?? [];
        const shownHolds = dayHolds.slice(0, Math.max(0, SHOWN_PER_DAY - items.length));
        const hidden = Math.max(0, items.length - SHOWN_PER_DAY) + dayHolds.length - shownHolds.length;
        const isToday = sameDay(d, today);
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: clicking blank space is a mouse shortcut; the day button and "New event" are the accessible ways in.
          // biome-ignore lint/a11y/useKeyWithClickEvents: as above.
          <div
            key={key}
            data-date={key}
            className={classes.cell}
            data-outside={d.getMonth() !== m.month || undefined}
            data-over={m.over === key || undefined}
            onClick={(e: MouseEvent<HTMLDivElement>): void => {
              if (e.target === e.currentTarget) m.createAt(d);
            }}
          >
            <div className={classes.dayRow} data-today={isToday || undefined}>
              <UnstyledButton
                className={classes.day}
                aria-current={isToday ? 'date' : undefined}
                aria-label={formats.fullDate.format(d)}
                onClick={() => m.pickDay(d)}
              >
                {formats.dayNumber.format(d)}
              </UnstyledButton>
              {second?.day && (
                <span className={classes.second} aria-hidden="true">
                  {second.day(d)}
                </span>
              )}
            </div>
            {m.occasions[i]?.map((o) => (
              <span key={o} className={classes.occasion}>
                {t(`occasions.${o}`)}
              </span>
            ))}
            {m.draftDay === key && (
              <div className={classes.draft} data-draft aria-hidden="true">
                {draftTitle}
              </div>
            )}
            {items.slice(0, SHOWN_PER_DAY).map((o) => {
              const access = accessOf(o.calendarId);
              return (
                <EventChip
                  key={`${o.eventId}${o.recurrenceId}`}
                  variant={o.allDay ? 'chip' : 'line'}
                  title={occurrenceTitle(o.summary, access, labels)}
                  color={colors[o.calendarId]}
                  freeBusy={access === 'freebusy'}
                  time={o.allDay ? undefined : formats.time.format(m.span(o).start)}
                  session={o.routineRun?.status}
                  done={o.taskDone ? t('calendar.taskDone') : undefined}
                  compact={phone}
                  onPointerDown={(e: PointerEvent<HTMLButtonElement>): void => m.beginDrag(e, o, d)}
                  onClick={(e: MouseEvent<HTMLButtonElement>): void => {
                    // Mouse clicks open through the drag handler; touch taps and the keyboard open here.
                    if ((e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch' || e.detail === 0) m.open(o);
                  }}
                />
              );
            })}
            {shownHolds.map((h) => (
              <HoldChip key={holdKey(h)} hold={h} time={formats.time} />
            ))}
            {hidden > 0 && (
              <UnstyledButton className={classes.more} onClick={() => m.pickDay(d)}>
                {t('calendar.more', { count: hidden })}
              </UnstyledButton>
            )}
          </div>
        );
      })}
    </section>
  );
}
