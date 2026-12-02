import { ActionIcon, Group, Text } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type JSX, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOccurrences } from '@/hooks/calendar';
import { useCalendarLocale } from '@/hooks/locale';
import type { FinalizePick } from '@/hooks/polls';
import type { GuestPoll, Poll } from '@/schemas';
import { addDays, DAY, daysBetween, startOfDay, startOfWeek } from '@/services/dates';
import {
  type CalendarSpot,
  calendarSpots,
  eventsIn,
  type HeatCell,
  heatStep,
  levelIn,
  type PersonColor,
  type PollSelection,
  paintDefOf,
  selects,
  slotLabel,
  tripMonths,
  weekColumn,
} from '@/services/polls';
import { instantOf } from '@/services/zones';
import { CellPanel } from './CellPanel';
import classes from './views.module.css';

export type CalendarViewProps = {
  poll: Poll | GuestPoll;
  /** `pollHeat(poll)`, worked out once for both views. */
  heat: { cells: HeatCell[]; total: number };
  /** The viewer's zone: slot polls read in it; trips and windows read in the poll's zone. */
  tz: string;
  /** The guest page: no "your events" layer. */
  guest: boolean;
  colors: Map<string, PersonColor>;
  /** The person highlighted from the legend. */
  highlight: string | null;
  selected: PollSelection | null;
  onSelect: (c: PollSelection | null) => void;
  onPick?: (pick: FinalizePick) => void;
};

const DOTS = 6;
const key = (day: number, minute: number): string => `${day}:${minute}`;

/** A heatmap of how many can come: a month grid for trips, a week of half hours for windows and times. */
export function CalendarView(props: CalendarViewProps): JSX.Element {
  const { poll, heat, tz, guest, colors, highlight, selected, onSelect, onPick } = props;
  const { t, i18n } = useTranslation();
  const { locale, weekStart } = useCalendarLocale();
  const def = useMemo(() => paintDefOf(poll), [poll]);
  const spots = useMemo(() => calendarSpots(poll as Poll, heat.cells, tz), [poll, heat, tz]);
  const byKey = useMemo(() => new Map(spots.map((s) => [key(s.day.getTime(), s.minute), s])), [spots]);
  const zone = def?.tz ?? tz;
  const trip = def?.mode === 'trip';
  const first = spots[0]?.day ?? startOfDay(new Date());
  const last = spots.at(-1)?.day ?? first;
  // Windows page from their first day, as the paint grid does; time polls from the week of their first slot.
  const start = def ? first : startOfWeek(first, weekStart);
  const span = daysBetween(start, last) + 1;
  const [page, setPage] = useState(0);
  const [focus, setFocus] = useState(spots[0]?.cell.at ?? 0);
  // The open cell by its start, looked up in the current heat so fresh answers show.
  const [openAt, setOpenAt] = useState<number | null>(null);
  const open = openAt === null ? null : (heat.cells.find((c) => c.at === openAt) ?? null);
  const root = useRef<HTMLDivElement>(null);
  const keyed = useRef(false);

  const shownDays = trip
    ? []
    : Array.from({ length: Math.max(0, Math.min(7, span - page * 7)) }, (_, i): Date => addDays(start, page * 7 + i));
  const lo = trip ? first.getTime() : (shownDays[0] ?? first).getTime();
  const hi = trip ? last.getTime() : (shownDays.at(-1) ?? first).getTime();
  const shown = spots.filter((s) => s.day.getTime() >= lo && s.day.getTime() <= hi);
  const rows =
    def?.mode === 'window'
      ? Array.from({ length: (def.dayTo - def.dayFrom) / 30 }, (_, r) => def.dayFrom + r * 30)
      : [...new Set(shown.map((s) => s.minute))].sort((a, b) => a - b);

  // Your events, for the visible range only, and never on the guest page.
  const fromMs = instantOf(new Date(lo), zone).getTime();
  const toMs = instantOf(addDays(new Date(hi), 1), zone).getTime();
  const from = useMemo(() => new Date(fromMs), [fromMs]);
  const to = useMemo(() => new Date(toMs), [toMs]);
  const mine = useOccurrences(from, to, undefined, !guest && poll.me.participantId !== null);

  useEffect(() => {
    if (!keyed.current) return;
    keyed.current = false;
    root.current?.querySelector<HTMLElement>(`[data-at="${focus}"]`)?.focus();
  }, [focus]);

  // Back to the cell, or to the grid's tabbable cell when paging moved it away.
  const close = (): void => {
    const at = openAt;
    setOpenAt(null);
    (
      root.current?.querySelector<HTMLElement>(`[data-at="${at}"]`) ??
      root.current?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
    )?.focus();
  };

  const move = (s: CalendarSpot, k: string): void => {
    const x = (k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0) * (i18n.dir() === 'rtl' ? -1 : 1);
    const y = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0;
    let next: CalendarSpot | undefined;
    if (trip) next = byKey.get(key(s.day.getTime() + (x + 7 * y) * DAY, 0));
    // Skip the gaps: a time poll has no slot in most cells, and a spring-forward day has no rows for one hour.
    else if (x)
      for (let d = s.day.getTime() + x * DAY; !next && d >= lo && d <= hi; d += x * DAY)
        next = byKey.get(key(d, s.minute));
    else
      for (let r = rows.indexOf(s.minute) + y; !next && r >= 0 && r < rows.length; r += y)
        next = byKey.get(key(s.day.getTime(), rows[r] as number));
    if (!next) return;
    keyed.current = true;
    setFocus(next.cell.at);
  };

  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  const timeFmt = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: zone });
  const wallFmt = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
  const when = (c: HeatCell): string =>
    !def
      ? slotLabel(new Date(c.at).toISOString(), new Date(c.end).toISOString(), locale, tz)
      : trip
        ? dayFmt.format(c.at)
        : `${dayFmt.format(c.at)} ${timeFmt.format(c.at)}`;
  const tabbable = shown.some((s) => s.cell.at === focus) ? focus : shown[0]?.cell.at;
  const name = (pid: string): string => poll.participants.find((p) => p.id === pid)?.name ?? '';

  const cell = (s: CalendarSpot): JSX.Element => {
    const c = s.cell;
    // In the legend's order, so the same person's dot sits in the same place in every cell.
    const who = poll.participants.map((p) => p.id).filter((id) => ['free', 'maybe'].includes(levelIn(c, id)));
    const n = who.length;
    const events = eventsIn(mine.data ?? [], s, trip, zone);
    // Name a timed event where it starts, or in the top row when it started earlier.
    const named = trip ? events : events.filter((o) => Date.parse(o.start) >= c.at || s.minute === rows[0]);
    const base = t('polls.views.canCome', { date: when(c), n, total: heat.total });
    return (
      <td
        key={c.at}
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA data grid (APG): a table with grid roles, so arrows move between cells.
        role="gridcell"
        className={classes.heat}
        data-at={c.at}
        data-step={heatStep(c.points, heat.total)}
        data-selected={selects(selected, c.at, c.end, c.slotId) || undefined}
        data-mine={events.length > 0 || undefined}
        aria-label={
          events.length ? `${base}. ${t('polls.views.yours', { list: events.map((o) => o.summary).join(', ') })}` : base
        }
        tabIndex={c.at === tabbable ? 0 : -1}
        onFocus={(): void => setFocus(c.at)}
        onClick={(): void => setOpenAt(c.at)}
        onKeyDown={(e: KeyboardEvent<HTMLTableCellElement>): void => {
          if (e.key.startsWith('Arrow')) move(s, e.key);
          else if (e.key === 'Enter' || e.key === ' ') setOpenAt(c.at);
          else if (e.key === 'Escape' && open) close();
          else return;
          e.preventDefault();
        }}
      >
        {trip && <span className={classes.dayNum}>{wallFmt({ day: 'numeric' }).format(s.day)}</span>}
        <span className={classes.count}>
          {n}/{heat.total}
        </span>
        <span className={classes.dots}>
          {who.slice(0, DOTS).map((pid) => {
            const pc = colors.get(pid);
            return (
              <span
                key={pid}
                role="img"
                aria-label={pc?.initials}
                title={name(pid)}
                className={`${classes.dot} ${classes[`swatch-${pc?.color ?? 'blue'}`]}`}
                data-maybe={levelIn(c, pid) === 'maybe' || undefined}
                data-on={highlight === pid || undefined}
              />
            );
          })}
          {n > DOTS && <span className={classes.more}>+{n - DOTS}</span>}
        </span>
        {named.map((o) => (
          <span key={`${o.eventId}/${o.recurrenceId}`} className={classes.event}>
            {o.summary}
          </span>
        ))}
      </td>
    );
  };

  const weekdays = Array.from({ length: 7 }, (_, i): string =>
    wallFmt({ weekday: 'short' }).format(addDays(startOfWeek(first, weekStart), i)),
  );
  const range = wallFmt({ day: 'numeric', month: 'short' });
  const weekLabel = shownDays.length
    ? `${range.format(shownDays[0] as Date)} – ${range.format(shownDays.at(-1) as Date)}`
    : '';
  const months = trip ? tripMonths(shown, weekStart) : [];

  return (
    <div ref={root} className={classes.cal} data-highlight={highlight ?? ''} data-guest={guest}>
      <div className={classes.calMain}>
        <div className={classes.heatLegend} role="img" aria-label={t('polls.views.heatLegend', { total: heat.total })}>
          <span>0</span>
          {[0, 1, 2, 3, 4, 5].map((x) => (
            <span key={x} className={classes.heatKey} data-step={x} />
          ))}
          <span>{t('polls.views.heatMax', { total: heat.total })}</span>
        </div>
        {mine.data && mine.data.length > 0 && (
          <Text size="xs" className={classes.muted}>
            {t('polls.views.yoursLegend')}
          </Text>
        )}
        {mine.isError && (
          <Text size="xs" c="red">
            {t('polls.views.yoursError')}
          </Text>
        )}
        {trip ? (
          months.map((weeks) => {
            const head = ((weeks[0] as CalendarSpot[])[0] as CalendarSpot).day;
            return (
              <table
                key={head.getTime()}
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA data grid (APG): a table with grid roles, so arrows move between cells.
                role="grid"
                className={classes.calGrid}
              >
                <caption className={classes.caption}>
                  {wallFmt({ month: 'long', year: 'numeric' }).format(head)}
                </caption>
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
                    const lead = i === 0 ? weekColumn((week[0] as CalendarSpot).day, weekStart) : 0;
                    return (
                      <tr key={week[0]?.cell.at}>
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
            {span > 7 && (
              <Group justify="space-between">
                <ActionIcon
                  variant="subtle"
                  className={classes.touch}
                  aria-label={t('polls.prevWeek')}
                  disabled={page === 0}
                  onClick={(): void => setPage(page - 1)}
                >
                  <IconChevronLeft size={16} aria-hidden className={classes.chevron} />
                </ActionIcon>
                <Text size="sm">{weekLabel}</Text>
                <ActionIcon
                  variant="subtle"
                  className={classes.touch}
                  aria-label={t('polls.nextWeek')}
                  disabled={(page + 1) * 7 >= span}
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
              className={classes.calGrid}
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
                {rows.map((m) => (
                  <tr key={m}>
                    <th scope="row" className={classes.time}>
                      {wallFmt({ timeStyle: 'short' }).format(new Date(m * 60_000))}
                    </th>
                    {shownDays.map((d) => {
                      const s = byKey.get(key(d.getTime(), m));
                      return s ? cell(s) : <td key={d.getTime()} />;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
      {open && (
        <CellPanel
          poll={poll}
          cell={open}
          title={when(open)}
          colors={colors}
          selected={selected}
          onSelect={onSelect}
          onPick={onPick}
          onClose={close}
        />
      )}
    </div>
  );
}
