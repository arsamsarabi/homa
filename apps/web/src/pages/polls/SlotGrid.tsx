import { ActionIcon, Group, Text } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type CSSProperties, type JSX, type MouseEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePeopleBusy } from '@/hooks/polls';
import { useMyId } from '@/pages/calendar/model';
import { addDays, startOfDay, startOfWeek } from '@/services/dates';
import { busyCells, GRID } from '@/services/polls';
import { instantOf, wallOf } from '@/services/zones';
import classes from './SlotGrid.module.css';

const ROW_PX = 12;
const ROWS: number = (GRID.toMinute - GRID.fromMinute) / GRID.step;

export type SlotGridProps = {
  durationMinutes: number;
  tz: string;
  /** Slot starts (ISO) already in the poll. */
  slots: readonly string[];
  /** Everyone but you; their busy time is shaded. */
  people: readonly string[];
  /** The poll being edited, so its own holds don't shade its slots. */
  pollId?: string;
  onAdd: (start: string) => void;
};

/**
 * A week from 07:00 to 23:00 with everyone's busy time hatched. Clicking a half hour adds a time of
 * the poll's length there. It's a mouse shortcut: "Add a time" and Suggest times do the same by keyboard.
 */
export function SlotGrid({ durationMinutes, tz, slots, people, pollId, onAdd }: SlotGridProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const me = useMyId();
  const first = slots[0] ? wallOf(new Date(slots[0]), tz) : wallOf(new Date(), tz);
  const [week, setWeek] = useState(() => startOfWeek(startOfDay(first), 1));
  const days = useMemo((): Date[] => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const ids = useMemo((): string[] => [...new Set([...(me ? [me] : []), ...people])], [me, people]);
  const busy = usePeopleBusy(instantOf(week, tz), instantOf(addDays(week, 7), tz), ids, pollId);
  const cells = useMemo(
    (): Map<string, string[]> =>
      busyCells(
        days,
        tz,
        (busy.data ?? []).filter((p) => p.shared),
        instantOf,
      ),
    [days, tz, busy.data],
  );
  const now = Date.now();
  const head = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const range = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const add = (e: MouseEvent<HTMLDivElement>, d: number): void => {
    const box = e.currentTarget.getBoundingClientRect();
    const row = Math.floor((e.clientY - box.top) / ROW_PX);
    if (row < 0 || row >= ROWS) return;
    const minute = GRID.fromMinute + row * GRID.step;
    const start = instantOf(new Date((days[d] as Date).getTime() + minute * 60_000), tz);
    if (start.getTime() > now) onAdd(start.toISOString());
  };

  return (
    <div>
      <Group justify="space-between" mb={4}>
        <ActionIcon variant="subtle" aria-label={t('polls.prevWeek')} onClick={(): void => setWeek(addDays(week, -7))}>
          <IconChevronLeft size={16} aria-hidden className={classes.chevron} />
        </ActionIcon>
        <Text size="sm">
          {range.format(week)} – {range.format(addDays(week, 6))}
        </Text>
        <ActionIcon variant="subtle" aria-label={t('polls.nextWeek')} onClick={(): void => setWeek(addDays(week, 7))}>
          <IconChevronRight size={16} aria-hidden className={classes.chevron} />
        </ActionIcon>
      </Group>
      <div className={classes.grid} aria-hidden="true" style={{ '--row': `${ROW_PX}px` } as CSSProperties}>
        <div />
        {days.map((d) => (
          <div key={d.toISOString()} className={classes.head}>
            {head.format(d)}
          </div>
        ))}
        <div className={classes.hours} style={{ blockSize: ROWS * ROW_PX }}>
          {Array.from({ length: ROWS / 2 }, (_, h) => h + 1).map((h) => (
            <span key={h} style={{ insetBlockStart: h * 2 * ROW_PX }}>
              {String(GRID.fromMinute / 60 + h).padStart(2, '0')}
            </span>
          ))}
        </div>
        {days.map((day, d) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: a mouse shortcut; "Add a time" is the keyboard way.
          // biome-ignore lint/a11y/useKeyWithClickEvents: as above.
          <div
            key={day.toISOString()}
            className={classes.col}
            onClick={(e: MouseEvent<HTMLDivElement>): void => add(e, d)}
          >
            {Array.from({ length: ROWS }, (_, r) => {
              const minute = GRID.fromMinute + r * GRID.step;
              const who = cells.get(`${d}:${minute}`);
              const past = instantOf(new Date(day.getTime() + minute * 60_000), tz).getTime() <= now;
              return (
                <div
                  key={minute}
                  className={classes.cell}
                  data-busy={who ? true : undefined}
                  data-past={past || undefined}
                  title={who ? t('polls.busyCount', { count: who.length }) : undefined}
                />
              );
            })}
            {slots.map((s, n) => {
              const wall = wallOf(new Date(s), tz);
              if (startOfDay(wall).getTime() !== day.getTime()) return null;
              const minute = wall.getUTCHours() * 60 + wall.getUTCMinutes();
              const top = ((minute - GRID.fromMinute) / GRID.step) * ROW_PX;
              const height = (durationMinutes / GRID.step) * ROW_PX;
              const clipped = Math.max(0, top);
              return (
                <div
                  key={s}
                  className={classes.slot}
                  style={{
                    insetBlockStart: clipped,
                    blockSize: Math.min(height - (clipped - top), ROWS * ROW_PX - clipped),
                  }}
                >
                  {n + 1}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
