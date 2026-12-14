import { Group, Loader, Stack, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { type ChangeEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FollowButton, QueryErrorAlert } from '@/components';
import { usePeopleSearch } from '@/hooks/people';
import classes from './PeopleSection.module.css';

/** Find a person by name or email, then follow them. The directory is not listed. */
export function FollowPanel(): JSX.Element {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [query] = useDebouncedValue(text.trim(), 200);
  const people = usePeopleSearch(query);
  const ready = query.length >= 2;
  const matches = ready ? (people.data ?? []) : [];
  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {t('follow.panelTitle')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('follow.panelHint')}
      </Text>
      <TextInput
        label={t('follow.panelSearch')}
        value={text}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => setText(e.currentTarget.value)}
        autoComplete="off"
      />
      {text.trim().length < 2 && <Text size="sm">{t('follow.panelNeedQuery')}</Text>}
      {ready && people.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {ready && people.error && (
        <QueryErrorAlert
          title={t('follow.panelTitle')}
          error={people.error}
          onRetry={(): void => void people.refetch()}
        />
      )}
      {ready && people.data && matches.length === 0 && <Text size="sm">{t('follow.panelNoMatch')}</Text>}
      {matches.length > 0 && (
        <Stack component="ul" gap={0} className={classes.list} aria-label={t('follow.panelTitle')}>
          {matches.map((p) => (
            <Group component="li" key={p.id} justify="space-between" wrap="nowrap" className={classes.item}>
              <Stack gap={0} miw={0}>
                <Text fw={600} truncate>
                  {p.name}
                </Text>
                <Text size="sm" c="dimmed" truncate>
                  {p.email}
                </Text>
              </Stack>
              <FollowButton person={p} />
            </Group>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
