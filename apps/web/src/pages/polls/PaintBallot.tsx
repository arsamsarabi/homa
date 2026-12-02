import { type Level, type PaintDef, paintCells } from '@homa/core/polls';
import { Button, Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { type JSX, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PaintMark } from '@/hooks/polls';
import type { GuestPoll, Poll } from '@/schemas';
import { marksOf, paintDefOf } from '@/services/polls';
import { useAnnouncer } from '@/stores';
import { PaintGrid, type PaintLevel } from './PaintGrid';

type Props = {
  poll: Poll | GuestPoll;
  /** Cells (ISO) busy in your calendar: they start as can't until you've answered. Members only. */
  busy?: readonly string[];
  saving: boolean;
  onSave: (marks: PaintMark[]) => Promise<void>;
};

const LEVELS: readonly PaintLevel[] = ['free', 'maybe', 'cannot', 'clear'];

/** Your answer to a trip or window poll: paint the days or half hours you're free, maybe or can't. */
export function PaintBallot({ poll, busy, saving, onSave }: Props): JSX.Element {
  const { t } = useTranslation();
  const announce = useAnnouncer((s) => s.announce);
  const def = useMemo((): PaintDef => paintDefOf(poll) as PaintDef, [poll]);
  const responded = poll.participants.find((x) => x.id === poll.me.participantId)?.responded ?? false;
  const start = (): Map<number, Level> =>
    responded
      ? marksOf(def, poll.marks.find((m) => m.participantId === poll.me.participantId)?.levels ?? '')
      : new Map((busy ?? []).map((iso): [number, Level] => [Date.parse(iso), 'cannot']));
  const [value, setValue] = useState(start);
  const [level, setLevel] = useState<PaintLevel>('free');
  const [dirty, setDirty] = useState(false);
  // Once the busy cells arrive, they start as can't (until you've changed something).
  useEffect(() => {
    if (!dirty) setValue(start());
  }, [busy, poll.id]);
  const busySet = useMemo((): Set<number> => new Set((busy ?? []).map(Date.parse)), [busy]);

  const pickLevel = (l: PaintLevel): void => {
    setLevel(l);
    announce(t('polls.paint.levelPicked', { level: t(`polls.paint.pick.${l}`) }), { toast: false });
  };
  const change = (next: Map<number, Level>): void => {
    setDirty(true);
    setValue(next);
  };
  const restFree = (): void => {
    const next = new Map(value);
    for (const c of paintCells(def)) if (!next.has(c.getTime())) next.set(c.getTime(), 'free');
    change(next);
  };
  const save = async (): Promise<void> => {
    try {
      await onSave([...value].map(([at, lv]): PaintMark => ({ at: new Date(at).toISOString(), level: lv })));
      setDirty(false);
      announce(t('polls.answerSaved'));
    } catch (err: unknown) {
      announce(t('polls.actionFailed', { message: err instanceof Error ? err.message : String(err) }), {
        kind: 'error',
      });
    }
  };

  return (
    <Stack>
      <Text size="sm">{t(`polls.paint.hint_${def.mode}`, { tz: def.tz })}</Text>
      <SegmentedControl
        aria-label={t('polls.paint.as')}
        value={level}
        data={LEVELS.map((l) => ({ value: l, label: t(`polls.paint.pick.${l}`) }))}
        onChange={(v: string): void => pickLevel(v as PaintLevel)}
      />
      <PaintGrid def={def} value={value} level={level} onChange={change} onLevel={pickLevel} busy={busySet} />
      <Group justify="space-between">
        <Group gap="xs">
          <Button variant="default" onClick={restFree}>
            {t('polls.paint.restFree')}
          </Button>
          <Button variant="subtle" color="gray" onClick={(): void => change(new Map())}>
            {t('polls.paint.clearAll')}
          </Button>
        </Group>
        <Button onClick={(): void => void save()} loading={saving} disabled={value.size === 0}>
          {t('polls.save')}
        </Button>
      </Group>
    </Stack>
  );
}
