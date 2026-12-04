import { Chip, Container, Group, Loader, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { PageBreadcrumbs, QueryErrorAlert } from '@/components';
import { SEARCH_MIN_LENGTH, useHitWhen, useOpenSearchHit, useSearchResults } from '@/hooks/search';
import { SEARCH_TYPES, type SearchHit } from '@/schemas';
import classes from './SearchPage.module.css';
import { useSearchPage } from './useSearchPage';

const TYPE_LABEL = { event: 'search.events', task: 'search.tasks', routine: 'search.routines' } as const;

function HitRow({ hit }: { hit: SearchHit }): JSX.Element {
  const { t } = useTranslation();
  const open = useOpenSearchHit();
  const when = useHitWhen()(hit);
  return (
    <li>
      <UnstyledButton className={classes.hit} onClick={(): void => open(hit)}>
        <Text fw={500}>
          <bdi>{hit.title}</bdi>
        </Text>
        <Text size="sm" c="dimmed">
          {[t(TYPE_LABEL[hit.type]), when, hit.type === 'task' && hit.done ? t('search.done') : undefined]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {hit.snippet && (
          <Text size="sm" lineClamp={2}>
            <bdi>{hit.snippet}</bdi>
          </Text>
        )}
      </UnstyledButton>
    </li>
  );
}

/** Search: your events, tasks and routines (and event titles on calendars shared with you), filtered by type. */
export function SearchPage(): JSX.Element {
  const { t } = useTranslation();
  const page = useSearchPage();
  const results = useSearchResults(page.q, page.types);
  const short = page.q.trim().length < SEARCH_MIN_LENGTH;
  const hits = results.data ?? [];

  return (
    <Container size="md" py="xl">
      <Stack>
        <PageBreadcrumbs trail={[{ label: t('search.title') }]} />
        <Title order={1}>{t('search.title')}</Title>
        <TextInput
          aria-label={t('search.label')}
          placeholder={t('search.label')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={page.text}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => page.setText(e.currentTarget.value)}
          maxLength={200}
          autoFocus
        />
        <Group gap="xs" role="group" aria-label={t('search.types')}>
          <Chip.Group multiple value={page.types} onChange={page.setTypes}>
            {SEARCH_TYPES.map((type) => (
              <Chip key={type} value={type} size="sm">
                {t(`search.${type}`)}
              </Chip>
            ))}
          </Chip.Group>
        </Group>
        {short ? (
          <Text c="dimmed">{t('search.prompt')}</Text>
        ) : results.isPending ? (
          <Loader size="sm" aria-label={t('search.searching')} />
        ) : results.error ? (
          <QueryErrorAlert
            title={t('search.failed')}
            error={results.error}
            onRetry={(): void => void results.refetch()}
          />
        ) : hits.length === 0 ? (
          <Text c="dimmed">{t('search.empty', { q: page.q.trim() })}</Text>
        ) : (
          <ul className={classes.list} aria-label={t('search.title')} aria-busy={results.isFetching}>
            {hits.map((hit) => (
              <HitRow key={`${hit.type}:${hit.id}`} hit={hit} />
            ))}
          </ul>
        )}
      </Stack>
    </Container>
  );
}
