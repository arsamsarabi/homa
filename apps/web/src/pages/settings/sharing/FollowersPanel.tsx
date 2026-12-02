import { Alert, Button, Group, Loader, Modal, Stack, Text, Title } from '@mantine/core';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert } from '@/components';
import { useFollowers, useRemoveFollower } from '@/hooks/people';
import type { Follower } from '@/schemas';
import classes from '../people/PeopleSection.module.css';

/** Who follows you. Removing a follower also stops their feed link. */
export function FollowersPanel(): JSX.Element {
  const { t, i18n } = useTranslation();
  const followers = useFollowers();
  const remove = useRemoveFollower();
  const [target, setTarget] = useState<Follower>();
  const since = (f: Follower): string => new Date(f.createdAt).toLocaleDateString(i18n.language);
  const close = (): void => {
    setTarget(undefined);
    remove.reset();
  };
  const name = target?.person.name ?? '';

  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {t('sharing.followers.title')}
      </Title>
      {followers.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {followers.error && (
        <QueryErrorAlert
          title={t('sharing.followers.loadFailed')}
          error={followers.error}
          onRetry={(): void => void followers.refetch()}
        />
      )}
      {followers.data?.length === 0 && <Text size="sm">{t('sharing.followers.empty')}</Text>}
      <Stack component="ul" gap={0} className={classes.list} aria-label={t('sharing.followers.title')}>
        {followers.data?.map((f) => (
          <Group component="li" key={f.person.id} justify="space-between" wrap="nowrap" className={classes.item}>
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text fw={600} truncate>
                {f.person.name}
              </Text>
              <Group gap={6} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {t(`sharing.level.${f.level}`)}
                </Text>
                <Text size="xs" c="dimmed" aria-hidden>
                  ·
                </Text>
                <Text size="xs" c="dimmed">
                  {t('sharing.followers.since', { date: since(f) })}
                </Text>
              </Group>
            </Stack>
            <Button
              size="xs"
              variant="subtle"
              color="red"
              aria-label={t('sharing.followers.removeLabel', { name: f.person.name })}
              onClick={(): void => setTarget(f)}
            >
              {t('sharing.people.remove')}
            </Button>
          </Group>
        ))}
      </Stack>
      <Modal opened={target !== undefined} onClose={close} title={t('sharing.followers.confirmTitle', { name })}>
        <Stack>
          <Text size="sm">{t('sharing.followers.confirmBody')}</Text>
          {remove.error && (
            <Alert color="red" role="alert">
              {remove.error.message}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button
              color="red"
              loading={remove.isPending}
              onClick={(): void => target && remove.mutate(target.person.id, { onSuccess: close })}
            >
              {t('sharing.people.remove')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
