import { Button, Group, Loader, NativeSelect, Stack, Text, Title } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { type ChangeEvent, type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert } from '@/components';
import { usePeople, usePersonGrantMutations, usePersonGrants } from '@/hooks/people';
import { useSession } from '@/hooks/session';
import { PERSON_LEVELS, type PersonLevel } from '@/schemas';
import classes from '../people/PeopleSection.module.css';

/** One level per person, covering all your calendars. A grant on a single calendar overrides it. */
export function PersonLevelsPanel(): JSX.Element {
  const { t } = useTranslation();
  const grants = usePersonGrants();
  const people = usePeople();
  const selfId = useSession().data?.user.id;
  const { set, remove } = usePersonGrantMutations();
  const [personId, setPersonId] = useState('');
  const [level, setLevel] = useState<PersonLevel>('freebusy');
  const levelData = PERSON_LEVELS.map((l: PersonLevel) => ({ value: l, label: t(`sharing.level.${l}`) }));

  const candidates = useMemo(() => {
    const listed = new Set((grants.data ?? []).map((g) => g.person.id));
    return (people.data ?? []).filter((p) => p.id !== selfId && !listed.has(p.id));
  }, [people.data, grants.data, selfId]);

  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {t('sharing.people.title')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('sharing.people.hint')}
      </Text>
      {grants.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {grants.error && (
        <QueryErrorAlert
          title={t('sharing.people.loadFailed')}
          error={grants.error}
          onRetry={(): void => void grants.refetch()}
        />
      )}
      {grants.data?.length === 0 && <Text size="sm">{t('sharing.people.empty')}</Text>}
      <Stack component="ul" gap={0} className={classes.list} aria-label={t('sharing.people.title')}>
        {grants.data?.map((g) => (
          <Group component="li" key={g.person.id} justify="space-between" wrap="nowrap" className={classes.item}>
            <Text fw={600} truncate>
              {g.person.name}
            </Text>
            <Group gap="xs" wrap="nowrap">
              <NativeSelect
                aria-label={t('sharing.people.levelFor', { name: g.person.name })}
                data={levelData}
                value={g.level}
                onChange={(e: ChangeEvent<HTMLSelectElement>): void =>
                  set.mutate({ personId: g.person.id, level: e.currentTarget.value as PersonLevel })
                }
              />
              <Button
                size="xs"
                variant="subtle"
                color="red"
                leftSection={<IconTrash size={14} aria-hidden />}
                aria-label={t('sharing.people.removeLabel', { name: g.person.name })}
                onClick={(): void => remove.mutate(g.person.id)}
              >
                {t('sharing.people.remove')}
              </Button>
            </Group>
          </Group>
        ))}
      </Stack>
      {(set.error || remove.error) && (
        <Text size="sm" c="red" role="alert">
          {t('sharing.saveFailed', { message: (set.error ?? remove.error)?.message })}
        </Text>
      )}
      <Group align="flex-end" gap="xs">
        <NativeSelect
          label={t('sharing.people.add')}
          data={[
            { value: '', label: t('sharing.chooseTarget') },
            ...candidates.map((p) => ({ value: p.id, label: p.name })),
          ]}
          value={personId}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => setPersonId(e.currentTarget.value)}
        />
        <NativeSelect
          aria-label={t('sharing.people.levelForNew')}
          data={levelData}
          value={level}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => setLevel(e.currentTarget.value as PersonLevel)}
        />
        <Button
          disabled={!personId}
          loading={set.isPending}
          onClick={(): void => set.mutate({ personId, level }, { onSuccess: (): void => setPersonId('') })}
        >
          {t('sharing.people.addButton')}
        </Button>
      </Group>
    </Stack>
  );
}
