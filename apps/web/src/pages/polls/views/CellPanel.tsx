import { Button, CloseButton, Drawer, Group, Paper, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { type JSX, type KeyboardEvent, useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { FinalizePick } from '@/hooks/polls';
import type { GuestPoll, Poll, PollCandidate } from '@/schemas';
import { candidateLabel, candidatesAt, type HeatCell, type PersonColor } from '@/services/polls';
import classes from './views.module.css';

export type CellPanelProps = {
  poll: Poll | GuestPoll;
  cell: HeatCell;
  /** The cell's date (and time), as its gridcell reads. */
  title: string;
  colors: Map<string, PersonColor>;
  selected: PollCandidate | null;
  onSelect: (c: PollCandidate | null) => void;
  onPick?: (pick: FinalizePick) => void;
  onClose: () => void;
};

const GROUPS = ['free', 'maybe', 'cannot', 'unknown'] as const;

/** Who can come in a calendar cell, the best candidates that include it and Pick: a side panel, a bottom sheet on phones. */
export function CellPanel(props: CellPanelProps): JSX.Element {
  const { poll, cell, title, colors, selected, onSelect, onPick, onClose } = props;
  const { t, i18n } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)');
  const id = useId();
  const name = (pid: string): string => {
    const p = poll.participants.find((x) => x.id === pid);
    return p ? p.name || p.email || '' : '';
  };
  const painted = poll.mode !== 'slots';
  const best = painted ? candidatesAt(poll as Poll, cell.at) : [];
  const same = (c: PollCandidate): boolean => selected?.start === c.start && selected?.end === c.end;

  const body = (
    <Stack gap="sm">
      {GROUPS.filter((g) => painted || g !== 'maybe').map((g) => (
        <div key={g}>
          <Text id={`${id}-${g}`} size="sm" fw={600}>
            {t(`polls.views.${g}`)}
          </Text>
          <ul className={classes.people} aria-labelledby={`${id}-${g}`}>
            {cell[g].length ? (
              cell[g].map((pid) => {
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
                    aria-pressed={same(c)}
                    onClick={(): void => onSelect(same(c) ? null : c)}
                  >
                    {label}
                  </Button>
                  {onPick && (
                    <Button
                      size="compact-sm"
                      variant="default"
                      aria-label={t('polls.pickLabel', { time: label })}
                      onClick={(): void => onPick({ start: c.start, nights: c.nights ?? undefined })}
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
          onClick={(): void => onPick({ slotId: cell.slotId as string })}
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
        closeButtonProps={{ 'aria-label': t('polls.views.close') }}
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
        <Text id={id} fw={600}>
          {title}
        </Text>
        <CloseButton aria-label={t('polls.views.close')} onClick={onClose} />
      </Group>
      {body}
    </Paper>
  );
}
