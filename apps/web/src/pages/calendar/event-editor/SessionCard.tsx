import { Button, Group, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CompletionNote } from '@/components';
import { useRoutineMutations, useRoutines } from '@/hooks/routines';
import type { Occurrence, RunStatus } from '@/schemas';
import { useAnnouncer } from '@/stores';

type Run = NonNullable<Occurrence['routineRun']>;

/** On a routine session's card: which routine, a link to it, Done and Skip, the status, and a completion note. */
export function SessionCard({
  run,
  summary,
  completionNote,
}: {
  run: Run;
  summary: string;
  completionNote: string | null;
}): JSX.Element {
  const { t } = useTranslation();
  const name = useRoutines().data?.find((r) => r.id === run.routineId)?.title ?? summary;
  const { setRunStatus } = useRoutineMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [asking, setAsking] = useState(false);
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
  const showNote = asking || run.status === 'done' || Boolean(completionNote);
  return (
    <Stack gap="xs">
      <Group gap="xs" wrap="wrap">
        <Text size="xs" component="span">
          <Link to="/routines/$routineId" params={{ routineId: run.routineId }}>
            {t('routines.calendar.sessionOf', { name })}
          </Link>
          {' · '}
          {t(`routines.calendar.status.${run.status}`)}
        </Text>
        <Button
          size="compact-xs"
          variant={run.status === 'done' ? 'filled' : 'default'}
          aria-pressed={run.status === 'done'}
          onClick={(): void => toggle('done')}
        >
          {t('routines.sessions.done')}
        </Button>
        <Button
          size="compact-xs"
          variant={run.status === 'skipped' ? 'filled' : 'default'}
          color={run.status === 'skipped' ? 'gray' : undefined}
          aria-pressed={run.status === 'skipped'}
          onClick={(): void => toggle('skipped')}
        >
          {t('routines.sessions.skip')}
        </Button>
      </Group>
      {showNote && (
        <CompletionNote
          note={completionNote}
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
