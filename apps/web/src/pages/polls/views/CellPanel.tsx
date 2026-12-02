import { Button, CloseButton, Drawer, Group, Paper, Stack, Text } from '@mantine/core';
import { useMediaQuery, useReducedMotion } from '@mantine/hooks';
import { type JSX, type KeyboardEvent, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { FinalizePick } from '@/hooks/polls';
import type { GuestPoll, Poll, PollCandidate } from '@/schemas';
import { candidateLabel, candidatesAt, type HeatCell, type PersonColor, type PollSelection } from '@/services/polls';
import { useAnnouncer } from '@/stores';
import classes from './views.module.css';

export type CellPanelProps = {
  poll: Poll | GuestPoll;
  cell: HeatCell;
  /** The cell's date (and time), as its gridcell reads. */
  title: string;
  colors: Map<string, PersonColor>;
  selected: PollSelection | null;
  onSelect: (c: PollSelection | null) => void;
  onPick?: (pick: FinalizePick) => void;
  onClose: () => void;
};

/** Who can come in a calendar cell, the best candidates that include it and Pick: a side panel, a bottom sheet on phones. */
export function CellPanel(props: CellPanelProps): JSX.Element {
  const { poll, cell, title, colors, selected, onSelect, onPick, onClose } = props;
  const { t, i18n } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', undefined, { getInitialValueInEffect: false });
  const still = useReducedMotion();
  const announce = useAnnouncer((s) => s.announce);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const name = (pid: string): string => {
    const p = poll.participants.find((x) => x.id === pid);
    return p ? p.name || p.email || '' : '';
  };
  const painted = poll.mode !== 'slots';
  const best = painted ? candidatesAt(poll as Poll, cell.at) : [];
  const same = (c: PollCandidate): boolean => selected?.start === c.start && selected?.end === c.end;
  // Slot polls: someone who answered but didn't rank this time hasn't left it unanswered.
  const responded = new Set(poll.participants.filter((p) => p.responded).map((p) => p.id));
  const groups: [string, string[]][] = painted
    ? [
        ['free', cell.free],
        ['maybe', cell.maybe],
        ['cannot', cell.cannot],
        ['unknown', cell.unknown],
      ]
    : [
        ['free', cell.free],
        ['cannot', cell.cannot],
        ['unpicked', cell.unknown.filter((x) => responded.has(x))],
        ['unknown', cell.unknown.filter((x) => !responded.has(x))],
      ];
  // A phone sheet closes first, so the finalize modal never stacks on it.
  const pick = (p: FinalizePick): void => {
    if (phone) onClose();
    onPick?.(p);
  };
  const summary = t('polls.views.canCome', {
    date: title,
    n: cell.free.length + cell.maybe.length,
    total: poll.participants.length,
  });

  // Only when a cell opens, not when its answers refresh.
  useEffect(() => {
    if (phone) return;
    heading.current?.focus();
    announce(summary, { toast: false });
  }, [cell.at, phone]);

  const body = (
    <Stack gap="sm">
      {groups.map(([g, ids]) => (
        <div key={g}>
          <Text id={`${id}-${g}`} size="sm" fw={600}>
            {t(`polls.views.${g}`)}
          </Text>
          <ul className={classes.people} aria-labelledby={`${id}-${g}`}>
            {ids.length ? (
              ids.map((pid) => {
                const c = colors.get(pid);
                return (
                  <li key={pid} className={classes[`swatch-${c?.color ?? 'blue'}`]}>
                    <span className={classes.swatch} aria-hidden />
                    <span className={classes.initials} aria-hidden>
                      {c?.initials}
                    </span>
                    {name(pid)}
                  </li>
                );
              })
            ) : (
              <li>–</li>
            )}
          </ul>
        </div>
      ))}
      {best.length > 0 && (
        <div>
          <Text size="sm" fw={600}>
            {t('polls.views.bestHere')}
          </Text>
          <Stack gap={4}>
            {best.map((c) => {
              const label = candidateLabel(poll, c, i18n.language);
              return (
                <Group key={`${c.start}/${c.end}`} gap="xs" wrap="nowrap">
                  <Button
                    variant={same(c) ? 'light' : 'subtle'}
                    size="compact-sm"
                    className={classes.touch}
                    aria-pressed={same(c)}
                    onClick={(): void => onSelect(same(c) ? null : c)}
                  >
                    {label}
                  </Button>
                  {onPick && (
                    <Button
                      size="compact-sm"
                      variant="default"
                      className={classes.touch}
                      aria-label={t('polls.pickLabel', { time: label })}
                      onClick={(): void => pick({ start: c.start, nights: c.nights ?? undefined })}
                    >
                      {t('polls.candidates.pick')}
                    </Button>
                  )}
                </Group>
              );
            })}
          </Stack>
        </div>
      )}
      {!painted && onPick && cell.slotId && (
        <Button
          variant="default"
          aria-label={t('polls.pickLabel', { time: title })}
          onClick={(): void => pick({ slotId: cell.slotId as string })}
        >
          {t('polls.candidates.pick')}
        </Button>
      )}
    </Stack>
  );

  if (phone)
    return (
      <Drawer
        opened
        position="bottom"
        onClose={onClose}
        title={title}
        closeButtonProps={{ 'aria-label': t('polls.views.close'), className: classes.touch }}
        transitionProps={still ? { duration: 0 } : undefined}
      >
        {body}
      </Drawer>
    );
  return (
    <Paper
      component="section"
      withBorder
      p="sm"
      className={classes.panel}
      aria-labelledby={id}
      onKeyDown={(e: KeyboardEvent<HTMLElement>): void => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <Group justify="space-between" wrap="nowrap" mb="xs">
        <Text component="h3" id={id} ref={heading} tabIndex={-1} fw={600} m={0}>
          {title}
        </Text>
        <CloseButton aria-label={t('polls.views.close')} className={classes.touch} onClick={onClose} />
      </Group>
      {body}
    </Paper>
  );
}
