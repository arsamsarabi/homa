import { Alert, Button, Checkbox, Group, Stack, Text } from '@mantine/core';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { TriggerProps } from '@/components/amount-picker';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { useProjects } from '@/hooks/tasks';
import { EstimatePicker } from '@/pages/tasks/EstimatePicker';
import type { PlanCandidate } from '@/schemas';
import { travelDuration } from '@/services/event-form';
import { minutesOf, PLAN_MAX_TASKS } from '@/services/plan';
import { wallOf } from '@/services/zones';
import { usePlan } from './model';
import classes from './Plan.module.css';

function TaskRow({ task, projectName }: { task: PlanCandidate; projectName: string | undefined }): JSX.Element {
  const { t, i18n } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const ticked = m.ticked.has(task.id);
  const estimate = m.estimateOf(task.id);
  const time = travelDuration(minutesOf(estimate), i18n.language);
  const shown = estimate === null ? t('plan.defaultEstimate', { time }) : time;
  const when = (iso: string): string => formats.shortDayMonth.format(wallOf(new Date(iso), m.tz));
  return (
    <li className={classes.row}>
      <Stack gap={2}>
        <Checkbox
          label={<bdi>{task.title}</bdi>}
          checked={ticked}
          disabled={!ticked && m.ticked.size >= PLAN_MAX_TASKS}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => m.toggle(task.id, e.currentTarget.checked)}
          classNames={{ input: classes.target }}
        />
        <Group gap="xs" ps={28}>
          {task.overdue && (
            <Text size="xs" fw={600} c="red">
              {t('tasks.overdue')}
            </Text>
          )}
          {task.due && (
            <Text size="xs" c="dimmed">
              {t('plan.dueOn', { when: when(task.due) })}
            </Text>
          )}
          {projectName && (
            <Text size="xs" c="dimmed">
              <bdi>{projectName}</bdi>
            </Text>
          )}
          {task.blocked && (
            <Text size="xs" c="dimmed">
              {t('tasks.blocked', { when: when(task.blocked.start) })}
            </Text>
          )}
        </Group>
      </Stack>
      <EstimatePicker
        value={estimate}
        onChange={(v: number | null): void => m.setEstimate(task.id, v)}
        trigger={(props: TriggerProps): JSX.Element => (
          <Button
            size="xs"
            variant="default"
            className={classes.target}
            aria-label={t('plan.estimateFor', { title: task.title, time: shown })}
            {...props}
          >
            {shown}
          </Button>
        )}
      />
    </li>
  );
}

/** Step 2: tick the tasks to plan and set their estimates, against the free time in the range. */
export function TasksStep(): JSX.Element {
  const { t, i18n } = useTranslation();
  const m = usePlan();
  const projects = useProjects();
  const projectName = (id: string | null): string | undefined => projects.data?.find((p) => p.id === id)?.name;
  const words = (minutes: number): string => travelDuration(minutes, i18n.language);
  if (m.candidates.length === 0) return <Text>{t('plan.noTasks')}</Text>;
  return (
    <Stack gap="md">
      <div aria-live="polite">
        <Text fw={500}>
          {t('plan.fit', { count: m.ticked.size, time: words(m.tickedMinutes) })}
          {' · '}
          {m.freeMinutes > 0 ? t('plan.free', { time: words(m.freeMinutes) }) : t('plan.noFree')}
        </Text>
        {m.tickedMinutes > m.freeMinutes && (
          <Text size="sm" c="dimmed">
            {t('plan.overfull')}
          </Text>
        )}
      </div>
      <Group gap="xs">
        <Button size="xs" variant="default" className={classes.target} onClick={(): void => m.tickAll(true)}>
          {t('plan.selectAll')}
        </Button>
        <Button size="xs" variant="default" className={classes.target} onClick={(): void => m.tickAll(false)}>
          {t('plan.selectNone')}
        </Button>
      </Group>
      {m.ticked.size >= PLAN_MAX_TASKS && <Alert color="yellow">{t('plan.maxTasks')}</Alert>}
      <ul className={classes.taskList}>
        {m.candidates.map((c) => (
          <TaskRow key={c.id} task={c} projectName={projectName(c.projectId)} />
        ))}
      </ul>
    </Stack>
  );
}
