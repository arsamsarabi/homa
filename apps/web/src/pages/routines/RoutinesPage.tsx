import { Button, Container, Group, Loader, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageBreadcrumbs, QueryErrorAlert } from '@/components';
import { useRoutines } from '@/hooks/routines';
import { ROUTINE_FILTERS, type RoutineFilter } from '@/schemas';
import { routinesIn } from '@/services/routines';
import { RoutineDrawer } from './RoutineDrawer';
import { RoutineRow } from './RoutineRow';
import classes from './Routines.module.css';

/** Routines: this week's progress, streak and next session for each, filtered by Active, Paused or Archived. */
export function RoutinesPage(): JSX.Element {
  const { t } = useTranslation();
  const filter = useSearch({ from: '/_app/routines/' }).filter ?? 'active';
  const navigate = useNavigate();
  const routines = useRoutines();
  const [creating, setCreating] = useState(false);
  const shown = routines.data ? routinesIn(routines.data, filter) : [];
  const pick = (next: string): void => {
    const found = ROUTINE_FILTERS.find((x) => x === next);
    if (found) void navigate({ to: '/routines', search: { filter: found }, replace: true });
  };
  const newButton = (
    <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={(): void => setCreating(true)}>
      {t('routines.new')}
    </Button>
  );

  return (
    <Container size="lg" py="xl">
      <Stack>
        <PageBreadcrumbs trail={[{ label: t('routines.title') }]} />
        <Group justify="space-between">
          <Title order={1}>{t('routines.title')}</Title>
          {newButton}
        </Group>
        <SegmentedControl
          aria-label={t('routines.show')}
          value={filter}
          onChange={pick}
          data={ROUTINE_FILTERS.map((x: RoutineFilter) => ({ value: x, label: t(`routines.filters.${x}`) }))}
          className={classes.filter}
        />
        {routines.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
        {routines.error && (
          <QueryErrorAlert
            title={t('routines.loadFailed')}
            error={routines.error}
            onRetry={(): void => void routines.refetch()}
          />
        )}
        {routines.isSuccess && shown.length === 0 && (
          <Stack align="flex-start" gap="xs">
            <Text>{t(`routines.empty.${filter}`)}</Text>
            {filter === 'active' && newButton}
          </Stack>
        )}
        {shown.length > 0 && (
          <Stack component="ul" gap="sm" className={classes.list} aria-label={t(`routines.filters.${filter}`)}>
            {shown.map((r) => (
              <li key={r.id}>
                <RoutineRow routine={r} />
              </li>
            ))}
          </Stack>
        )}
      </Stack>
      <RoutineDrawer
        opened={creating}
        onClose={(): void => setCreating(false)}
        onSaved={(id: string): void => {
          setCreating(false);
          void navigate({ to: '/routines/$routineId', params: { routineId: id } });
        }}
      />
    </Container>
  );
}
