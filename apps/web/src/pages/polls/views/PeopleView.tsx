import { Button, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { IconChevronLeft } from '@tabler/icons-react';
import { type JSX, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale } from '@/hooks/locale';
import type { GuestPoll, Poll } from '@/schemas';
import {
  type HeatCell,
  type PeopleColumn,
  type PersonColor,
  type PollSelection,
  paintDefOf,
  peopleColumns,
  selects,
  slotLabel,
} from '@/services/polls';
import { EveryoneCell, PersonCell } from './PeopleCells';
import classes from './views.module.css';

export type PeopleViewProps = {
  poll: Poll | GuestPoll;
  /** `pollHeat(poll)`, worked out once for both views. */
  heat: { cells: HeatCell[]; total: number };
  /** The viewer's zone: slot polls read in it; trips and windows read in the poll's zone. */
  tz: string;
  colors: Map<string, PersonColor>;
  /** The person highlighted from the legend. */
  highlight: string | null;
  selected: PollSelection | null;
  onSelect: (c: PollSelection | null) => void;
};

/** A Gantt of answers: a row per person (required first), an Everyone row for the overlap, windows zoomable by day. */
export function PeopleView({ poll, heat, tz, colors, highlight, selected, onSelect }: PeopleViewProps): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useCalendarLocale();
  const def = useMemo(() => paintDefOf(poll), [poll]);
  // A window's wall day (ms) shown as half hours, or null for all days.
  const [zoom, setZoom] = useState<number | null>(null);
  // Focus follows the zoom: to Back when zoomed in, to the day's header button when back out.
  const back = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const zoomedFrom = useRef<number | null>(null);
  useEffect(() => {
    if (zoom !== null) back.current?.focus();
    else if (zoomedFrom.current !== null)
      table.current?.querySelector<HTMLElement>(`[data-day="${zoomedFrom.current}"]`)?.focus();
  }, [zoom]);
  const cols = useMemo(() => peopleColumns(poll as Poll, heat.cells, tz, zoom), [poll, heat, tz, zoom]);
  const rows = useMemo(
    () => [...poll.participants.filter((p) => p.required), ...poll.participants.filter((p) => !p.required)],
    [poll],
  );
  const zone = def?.tz ?? tz;
  const byDay = def?.mode === 'window' && zoom === null;

  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  const timeFmt = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: zone });
  const shortDay = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const when = (c: PeopleColumn): string =>
    !def
      ? slotLabel(new Date(c.at).toISOString(), new Date(c.end).toISOString(), locale, tz)
      : def.mode === 'trip' || byDay
        ? dayFmt.format(c.at)
        : `${dayFmt.format(c.at)} ${timeFmt.format(c.at)}`;
  const head = (c: PeopleColumn): string =>
    !def
      ? `${shortDay.format(c.day)} ${timeFmt.format(c.at)}`
      : zoom !== null
        ? timeFmt.format(c.at)
        : shortDay.format(c.day);
  const covered = (c: PeopleColumn): boolean => selects(selected, c.at, c.end, c.cells[0]?.slotId ?? null);
  // Once per column, not once per person.
  const whens = cols.map(when);

  return (
    <div className={classes.peopleView} data-highlight={highlight ?? ''}>
      {zoom !== null && (
        <Button
          ref={back}
          variant="subtle"
          size="compact-sm"
          className={classes.touch}
          leftSection={<IconChevronLeft size={16} aria-hidden className={classes.chevron} />}
          onClick={(): void => {
            zoomedFrom.current = zoom;
            setZoom(null);
          }}
        >
          {t('polls.views.allDays')}
        </Button>
      )}
      <section
        className={classes.peopleScroll}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a sideways-scrolling region must take focus so keyboard users can scroll it (WCAG 2.1.1).
        tabIndex={0}
        aria-label={t('polls.views.peopleTable')}
      >
        <table ref={table} className={classes.peopleTable}>
          <thead>
            <tr>
              <td className={classes.nameCol} />
              {cols.map((c, i) => (
                <th key={c.at} scope="col" className={classes.pHead} data-selected={covered(c) || undefined}>
                  {byDay ? (
                    <UnstyledButton
                      className={classes.dayBtn}
                      data-day={c.day.getTime()}
                      aria-label={t('polls.views.zoomDay', { date: whens[i] })}
                      onClick={(): void => setZoom(c.day.getTime())}
                    >
                      {head(c)}
                    </UnstyledButton>
                  ) : (
                    head(c)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className={classes.name}>
                {t('polls.views.everyone')}
              </th>
              {cols.map((c, i) => (
                <EveryoneCell
                  key={c.at}
                  poll={poll}
                  col={c}
                  when={whens[i] as string}
                  total={heat.total}
                  selected={selected}
                  covered={covered(c)}
                  onSelect={onSelect}
                />
              ))}
            </tr>
            {rows.map((p) => {
              const pc = colors.get(p.id);
              const name = p.name || p.email || '';
              return (
                <tr
                  key={p.id}
                  className={classes[`swatch-${pc?.color ?? 'blue'}`]}
                  data-color={pc?.color}
                  data-highlight={highlight === p.id || undefined}
                  data-dim={(highlight !== null && highlight !== p.id) || undefined}
                >
                  <th scope="row" className={classes.name}>
                    <span className={classes.swatch} aria-hidden />
                    <span className={classes.initials} aria-hidden>
                      {pc?.initials}
                    </span>{' '}
                    {name}
                    {p.required && (
                      <>
                        <span aria-hidden>*</span>
                        <VisuallyHidden>{t('polls.views.required')}</VisuallyHidden>
                      </>
                    )}
                  </th>
                  {cols.map((c, i) => (
                    <PersonCell
                      key={c.at}
                      poll={poll}
                      pid={p.id}
                      name={name}
                      responded={p.responded}
                      col={c}
                      when={whens[i] as string}
                      day={byDay}
                      selected={covered(c)}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
