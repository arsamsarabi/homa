import { Button, Table, Text, Title } from '@mantine/core';
import { IconStarFilled } from '@tabler/icons-react';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GuestPoll, Poll, PollCandidate, PollParticipant } from '@/schemas';
import { candidateLabel, type PollSelection } from '@/services/polls';
import classes from './views/views.module.css';

export type CandidateResultsProps = {
  poll: Poll | GuestPoll;
  /** The organizer picks a trip or time from here; others just see the table. */
  onPick?: (c: PollCandidate) => void;
  /** The candidate outlined in People and Calendar; set with the Show buttons. */
  selected?: PollSelection | null;
  onSelect?: (c: PollSelection | null) => void;
};

const FIRST = 10;

/** A trip or window poll's best trips or times, with who's free, maybe, can't or hasn't said. */
export function CandidateResults({ poll, onPick, selected, onSelect }: CandidateResultsProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  const person = (id: string): PollParticipant | undefined => poll.participants.find((x) => x.id === id);
  const name = (id: string): string => person(id)?.name ?? '';
  const names = (ids: string[]): string =>
    ids.length
      ? ids.map((id) => (person(id)?.required ? t('polls.requiredName', { name: name(id) }) : name(id))).join(', ')
      : '–';
  const label = (c: PollCandidate): string => candidateLabel(poll, c, i18n.language);
  const best = poll.candidates.find((c) => c.eligible);
  const shown = all ? poll.candidates : poll.candidates.slice(0, FIRST);

  return (
    <>
      <Title order={2} size="h4">
        {t('polls.candidates.title')}
      </Title>
      {best ? (
        <Text>{t('polls.recommendedLine', { time: label(best) })}</Text>
      ) : (
        <Text className={classes.muted}>{t('polls.noneEligible')}</Text>
      )}
      <Table.ScrollContainer minWidth={720}>
        <Table striped aria-label={t('polls.candidates.title')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t(poll.mode === 'trip' ? 'polls.candidates.trip' : 'polls.col.time')}</Table.Th>
              <Table.Th>{t('polls.col.points')}</Table.Th>
              <Table.Th>{t('polls.candidates.free')}</Table.Th>
              <Table.Th>{t('polls.candidates.maybe')}</Table.Th>
              <Table.Th>{t('polls.col.cannot')}</Table.Th>
              <Table.Th>{t('polls.col.notYet')}</Table.Th>
              {onSelect && <Table.Th>{t('polls.col.show')}</Table.Th>}
              {onPick && <Table.Th>{t('polls.col.pick')}</Table.Th>}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((c) => (
              <Table.Tr key={`${c.start}/${c.end}`} className={c.eligible ? undefined : classes.muted}>
                <Table.Td>
                  {c === best && (
                    <>
                      <IconStarFilled size={14} aria-hidden />{' '}
                      <Text span size="xs" fw={600}>
                        {t('polls.recommended')}
                      </Text>{' '}
                    </>
                  )}
                  <Text span size="sm">
                    {label(c)}
                  </Text>
                  {!c.eligible && (
                    <Text size="xs">
                      {c.requiredCannot.length
                        ? t('polls.whyRequired', { names: c.requiredCannot.map(name).join(', ') })
                        : t('polls.whyQuorum', { n: c.free.length + c.maybe.length, needed: c.needed })}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{c.points}</Table.Td>
                <Table.Td>{names(c.free)}</Table.Td>
                <Table.Td>{names(c.maybe)}</Table.Td>
                <Table.Td>{names(c.cannot)}</Table.Td>
                <Table.Td>{names(c.unknown)}</Table.Td>
                {onSelect && (
                  <Table.Td>
                    <Button
                      size="xs"
                      variant="default"
                      className={classes.touch}
                      aria-pressed={selected?.start === c.start && selected?.end === c.end}
                      onClick={(): void => onSelect(selected?.start === c.start && selected?.end === c.end ? null : c)}
                      aria-label={t('polls.views.showRow', { time: label(c) })}
                    >
                      {t('polls.col.show')}
                    </Button>
                  </Table.Td>
                )}
                {onPick && (
                  <Table.Td>
                    <Button
                      size="xs"
                      variant={c === best ? 'filled' : 'default'}
                      onClick={(): void => onPick(c)}
                      aria-label={t('polls.pickLabel', { time: label(c) })}
                    >
                      {t('polls.candidates.pick')}
                    </Button>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {!all && poll.candidates.length > FIRST && (
        <Button variant="subtle" onClick={(): void => setAll(true)}>
          {t('polls.candidates.more')}
        </Button>
      )}
    </>
  );
}
