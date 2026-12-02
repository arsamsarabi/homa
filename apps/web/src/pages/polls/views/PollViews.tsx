import { Stack, Tabs, Text } from '@mantine/core';
import { useNavigate } from '@tanstack/react-router';
import { type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FinalizePick } from '@/hooks/polls';
import { CandidateResults } from '@/pages/polls/CandidateResults';
import { PollResults } from '@/pages/polls/PollResults';
import { type GuestPoll, POLL_VIEWS, type Poll, type PollCandidate, type PollView } from '@/schemas';
import { candidateLabel, personColors } from '@/services/polls';
import { useAnnouncer } from '@/stores';
import { CalendarView } from './CalendarView';
import { PersonLegend } from './PersonLegend';
import classes from './views.module.css';

export type PollViewsProps = {
  poll: Poll | GuestPoll;
  tz: string;
  /** The open tab, from the route's `view` search param. */
  view: PollView;
  /** Guests see the same views, without picking. */
  guest: boolean;
  /** Set when the organizer can finalize: opens the finalize modal on this pick. */
  onPick?: (pick: FinalizePick) => void;
};

/** Best times, Calendar and People, with a legend of people under the tabs. */
export function PollViews({ poll, tz, view, guest, onPick }: PollViewsProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const announce = useAnnouncer((s) => s.announce);
  const navigate = useNavigate();
  const colors = useMemo(() => personColors(poll as Poll), [poll]);
  const [pinned, setPinned] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const highlight = hover ?? pinned;
  // The candidate outlined in Calendar and People.
  const [selected, setSelected] = useState<PollCandidate | null>(null);
  const select = (c: PollCandidate | null): void => {
    setSelected(c);
    announce(
      c ? t('polls.views.showing', { time: candidateLabel(poll, c, i18n.language) }) : t('polls.views.cleared'),
      {
        toast: false,
      },
    );
  };
  const pick = (next: PollView): void =>
    void navigate({ to: '.', search: (prev: object) => ({ ...prev, view: next }), replace: true });
  return (
    <Tabs
      value={view}
      onChange={(next: string | null): void => {
        const found = POLL_VIEWS.find((x) => x === next);
        if (found) pick(found);
      }}
      keepMounted={false}
    >
      <Tabs.List mb="sm">
        {POLL_VIEWS.map((x) => (
          <Tabs.Tab key={x} value={x}>
            {t(`polls.views.${x}`)}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {view !== 'best' && (
        <PersonLegend poll={poll as Poll} colors={colors} pinned={pinned} onPin={setPinned} onHover={setHover} />
      )}
      <Tabs.Panel value="best">
        {poll.mode === 'slots' ? (
          <PollResults poll={poll} tz={tz} onPick={onPick ? (slotId: string): void => onPick({ slotId }) : undefined} />
        ) : (
          <CandidateResults
            poll={poll}
            onPick={
              onPick ? (c: PollCandidate): void => onPick({ start: c.start, nights: c.nights ?? undefined }) : undefined
            }
          />
        )}
      </Tabs.Panel>
      <Tabs.Panel value="calendar" pt="sm">
        <CalendarView
          poll={poll}
          tz={tz}
          guest={guest}
          colors={colors}
          highlight={highlight}
          selected={selected}
          onSelect={select}
          onPick={onPick}
        />
      </Tabs.Panel>
      <Tabs.Panel value="people" pt="sm">
        <Stack
          className={classes.placeholder}
          data-guest={guest}
          data-highlight={highlight ?? ''}
          data-selected={selected?.start ?? ''}
        >
          <Text c="dimmed">{t('polls.views.people')}</Text>
        </Stack>
      </Tabs.Panel>
    </Tabs>
  );
}
