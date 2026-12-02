import { Group, Loader, Stack, Text, Title } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { FollowButton, QueryErrorAlert } from '@/components';
import { usePeople } from '@/hooks/people';
import { useSession } from '@/hooks/session';
import classes from './PeopleSection.module.css';

/** Everyone else on this Homa, each with a Follow button. */
export function FollowPanel(): JSX.Element {
  const { t } = useTranslation();
  const people = usePeople();
  const me = useSession().data?.user.id;
  const others = (people.data ?? []).filter((p) => p.id !== me);
  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {t('follow.panelTitle')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('follow.panelHint')}
      </Text>
      {people.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {people.error && (
        <QueryErrorAlert
          title={t('follow.panelTitle')}
          error={people.error}
          onRetry={(): void => void people.refetch()}
        />
      )}
      {people.data && others.length === 0 && <Text size="sm">{t('follow.panelEmpty')}</Text>}
      <Stack component="ul" gap={0} className={classes.list} aria-label={t('follow.panelTitle')}>
        {others.map((p) => (
          <Group component="li" key={p.id} justify="space-between" wrap="nowrap" className={classes.item}>
            <Text fw={600} truncate>
              {p.name}
            </Text>
            <FollowButton person={p} />
          </Group>
        ))}
      </Stack>
    </Stack>
  );
}
