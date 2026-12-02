import { Button, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { IconChevronLeft } from '@tabler/icons-react';
import { type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale } from '@/hooks/locale';
import type { GuestPoll, Poll, PollCandidate } from '@/schemas';
import { type PeopleColumn, type PersonColor, paintDefOf, peopleColumns, pollHeat, slotLabel } from '@/services/polls';
import { EveryoneCell, PersonCell } from './PeopleCells';
import classes from './views.module.css';

export type PeopleViewProps = {
  poll: Poll | GuestPoll;
  /** The viewer's zone: slot polls read in it; trips and windows read in the poll's zone. */
  tz: string;
  colors: Map<string, PersonColor>;
  /** The person highlighted from the legend. */
  highlight: string | null;
  selected: PollCandidate | null;
  onSelect: (c: PollCandidate | null) => void;
};

/** A Gantt of answers: a row per person (required first), an Everyone row for the overlap, windows zoomable by day. */
export function PeopleView({ poll, tz, colors, highlight, selected, onSelect }: PeopleViewProps): JSX.Element {
  const { t } = useTranslation();
  const { locale } = useCalendarLocale();
  const def = useMemo(() => paintDefOf(poll), [poll]);
  const heat = useMemo(() => pollHeat(poll as Poll), [poll]);
  // A window's wall day (ms) shown as half hours, or null for all days.
  const [zoom, setZoom] = useState<number | null>(null);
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
  const sel = selected ? [Date.parse(selected.start), Date.parse(selected.end)] : null;
  const covered = (c: PeopleColumn): boolean => !!sel && c.at < (sel[1] as number) && c.end > (sel[0] as number);

  return (
    <div className={classes.peopleView} data-highlight={highlight ?? ''}>
      {zoom !== null && (
        <Button
          variant="subtle"
          size="compact-sm"
          leftSection={<IconChevronLeft size={16} aria-hidden className={classes.chevron} />}
          onClick={(): void => setZoom(null)}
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
        <table className={classes.peopleTable}>
          <thead>
            <tr>
              <td className={classes.nameCol} />
              {cols.map((c) => (
                <th key={c.at} scope="col" className={classes.pHead} data-selected={covered(c) || undefined}>
                  {byDay ? (
                    <UnstyledButton
                      className={classes.dayBtn}
                      aria-label={t('polls.views.zoomDay', { date: when(c) })}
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
              {cols.map((c) => (
                <EveryoneCell
                  key={c.at}
                  poll={poll}
                  col={c}
                  when={when(c)}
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
                  {cols.map((c) => (
                    <PersonCell
                      key={c.at}
                      poll={poll}
                      pid={p.id}
                      name={name}
                      col={c}
                      when={when(c)}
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
