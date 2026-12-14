import { Alert, Badge, Button, ColorSwatch, Container, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useNavigate, useParams } from '@tanstack/react-router';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { PageBreadcrumbs, QueryErrorAlert } from '@/components';
import { usePeople } from '@/hooks/people';
import { useRoutine, useRoutineMutations } from '@/hooks/routines';
import { useHomeZone } from '@/hooks/settings';
import type { Routine } from '@/schemas';
import { travelDuration } from '@/services/event-form';
import { displayDataColor } from '@/services/palettes';
import { formatWhen } from '@/services/reminders';
import { useAnnouncer } from '@/stores';
import { ConfirmModal } from './ConfirmModal';
import { RoutineDrawer } from './RoutineDrawer';
import { RoutineSessions } from './RoutineSessions';
import { RoutineStats } from './RoutineStats';

/** One routine: its stats and chart, its sessions, and Edit, Pause, Archive, Re-place and Delete. */
export function RoutinePage(): JSX.Element {
  const { t } = useTranslation();
  const { routineId } = useParams({ from: '/_app/routines/$routineId' });
  const routine = useRoutine(routineId);
  const missing = routine.error instanceof ApiError && routine.error.status === 404;
  return (
    <Container size="lg" py="xl">
      <Stack>
        <PageBreadcrumbs
          trail={[{ label: t('routines.title'), href: '/routines' }, { label: routine.data?.title ?? '' }]}
        />
        {routine.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
        {missing && <Alert color="yellow">{t('routines.notFound')}</Alert>}
        {routine.error && !missing && (
          <QueryErrorAlert
            title={t('routines.loadFailed')}
            error={routine.error}
            onRetry={(): void => void routine.refetch()}
          />
        )}
        {routine.data && <RoutineDetails routine={routine.data} />}
      </Stack>
    </Container>
  );
}

function RoutineDetails({ routine: r }: { routine: Routine }): JSX.Element {
  const { t, i18n } = useTranslation();
  const tz = useHomeZone();
  const navigate = useNavigate();
  const people = usePeople();
  const m = useRoutineMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<'replace' | 'delete'>();
  const fail = (e: Error): void => announce(t('routines.actionFailed', { message: e.message }), { kind: 'error' });
  const say = (key: string) => (): void => announce(t(key, { title: r.title }));
  const names = r.participants.map((id) => people.data?.find((p) => p.id === id)?.name ?? id);
  const summary = [
    travelDuration(r.durationMinutes, i18n.language),
    t(`routines.times.${r.timeOfDay}`),
    names.length ? new Intl.ListFormat(i18n.language).format(names) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Group gap="xs" wrap="nowrap">
            <ColorSwatch color={displayDataColor(r.color)} size={16} aria-hidden />
            <Title order={1}>
              <bdi>{r.title}</bdi>
            </Title>
            {(r.archivedAt || r.pausedAt) && (
              <Badge variant="light" color="gray">
                {r.archivedAt ? t('routines.archived') : t('routines.paused')}
              </Badge>
            )}
          </Group>
          <Text c="dimmed" size="sm">
            {summary}
          </Text>
          {r.nextRun && (
            <Text size="sm">
              {t('routines.next', { when: formatWhen(new Date(r.nextRun.start), false, i18n.language, tz) })}
            </Text>
          )}
          {r.unplacedThisWeek > 0 && (
            <Text size="sm" c="orange.9">
              {t('routines.unplaced', { count: r.unplacedThisWeek })}
            </Text>
          )}
        </Stack>
      </Group>
      {r.notes && <Text style={{ whiteSpace: 'pre-wrap' }}>{r.notes}</Text>}

      <Group gap="xs">
        <Button variant="default" onClick={(): void => setEditing(true)}>
          {t('routines.edit')}
        </Button>
        <Button
          variant="default"
          onClick={(): void =>
            m.update.mutate(
              { id: r.id, paused: !r.pausedAt },
              { onSuccess: say(r.pausedAt ? 'routines.resumed' : 'routines.pausedNow'), onError: fail },
            )
          }
        >
          {r.pausedAt ? t('routines.resume') : t('routines.pause')}
        </Button>
        <Button
          variant="default"
          onClick={(): void =>
            m.update.mutate(
              { id: r.id, archived: !r.archivedAt },
              { onSuccess: say(r.archivedAt ? 'routines.unarchived' : 'routines.archivedNow'), onError: fail },
            )
          }
        >
          {r.archivedAt ? t('routines.unarchive') : t('routines.archive')}
        </Button>
        <Button variant="default" onClick={(): void => setConfirming('replace')}>
          {t('routines.replace')}
        </Button>
        <Button variant="light" color="red" onClick={(): void => setConfirming('delete')}>
          {t('routines.delete')}
        </Button>
      </Group>

      <RoutineStats routine={r} />
      <RoutineSessions routineId={r.id} />

      <RoutineDrawer
        opened={editing}
        routine={r}
        onClose={(): void => setEditing(false)}
        onSaved={(): void => setEditing(false)}
      />
      <ConfirmModal
        opened={confirming === 'replace'}
        title={t('routines.replaceTitle')}
        body={t('routines.replaceBody')}
        confirmLabel={t('routines.replaceConfirm')}
        onClose={(): void => setConfirming(undefined)}
        onConfirm={(): void => {
          setConfirming(undefined);
          m.replace.mutate(r.id, { onSuccess: say('routines.replaced'), onError: fail });
        }}
      />
      <ConfirmModal
        opened={confirming === 'delete'}
        title={t('routines.deleteTitle', { title: r.title })}
        body={t('routines.deleteBody')}
        confirmLabel={t('routines.deleteConfirm')}
        danger
        onClose={(): void => setConfirming(undefined)}
        onConfirm={(): void => {
          setConfirming(undefined);
          m.remove.mutate(r.id, {
            onSuccess: (): void => {
              say('routines.deleted')();
              void navigate({ to: '/routines' });
            },
            onError: fail,
          });
        }}
      />
    </Stack>
  );
}
