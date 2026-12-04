import { ActionIcon, Alert, Group, MultiSelect, Stack, Switch, Text } from '@mantine/core';
import { IconMail, IconX } from '@tabler/icons-react';
import { type ChangeEvent, type Dispatch, type JSX, type SetStateAction, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { useCircles, usePeople } from '@/hooks/people';
import type { PollPerson } from '@/hooks/polls';
import { useChannels } from '@/hooks/reminders';
import type { Poll } from '@/schemas';
import { GuestLinks } from './PollLinks';

/** Someone besides you: a member, or a guest (`id` once saved; a new one has only an email). */
export type Chosen =
  | { kind: 'member'; userId: string; required: boolean }
  | { kind: 'guest'; id?: string; email: string | null; name: string; required: boolean };

const keyOf = (x: Chosen): string => (x.kind === 'member' ? x.userId : (x.id ?? `email:${x.email}`));

export const toPerson = (x: Chosen): PollPerson =>
  x.kind === 'member'
    ? { userId: x.userId, required: x.required }
    : x.id
      ? { guestId: x.id, required: x.required }
      : { email: x.email ?? '', required: x.required };

/** Everyone in `poll` but the organizer. */
export const chosenFrom = (poll: Poll | undefined): Chosen[] =>
  poll?.participants.flatMap((x): Chosen[] =>
    x.guest
      ? [{ kind: 'guest', id: x.id, email: x.email, name: x.name, required: x.required }]
      : x.userId && x.userId !== poll.organizer.id
        ? [{ kind: 'member', userId: x.userId, required: x.required }]
        : [],
  ) ?? [];

export type PollPeopleProps = {
  poll?: Poll;
  chosen: readonly Chosen[];
  setChosen: Dispatch<SetStateAction<Chosen[]>>;
  /** A saved guest was taken off the list. */
  onRemoveGuest: (id: string) => void;
  dirty: () => void;
};

/** The people search (members, circles, or an email to invite as a guest) and the list of who's in. */
export function PollPeople({ poll, chosen, setChosen, onRemoveGuest, dirty }: PollPeopleProps): JSX.Element {
  const { t } = useTranslation();
  const people = usePeople();
  const circles = useCircles();
  const channels = useChannels();
  const [search, setSearch] = useState('');

  const nameOf = (userId: string): string =>
    people.data?.find((p) => p.id === userId)?.name ??
    poll?.participants.find((x) => x.userId === userId)?.name ??
    userId;
  const isGuest =
    (email: string): ((x: Chosen) => boolean) =>
    (x: Chosen): boolean =>
      x.kind === 'guest' && x.email?.toLowerCase() === email.toLowerCase();
  const addPeople = (ids: readonly string[]): void => {
    dirty();
    setChosen((was) => [
      ...was,
      ...[...new Set(ids)]
        .filter((id) => !was.some((x) => x.kind === 'member' && x.userId === id))
        .map((userId): Chosen => ({ kind: 'member', userId, required: false })),
    ]);
  };
  const addGuest = (email: string): void => {
    dirty();
    setChosen((was) =>
      was.some(isGuest(email))
        ? was
        : [...was, { kind: 'guest', email, name: email.split('@')[0] ?? email, required: false }],
    );
  };

  const typed = search.trim();
  const invite =
    z.email().safeParse(typed).success &&
    !people.data?.some((p) => p.email.toLowerCase() === typed.toLowerCase()) &&
    !chosen.some(isGuest(typed));
  const options = [
    ...(circles.data ?? [])
      .filter((c) => c.memberIds.length)
      .map((c) => ({ value: `circle:${c.id}`, label: t('polls.circle', { name: c.name, count: c.memberIds.length }) })),
    ...(people.data ?? [])
      .filter((p) => !chosen.some((x) => x.kind === 'member' && x.userId === p.id))
      .map((p) => ({ value: p.id, label: `${p.name} (${p.email})` })),
    ...(invite ? [{ value: `email:${typed}`, label: t('polls.inviteEmail', { email: typed }) }] : []),
  ];

  return (
    <>
      <MultiSelect
        aria-label={t('polls.fields.peopleSearch')}
        placeholder={t('polls.fields.peopleSearch')}
        data={options}
        value={[]}
        onChange={(v: string[]): void => {
          const picked = v.at(-1);
          if (!picked) return;
          setSearch('');
          if (picked.startsWith('email:')) {
            addGuest(picked.slice('email:'.length));
            return;
          }
          const circle = picked.startsWith('circle:')
            ? circles.data?.find((c) => `circle:${c.id}` === picked)
            : undefined;
          addPeople(circle ? circle.memberIds : [picked]);
        }}
        searchable
        searchValue={search}
        onSearchChange={setSearch}
        nothingFoundMessage={t('people.circles.nobodyFound')}
        comboboxProps={{ withinPortal: false }}
      />
      <Stack gap="xs" component="ul" p={0} m={0} style={{ listStyle: 'none' }}>
        <Group component="li" justify="space-between">
          <Text size="sm">{t('polls.you')}</Text>
          <Switch label={t('polls.required')} checked disabled labelPosition="left" />
        </Group>
        {chosen.map((x) => {
          const name = x.kind === 'member' ? nameOf(x.userId) : x.name;
          const key = keyOf(x);
          return (
            <Stack component="li" key={key} gap={4}>
              <Group justify="space-between" wrap="nowrap">
                <Group gap="xs" wrap="nowrap" miw={0}>
                  {x.kind === 'guest' && <IconMail size={16} aria-hidden />}
                  <Stack gap={0} miw={0}>
                    <Text size="sm" truncate>
                      {name}
                    </Text>
                    {x.kind === 'guest' && x.email && (
                      <Text size="xs" c="dimmed" truncate>
                        {x.email}
                      </Text>
                    )}
                  </Stack>
                </Group>
                <Group gap="xs" wrap="nowrap">
                  <Switch
                    label={t('polls.required')}
                    labelPosition="left"
                    checked={x.required}
                    onChange={(e: ChangeEvent<HTMLInputElement>): void => {
                      const required = e.currentTarget.checked;
                      dirty();
                      setChosen((was) => was.map((y) => (keyOf(y) === key ? { ...y, required } : y)));
                    }}
                  />
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    aria-label={t('polls.removePerson', { name })}
                    onClick={(): void => {
                      dirty();
                      if (x.kind === 'guest' && x.id) onRemoveGuest(x.id);
                      setChosen((was) => was.filter((y) => keyOf(y) !== key));
                    }}
                  >
                    <IconX size={16} aria-hidden />
                  </ActionIcon>
                </Group>
              </Group>
              {poll && x.kind === 'guest' && x.id && <GuestLinks pollId={poll.id} participantId={x.id} name={name} />}
            </Stack>
          );
        })}
      </Stack>
      {chosen.some((x) => x.kind === 'guest') && channels.data?.email === false && (
        <Alert color="yellow">{t('polls.noEmail')}</Alert>
      )}
    </>
  );
}
