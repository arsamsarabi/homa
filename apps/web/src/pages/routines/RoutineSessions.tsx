import { Badge, Button, Group, Loader, Modal, Stack, Text, Title } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CompletionNote, QueryErrorAlert } from '@/components';
import { useRoutineMutations, useRoutineRuns } from '@/hooks/routines';
import { useHomeZone } from '@/hooks/settings';
import type { RoutineRun, RunStatus } from '@/schemas';
import { formatWhen } from '@/services/reminders';
import { splitRuns } from '@/services/routines';
import { useAnnouncer } from '@/stores';
import classes from './Routines.module.css';

const DAY = 86_400_000;

function SessionRow({ run, onDelete }: { run: RoutineRun; onDelete: (run: RoutineRun) => void }): JSX.Element {
  const { t, i18n } = useTranslation();
  const tz = useHomeZone();
  const { setRunStatus } = useRoutineMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [asking, setAsking] = useState(false);
  const when = formatWhen(new Date(run.start), false, i18n.language, tz);
  // Pressing the status a session already has opens it again.
  const toggle = (status: Exclude<RunStatus, 'open'>): void => {
    const next: RunStatus = run.status === status ? 'open' : status;
    setRunStatus.mutate(
      { id: run.id, status: next },
      {
        onSuccess: (): void => {
          setAsking(next === 'done');
          announce(
            t(
              next === 'done'
                ? 'routines.sessions.markedDone'
                : next === 'skipped'
                  ? 'routines.sessions.markedSkipped'
                  : 'routines.sessions.markedOpen',
            ),
          );
        },
        onError: (e: Error): void => announce(t('routines.actionFailed', { message: e.message }), { kind: 'error' }),
      },
    );
  };
  const status =
    run.status === 'done'
      ? t('routines.sessions.statusDone')
      : run.status === 'skipped'
        ? t('routines.sessions.statusSkipped')
        : run.missed
          ? t('routines.sessions.statusMissed')
          : null;
  const showNote = asking || run.status === 'done' || Boolean(run.completionNote);
  return (
    <Stack component="li" gap={6} py={4}>
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs">
          <Text size="sm">{when}</Text>
          {status && (
            <Badge variant="light" color={run.status === 'done' ? 'green' : 'gray'}>
              {status}
            </Badge>
          )}
        </Group>
        <Group gap="xs">
          <Button
            size="xs"
            variant={run.status === 'done' ? 'filled' : 'default'}
            aria-pressed={run.status === 'done'}
            aria-label={t('routines.sessions.doneFor', { when })}
            className={classes.target}
            onClick={(): void => toggle('done')}
          >
            {t('routines.sessions.done')}
          </Button>
          <Button
            size="xs"
            variant={run.status === 'skipped' ? 'filled' : 'default'}
            color={run.status === 'skipped' ? 'gray' : undefined}
            aria-pressed={run.status === 'skipped'}
            aria-label={t('routines.sessions.skipFor', { when })}
            className={classes.target}
            onClick={(): void => toggle('skipped')}
          >
            {t('routines.sessions.skip')}
          </Button>
          {run.eventId && run.status === 'open' && (
            <Button
              size="xs"
              variant="subtle"
              color="red"
              aria-label={t('routines.sessions.deleteFor', { when })}
              className={classes.target}
              onClick={(): void => onDelete(run)}
            >
              <IconTrash size={16} aria-hidden />
            </Button>
          )}
        </Group>
      </Group>
      {showNote && (
        <CompletionNote
          note={run.completionNote}
          asking={asking || run.status === 'done'}
          saving={setRunStatus.isPending}
          onSave={(note: string | null): void =>
            setRunStatus.mutate(
              { id: run.id, completionNote: note },
              {
                onSuccess: (): void => announce(t(note ? 'completion.saved' : 'completion.cleared')),
                onError: (e: Error): void =>
                  announce(t('completion.failed', { message: e.message }), { kind: 'error' }),
              },
            )
          }
        />
      )}
    </Stack>
  );
}

function SessionList({
  title,
  empty,
  runs,
  onDelete,
}: {
  title: string;
  empty: string;
  runs: readonly RoutineRun[];
  onDelete: (run: RoutineRun) => void;
}): JSX.Element {
  return (
    <Stack component="section" aria-label={title} gap="xs">
      <Title order={2} size="h4">
        {title}
      </Title>
      {runs.length === 0 ? (
        <Text c="dimmed" size="sm">
          {empty}
        </Text>
      ) : (
        <ul className={classes.sessions}>
          {runs.map((r) => (
            <SessionRow key={r.id} run={r} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </Stack>
  );
}

/** The last 4 weeks of sessions and the next 2, each with Done and Skip; deleting one asks about a new time. */
export function RoutineSessions({ routineId }: { routineId: string }): JSX.Element {
  const { t } = useTranslation();
  // Fixed for the page's life so the query key is stable.
  const [range] = useState(() => {
    const now = Date.now();
    return {
      now: new Date(now),
      from: new Date(now - 28 * DAY).toISOString(),
      to: new Date(now + 15 * DAY).toISOString(),
    };
  });
  const runs = useRoutineRuns(routineId, range.from, range.to);
  const { removeRun } = useRoutineMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [deleting, setDeleting] = useState<RoutineRun>();

  const remove = (refill: boolean, run = deleting): void => {
    if (!run) return;
    removeRun.mutate(
      { id: run.id, refill },
      {
        onSuccess: (placed: boolean): void =>
          announce(
            t(
              !refill && run.status === 'done' && Date.parse(run.end) <= Date.now()
                ? 'calendar.announce.deleted'
                : !refill
                  ? 'routines.sessions.skipped'
                  : placed
                    ? 'routines.sessions.placed'
                    : 'routines.sessions.notPlaced',
            ),
          ),
        onError: (e: Error): void => announce(t('routines.actionFailed', { message: e.message }), { kind: 'error' }),
      },
    );
    setDeleting(undefined);
  };

  // A past session can't get another time: delete it without asking.
  const onDelete = (run: RoutineRun): void =>
    Date.parse(run.end) <= Date.now() ? remove(false, run) : setDeleting(run);

  if (runs.isPending) return <Loader size="sm" aria-label={t('common.loading')} />;
  if (runs.error)
    return (
      <QueryErrorAlert
        title={t('routines.sessions.loadFailed')}
        error={runs.error}
        onRetry={(): void => void runs.refetch()}
      />
    );
  const { upcoming, past } = splitRuns(runs.data, range.now);
  return (
    <>
      <SessionList
        title={t('routines.sessions.upcoming')}
        empty={t('routines.sessions.noUpcoming')}
        runs={upcoming}
        onDelete={onDelete}
      />
      <SessionList
        title={t('routines.sessions.past')}
        empty={t('routines.sessions.noPast')}
        runs={past}
        onDelete={onDelete}
      />
      <Modal
        opened={deleting !== undefined}
        onClose={(): void => setDeleting(undefined)}
        title={t('routines.sessions.askTitle')}
      >
        <Stack>
          <Text size="sm">{t('routines.sessions.askBody')}</Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={(): void => remove(false)}>
              {t('routines.sessions.justSkip')}
            </Button>
            <Button onClick={(): void => remove(true)} data-autofocus>
              {t('routines.sessions.refill')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
