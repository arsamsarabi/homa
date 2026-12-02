import type { Level, PaintDef } from '@homa/core/polls';
import { ActionIcon, Group, Text } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type JSX, type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale } from '@/hooks/locale';
import { addDays, DAY, daysBetween, parseIsoDate, startOfWeek } from '@/services/dates';
import { dragRun, type PaintCell, paintLayout, tripMonths, weekColumn } from '@/services/polls';
import classes from './PaintGrid.module.css';

export type PaintLevel = Level | 'clear';
export type PaintGridProps = {
  def: PaintDef;
  /** Cell time (ms) → level; a missing cell is unknown. */
  value: ReadonlyMap<number, Level>;
  level: PaintLevel;
  onChange: (next: Map<number, Level>) => void;
  onLevel: (level: PaintLevel) => void;
  /** Cells busy in the person's calendar (ms). */
  busy?: ReadonlySet<number>;
  readOnly?: boolean;
};

const KEY_LEVEL: Readonly<Record<string, PaintLevel>> = { '1': 'free', '2': 'maybe', '3': 'cannot', '0': 'clear' };
const pos = (day: number, slot: number): string => `${day}:${slot}`;

/**
 * Days (trips) or half hours (windows) to paint free, maybe or can't. Click, drag or use the keyboard:
 * arrows move, Space or Enter paints, and 1, 2, 3 and 0 pick the level.
 */
export function PaintGrid({ def, value, level, onChange, onLevel, busy, readOnly }: PaintGridProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const { locale, weekStart } = useCalendarLocale();
  const cells = useMemo((): PaintCell[] => paintLayout(def), [def]);
  const at = useMemo(
    (): Map<string, PaintCell> => new Map(cells.map((c) => [pos(c.day.getTime(), c.slot), c])),
    [cells],
  );
  const from = parseIsoDate(def.from, new Date(0));
  const total = daysBetween(from, parseIsoDate(def.to, from)) + 1;
  const [page, setPage] = useState(0);
  const [focus, setFocus] = useState(cells[0]?.at ?? 0);
  const [drag, setDrag] = useState<{ from: PaintCell; to: PaintCell } | null>(null);
  const run = useMemo((): Set<number> => new Set(drag ? dragRun(cells, drag.from, drag.to) : []), [cells, drag]);
  const root = useRef<HTMLDivElement>(null);
  const keyed = useRef(false);
  // A pointer up already painted; skip the click that follows it.
  const painted = useRef(false);
  const busyId = useId();

  const paint = (ats: Iterable<number>): void => {
    const next = new Map(value);
    for (const a of ats) {
      if (level === 'clear') next.delete(a);
      else next.set(a, level);
    }
    onChange(next);
  };

  useEffect(() => {
    if (!drag) return;
    const up = (): void => {
      painted.current = true;
      paint(run);
      setDrag(null);
    };
    const cancel = (): void => setDrag(null);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return (): void => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  });

  useEffect(() => {
    if (!keyed.current) return;
    keyed.current = false;
    root.current?.querySelector<HTMLElement>(`[data-at="${focus}"]`)?.focus();
  }, [focus]);

  const extend = (a: number): void => {
    const to = cells.find((c) => c.at === a);
    if (drag && to && to !== drag.to) setDrag({ ...drag, to });
  };
  // Touch captures the pointer to the first cell, so find the cell under the finger by position.
  const onMove = (e: PointerEvent<HTMLDivElement>): void => {
    const el = drag && document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-at]');
    if (el) extend(Number(el.dataset.at));
  };

  const move = (c: PaintCell, key: string): void => {
    const x = (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0) * (i18n.dir() === 'rtl' ? -1 : 1);
    const y = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    const days = def.mode === 'trip' ? x + 7 * y : x;
    let next: PaintCell | undefined;
    if (def.mode === 'trip') next = at.get(pos(c.day.getTime() + days * DAY, 0));
    else if (y === 0) next = at.get(pos(c.day.getTime() + x * DAY, c.slot));
    else {
      // A spring-forward day has no rows for the skipped hour: keep stepping to the next that exists.
      const rows = (def.dayTo - def.dayFrom) / 30;
      for (let r = c.slot + y; !next && r >= 0 && r < rows; r += y) next = at.get(pos(c.day.getTime(), r));
    }
    if (!next) return;
    keyed.current = true;
    setFocus(next.at);
    if (def.mode === 'window') setPage(Math.floor(daysBetween(from, next.day) / 7));
  };

  const onKey = (e: KeyboardEvent<HTMLTableCellElement>, c: PaintCell): void => {
    const picked = KEY_LEVEL[e.key];
    if (e.key.startsWith('Arrow')) move(c, e.key);
    else if (readOnly) return;
    else if (picked) onLevel(picked);
    else if (e.key === ' ' || e.key === 'Enter') paint([c.at]);
    else return;
    e.preventDefault();
  };

  const dayFmt = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: def.tz,
  });
  const timeFmt = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: def.tz });
  const wallFmt = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });

  const shownDays =
    def.mode === 'trip'
      ? []
      : Array.from({ length: Math.min(7, total - page * 7) }, (_, i): Date => addDays(from, page * 7 + i));
  const shown =
    def.mode === 'trip' ? cells : cells.filter((c) => shownDays.some((d) => d.getTime() === c.day.getTime()));
  const tabbable = shown.some((c) => c.at === focus) ? focus : shown[0]?.at;

  const cell = (c: PaintCell): JSX.Element => {
    const lv = run.has(c.at) ? (level === 'clear' ? undefined : level) : value.get(c.at);
    const when = new Date(c.at);
    const date = def.mode === 'trip' ? dayFmt.format(when) : `${dayFmt.format(when)} ${timeFmt.format(when)}`;
    const isBusy = busy?.has(c.at);
    return (
      <td
        key={c.at}
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA data grid (APG): a table with grid roles, so arrows move between cells.
        role="gridcell"
        className={classes.cell}
        data-at={c.at}
        data-level={lv}
        data-busy={isBusy || undefined}
        aria-label={`${date}: ${t(`polls.paint.${lv ?? 'unknown'}`)}`}
        aria-describedby={isBusy ? busyId : undefined}
        aria-readonly={readOnly || undefined}
        tabIndex={c.at === tabbable ? 0 : -1}
        onFocus={(): void => setFocus(c.at)}
        onClick={(): void => {
          if (!painted.current && !readOnly) paint([c.at]);
          painted.current = false;
        }}
        onPointerDown={(e: PointerEvent<HTMLTableCellElement>): void => {
          painted.current = false;
          if (!readOnly && e.button === 0) setDrag({ from: c, to: c });
        }}
        onPointerEnter={(): void => extend(c.at)}
        onKeyDown={(e: KeyboardEvent<HTMLTableCellElement>): void => onKey(e, c)}
      >
        {def.mode === 'trip' ? wallFmt({ day: 'numeric' }).format(c.day) : null}
      </td>
    );
  };

  const weekdays = Array.from({ length: 7 }, (_, i): string =>
    wallFmt({ weekday: 'short' }).format(addDays(startOfWeek(from, weekStart), i)),
  );
  const range = wallFmt({ day: 'numeric', month: 'short' });
  const weekLabel = shownDays.length
    ? `${range.format(shownDays[0] as Date)} – ${range.format(shownDays.at(-1) as Date)}`
    : '';
  const rows = def.mode === 'window' ? (def.dayTo - def.dayFrom) / 30 : 0;

  return (
    <div ref={root} className={classes.root} onPointerMove={onMove}>
      <span id={busyId} hidden>
        {t('polls.paint.busyCell')}
      </span>
      {def.mode === 'trip' ? (
        tripMonths(cells, weekStart).map((weeks) => {
          const first = ((weeks[0] as PaintCell[])[0] as PaintCell).day;
          return (
            <table
              key={first.getTime()}
              // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA data grid (APG): a table with grid roles, so arrows move between cells.
              role="grid"
              className={classes.grid}
            >
              <caption className={classes.caption}>{wallFmt({ month: 'long', year: 'numeric' }).format(first)}</caption>
              <thead>
                <tr>
                  {weekdays.map((w) => (
                    <th key={w} scope="col" className={classes.head}>
                      {w}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week, i) => {
                  const lead = i === 0 ? weekColumn((week[0] as PaintCell).day, weekStart) : 0;
                  return (
                    <tr key={week[0]?.at}>
                      {lead > 0 && <td colSpan={lead} />}
                      {week.map(cell)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
        })
      ) : (
        <>
          {total > 7 && (
            <Group justify="space-between" mb={4}>
              <ActionIcon
                variant="subtle"
                aria-label={t('polls.prevWeek')}
                disabled={page === 0}
                onClick={(): void => setPage(page - 1)}
              >
                <IconChevronLeft size={16} aria-hidden className={classes.chevron} />
              </ActionIcon>
              <Text size="sm">{weekLabel}</Text>
              <ActionIcon
                variant="subtle"
                aria-label={t('polls.nextWeek')}
                disabled={(page + 1) * 7 >= total}
                onClick={(): void => setPage(page + 1)}
              >
                <IconChevronRight size={16} aria-hidden className={classes.chevron} />
              </ActionIcon>
            </Group>
          )}
          <table
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA data grid (APG): a table with grid roles, so arrows move between cells.
            role="grid"
            aria-label={weekLabel}
            className={classes.grid}
          >
            <thead>
              <tr>
                <td className={classes.timeCol} />
                {shownDays.map((d) => (
                  <th key={d.getTime()} scope="col" className={classes.head}>
                    {wallFmt({ weekday: 'short', day: 'numeric' }).format(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, s) => (
                <tr key={s}>
                  <th scope="row" className={classes.time}>
                    {wallFmt({ timeStyle: 'short' }).format(
                      new Date((def.mode === 'window' ? def.dayFrom + s * 30 : 0) * 60_000),
                    )}
                  </th>
                  {shownDays.map((d) => {
                    const c = at.get(pos(d.getTime(), s));
                    return c ? cell(c) : <td key={d.getTime()} />;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {busy && busy.size > 0 && (
        <Text size="xs" c="dimmed">
          {t('polls.paint.busyLegend')}
        </Text>
      )}
    </div>
  );
}
