import { VisuallyHidden } from '@mantine/core';
import { IconCar } from '@tabler/icons-react';
import { type CSSProperties, Fragment, type JSX, type MouseEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SessionTitle } from '@/components';
import { HoldLink, holdKey } from '@/pages/calendar/hold-chip';
import { addedByName, useCalendarPageModel, useMyId, useTravelLabel } from '@/pages/calendar/model';
import type { Placed, TimedItem } from '@/services/calendar-layout';
import { occurrenceTitle } from '@/services/calendar-sharing';
import { minutesFrom, sameDay, startOfDay } from '@/services/dates';
import { blockBox, type Ghost, HOUR_PX, ONE_LINE_PX, TWO_LINE_PX } from '@/services/time-grid';
import classes from './TimeGrid.module.css';
import type { ColumnBlock, TimeGridModel } from './useTimeGrid';

/** Travel blocks shorter than these show no icon, or only the icon. */
const TRAVEL_ICON_PX = 12;
const TRAVEL_LABEL_PX = 16;

type Props = {
  grid: TimeGridModel;
  day: Date;
  index: number;
  items: Placed<TimedItem | ColumnBlock>[];
  ghost: Ghost | undefined;
  /** Live title for the dashed create/edit ghost. */
  draftTitle: string;
  colors: Record<string, string>;
  time: Intl.DateTimeFormat;
};

/** Where a block's lane sits across the column. */
const laneOf = (p: { col: number; cols: number }): CSSProperties => ({
  insetInlineStart: `${(p.col / p.cols) * 100}%`,
  width: `calc(${100 / p.cols}% - 4px)`,
});

/** One day of the time grid: its events, holds and draft in lanes, the drag preview and the now line. */
export function DayColumn({ grid, day, index, items, ghost, draftTitle, colors, time }: Props): JSX.Element {
  const { t } = useTranslation();
  const { accessOf, isReadOnly } = useCalendarPageModel();
  const me = useMyId();
  const drag = grid.drag;
  const travelOf = useTravelLabel();
  const labels = { busy: t('calendar.busy'), untitled: t('calendar.untitled') };
  return (
    <div className={classes.col} onPointerDown={(e: PointerEvent<HTMLDivElement>): void => grid.beginCreate(e, index)}>
      {items.map((p) => {
        const box = blockBox(minutesFrom(day, p.start), minutesFrom(day, p.end), p.next && minutesFrom(day, p.next));
        const column = laneOf(p);
        if (p.kind === 'draft')
          return (
            <div key="draft" className={classes.draft} style={{ ...box, ...column }} data-draft aria-hidden="true">
              {draftTitle}
            </div>
          );
        if (p.kind === 'hold') {
          const h = p.hold;
          return (
            <HoldLink
              key={holdKey(h)}
              hold={h}
              className={classes.hold}
              style={{ ...box, ...column }}
              aria-label={t('polls.holdLabel', {
                title: h.title,
                time: `${time.format(h.start)} – ${time.format(h.end)}`,
              })}
              onPointerDown={(e: PointerEvent<HTMLAnchorElement>): void => e.stopPropagation()}
            >
              {t('polls.hold', { title: h.title })}
            </HoldLink>
          );
        }
        const dragging = drag !== undefined && drag.kind !== 'create' && drag.moved && drag.o === p.o;
        const access = accessOf(p.o.calendarId);
        const readOnly = isReadOnly(p.o.calendarId);
        const fixed = readOnly || Boolean(p.o.pollId);
        const by = addedByName(p.o, me);
        const travel = travelOf(p.o);
        // Travel sits right above the event, cut at the top of the day.
        const travelTop = (Math.max(minutesFrom(day, p.travelStart), 0) / 60) * HOUR_PX;
        const travelHeight = travel ? box.top - travelTop : 0;
        const style = {
          '--c': colors[p.o.calendarId],
          top: box.top,
          height: box.height,
          ...column,
        } as CSSProperties;
        return (
          <Fragment key={`${p.o.eventId}${p.o.recurrenceId}`}>
            {travelHeight > 0 && (
              <div
                aria-hidden="true"
                className={classes.travel}
                data-dragging={dragging || undefined}
                data-readonly={readOnly || undefined}
                data-compact={travelHeight < TRAVEL_LABEL_PX || undefined}
                style={
                  { '--c': colors[p.o.calendarId], top: travelTop, height: travelHeight, ...column } as CSSProperties
                }
                onPointerDown={(e: PointerEvent<HTMLDivElement>): void => grid.beginMove(e, p.o)}
              >
                {travelHeight >= TRAVEL_ICON_PX && <IconCar size={12} />}
                {travelHeight >= TRAVEL_LABEL_PX && <span>{travel}</span>}
              </div>
            )}
            <button
              type="button"
              className={classes.block}
              data-dragging={dragging || undefined}
              data-compact={box.height < TWO_LINE_PX || undefined}
              data-tiny={box.height < ONE_LINE_PX || undefined}
              data-freebusy={access === 'freebusy' || undefined}
              data-readonly={readOnly || undefined}
              style={style}
              onPointerDown={(e: PointerEvent<HTMLButtonElement>): void => grid.beginMove(e, p.o)}
              onClick={(e: MouseEvent<HTMLButtonElement>): void => {
                // Mouse clicks open through the drag handler; touch taps and the keyboard open here.
                if ((e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch' || e.detail === 0)
                  grid.open(p.o);
              }}
            >
              <b>
                {p.o.routineRun ? (
                  <SessionTitle title={occurrenceTitle(p.o.summary, access, labels)} status={p.o.routineRun.status} />
                ) : p.o.taskDone ? (
                  <s>{occurrenceTitle(p.o.summary, access, labels)}</s>
                ) : (
                  occurrenceTitle(p.o.summary, access, labels)
                )}
                {p.o.taskDone && <VisuallyHidden>{t('calendar.taskDone')}</VisuallyHidden>}
              </b>
              <span>
                {time.format(p.start)}
                <span className={classes.end}> – {time.format(p.end)}</span>
              </span>
              {by && <span className={classes.end}>{t('editor.addedBy', { name: by })}</span>}
              {travel && <VisuallyHidden>{travel}</VisuallyHidden>}
              {!fixed && (
                <span
                  aria-hidden="true"
                  className={classes.resize}
                  onPointerDown={(e: PointerEvent<HTMLSpanElement>): void => grid.beginResize(e, p.o)}
                />
              )}
            </button>
          </Fragment>
        );
      })}
      {ghost?.day === index && <div className={classes.ghost} style={blockBox(ghost.from, ghost.to)} />}
      {grid.days.some((d) => sameDay(d, grid.now)) && (
        <div
          className={classes.now}
          data-now
          data-today={sameDay(day, grid.now) || undefined}
          style={{ top: (minutesFrom(startOfDay(grid.now), grid.now) / 60) * HOUR_PX }}
        />
      )}
    </div>
  );
}
