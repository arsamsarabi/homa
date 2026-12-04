import { UnstyledButton } from '@mantine/core';
import { type JSX, memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { GuestPoll, Poll } from '@/schemas';
import {
  candidateLabel,
  type HeatCell,
  levelIn,
  overlaps,
  type PeopleColumn,
  type PollSelection,
} from '@/services/polls';
import classes from './views.module.css';

type Level = 'free' | 'maybe' | 'cannot' | 'unknown';
const LEVELS = ['free', 'maybe', 'cannot', 'unknown'] as const;

export type PersonCellProps = {
  poll: Poll | GuestPoll;
  pid: string;
  name: string;
  /** Answered the poll: in a slot poll, an unranked time reads "Didn't pick this time", not "Not answered". */
  responded: boolean;
  col: PeopleColumn;
  /** The column's date (and time), as the cell label reads it. */
  when: string;
  /** A window's whole day: a stacked bar of its half hours. */
  day: boolean;
  selected: boolean;
};

/** One person's answer in one column: solid free, hatched maybe, crossed can't, empty unknown, in their colour. */
// Memoized: a legend hover re-renders the view, but no cell's props change.
export const PersonCell = memo(function PersonCell(props: PersonCellProps): JSX.Element {
  const { poll, pid, name, responded, col, when, day, selected } = props;
  const { t } = useTranslation();
  const sel = selected || undefined;
  const count = useMemo(() => {
    const n: Record<Level, number> = { free: 0, maybe: 0, cannot: 0, unknown: 0 };
    if (day) for (const c of col.cells) n[levelIn(c, pid)]++;
    return n;
  }, [col, pid, day]);
  if (day) {
    return (
      <td
        className={classes.pcell}
        data-selected={sel}
        aria-label={`${name}, ${when}: ${t('polls.views.dayMix', count)}`}
      >
        <span className={classes.bar} aria-hidden>
          {LEVELS.filter((l) => count[l]).map((l) => (
            <span key={l} className={classes.seg} data-level={l} style={{ flexGrow: count[l] }} />
          ))}
        </span>
      </td>
    );
  }
  const c = col.cells[0] as HeatCell;
  const level = levelIn(c, pid);
  const rank = c.slotId ? (poll.answers.find((a) => a.participantId === pid)?.ranked.indexOf(c.slotId) ?? -1) + 1 : 0;
  // The text sits on a page-coloured badge, so it reads at 4.5:1 on every person colour and pattern.
  const text = rank ? String(rank) : c.slotId && level === 'cannot' ? t('polls.views.cannot') : '';
  return (
    <td
      className={classes.pcell}
      data-level={level}
      data-selected={sel}
      aria-label={`${name}, ${when}: ${rank ? t('polls.views.ranked', { n: rank }) : t(`polls.views.${c.slotId && level === 'unknown' && responded ? 'unpicked' : level}`)}`}
    >
      {text && <span className={classes.mark}>{text}</span>}
    </td>
  );
});

export type EveryoneCellProps = {
  poll: Poll | GuestPoll;
  col: PeopleColumn;
  when: string;
  total: number;
  selected: PollSelection | null;
  covered: boolean;
  onSelect: (c: PollSelection | null) => void;
};

/** The Everyone row: how many can come, the overlap in green, and a button for the best candidate starting here (or the slot). */
export function EveryoneCell({ poll, col, when, total, selected, covered, onSelect }: EveryoneCellProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const n = Math.max(0, ...col.cells.map((c) => c.free.length + c.maybe.length));
  // A window's day overlaps when any of its half hours does.
  const ok = col.cells.some((c) => overlaps(poll as Poll, c));
  const slot = col.cells[0]?.slotId ? poll.slots.find((s) => s.id === col.cells[0]?.slotId) : undefined;
  const best: PollSelection | undefined = slot
    ? { start: slot.start, end: slot.end, slotId: slot.id }
    : poll.candidates.find((c) => Date.parse(c.start) >= col.at && Date.parse(c.start) < col.end);
  const same = !!best && selected?.start === best.start && selected?.end === best.end;
  const count = `${ok ? '✓ ' : ''}${n}/${total}`;
  return (
    <td
      className={classes.everyone}
      data-overlap={ok || undefined}
      data-selected={covered || undefined}
      aria-label={t(ok ? 'polls.views.overlap' : 'polls.views.canCome', { date: when, n, total })}
    >
      {best ? (
        <UnstyledButton
          className={classes.everyoneBtn}
          aria-label={t('polls.views.selectHere', { time: slot ? when : candidateLabel(poll, best, i18n.language) })}
          aria-pressed={same}
          onClick={(): void => onSelect(same ? null : best)}
        >
          {count}
        </UnstyledButton>
      ) : (
        count
      )}
    </td>
  );
}
