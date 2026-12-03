import { Button, Group, NativeSelect, Stack, Text, TextInput, Title } from '@mantine/core';
import { type ChangeEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { isLate, NUDGE_MINUTES, type PlanBlock, rangeDays, wallParts } from '@/services/plan';
import { wallOf } from '@/services/zones';
import { useAnnouncer } from '@/stores';
import { usePlan } from './model';
import classes from './Plan.module.css';

const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** The keyboard path: each proposed block with Earlier, Later and its start time. */
export function ProposedList(): JSX.Element {
  const { t } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const blocks = [...m.proposal.blocks].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const when = (b: PlanBlock): string =>
    `${formats.weekdayLong.format(dayDate(wallParts(b.start, m.tz).day))}, ${formats.time.formatRange(
      wallOf(new Date(b.start), m.tz),
      wallOf(new Date(b.end), m.tz),
    )}`;
  return (
    <Stack gap="xs" component="section" aria-labelledby="plan-proposed">
      <Title order={3} size="h5" id="plan-proposed">
        {t('plan.proposed')}
      </Title>
      {blocks.length === 0 && <Text size="sm">{t('plan.noBlocks')}</Text>}
      <ul className={classes.blockList}>
        {blocks.map((b) => {
          const task = m.byId.get(b.taskId);
          if (!task) return null;
          const title = task.title;
          return (
            <li key={b.taskId} className={classes.row}>
              <Stack gap={0}>
                <Text size="sm" fw={500}>
                  <bdi>{title}</bdi>
                </Text>
                <Text size="xs" c="dimmed">
                  {when(b)}
                  {isLate(b, task.due) && <span className={classes.mark}> · {t('plan.late')}</span>}
                  {m.proposal.clashes.has(b.taskId) && <span className={classes.mark}> · {t('plan.clash')}</span>}
                </Text>
              </Stack>
              <Group gap={4} wrap="nowrap">
                <Button
                  size="xs"
                  variant="default"
                  className={classes.target}
                  aria-label={t('plan.moveEarlier', { title })}
                  onClick={(): void => m.proposal.moveBy(b.taskId, -NUDGE_MINUTES)}
                >
                  {t('plan.earlier')}
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  className={classes.target}
                  aria-label={t('plan.moveLater', { title })}
                  onClick={(): void => m.proposal.moveBy(b.taskId, NUDGE_MINUTES)}
                >
                  {t('plan.later')}
                </Button>
                <TextInput
                  type="time"
                  size="xs"
                  step={900}
                  aria-label={t('plan.startOf', { title })}
                  value={wallParts(b.start, m.tz).time}
                  onChange={(e: ChangeEvent<HTMLInputElement>): void =>
                    m.proposal.placeAt(b.taskId, e.currentTarget.value)
                  }
                />
              </Group>
            </li>
          );
        })}
      </ul>
    </Stack>
  );
}

/** Choose a day and a time for a task by hand. */
function PlaceForm({ taskId, title, onDone }: { taskId: string; title: string; onDone: () => void }): JSX.Element {
  const { t } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const announce = useAnnouncer((s) => s.announce);
  const days = rangeDays(m.range);
  const [day, setDay] = useState(days[0] ?? m.range.from);
  const [time, setTime] = useState('09:00');
  return (
    <Group align="flex-end" gap="xs">
      <NativeSelect
        size="xs"
        label={t('plan.day')}
        value={day}
        onChange={(e: ChangeEvent<HTMLSelectElement>): void => setDay(e.currentTarget.value)}
        data={days.map((d) => ({ value: d, label: formats.weekdayLong.format(dayDate(d)) }))}
      />
      <TextInput
        size="xs"
        type="time"
        step={900}
        label={t('plan.time')}
        value={time}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => setTime(e.currentTarget.value)}
      />
      <Button
        size="xs"
        className={classes.target}
        disabled={!time}
        onClick={(): void => {
          m.proposal.placeAt(taskId, time, day);
          announce(t('plan.placed', { title }), { toast: false });
          onDone();
        }}
      >
        {t('plan.place')}
      </Button>
    </Group>
  );
}

/** Tasks that didn't fit, and ones placed after they're due: Place manually or Drop from plan. */
export function NeedsTimeList(): JSX.Element | null {
  const { t } = useTranslation();
  const m = usePlan();
  const [placing, setPlacing] = useState<string | null>(null);
  const late = m.proposal.blocks.filter((b) => isLate(b, m.byId.get(b.taskId)?.due ?? null));
  const items = [
    ...m.proposal.unplaced.map((u) => ({ taskId: u.taskId, reason: t(`plan.reasons.${u.reason}`) })),
    ...late.map((b) => ({ taskId: b.taskId, reason: t('plan.reasons.late') })),
  ];
  if (items.length === 0) return null;
  return (
    <Stack gap="xs" component="section" aria-labelledby="plan-needs-time">
      <Title order={3} size="h5" id="plan-needs-time">
        {t('plan.needsTime')}
      </Title>
      <ul className={classes.blockList}>
        {items.map(({ taskId, reason }) => {
          const title = m.byId.get(taskId)?.title ?? '';
          return (
            <li key={taskId} className={classes.row}>
              <Stack gap={0}>
                <Text size="sm" fw={500}>
                  <bdi>{title}</bdi>
                </Text>
                <Text size="xs" c="dimmed">
                  {reason}
                </Text>
              </Stack>
              <Group gap={4}>
                <Button
                  size="xs"
                  variant="default"
                  className={classes.target}
                  aria-label={t('plan.placeManuallyFor', { title })}
                  aria-expanded={placing === taskId}
                  onClick={(): void => setPlacing(placing === taskId ? null : taskId)}
                >
                  {t('plan.placeManually')}
                </Button>
                <Button
                  size="xs"
                  variant="subtle"
                  className={classes.target}
                  aria-label={t('plan.dropFor', { title })}
                  onClick={(): void => m.proposal.drop(taskId)}
                >
                  {t('plan.drop')}
                </Button>
              </Group>
              {placing === taskId && <PlaceForm taskId={taskId} title={title} onDone={(): void => setPlacing(null)} />}
            </li>
          );
        })}
      </ul>
    </Stack>
  );
}
