import { ActionIcon, Anchor, Badge, Button, Checkbox, Divider, Group, Popover, Stack, Text } from '@mantine/core';
import { IconStack2 } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { type ChangeEvent, type JSX, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarUpdate } from '@/hooks/calendar';
import { useConnections } from '@/hooks/connections';
import { useFollowMutations, useFollows } from '@/hooks/people';
import { useCalendarPageModel } from '@/pages/calendar/model';
import type { Calendar, Connection } from '@/schemas';
import { splitFollowed } from '@/services/calendar-sharing';
import { displayDataColor } from '@/services/palettes';
import { useAnnouncer } from '@/stores';
import { FeedLinkModal } from './FeedLinkModal';
import { FollowedPersonRow } from './FollowedPersonRow';

// CalDAV accounts are labeled "<user> on <host>"; well-known hosts get their service's name.
const CALDAV_HOSTS: [RegExp, string][] = [
  [/icloud\.com$/, 'iCloud'],
  [/fastmail\.com$/, 'Fastmail'],
  [/mailbox\.org$/, 'mailbox.org'],
  [/posteo\.de$/, 'Posteo'],
  [/(^|\.)zoho\.[a-z.]+$/, 'Zoho Calendar'],
];

/** A connected account's group heading: the provider, and the account in its own case (e.g. Google, ada@example.com). */
const accountHeading = (k: Connection, t: TFunction): { provider: string; account: string | null } => {
  const caldav = k.provider === 'caldav' ? /^(.*) on (\S+)$/.exec(k.label ?? '') : null;
  if (caldav) {
    const [, user = '', host = ''] = caldav;
    return { provider: CALDAV_HOSTS.find(([re]) => re.test(host))?.[1] ?? host, account: user };
  }
  return { provider: t(`calendars.groups.${k.provider}`), account: k.label };
};

type FilterGroup = { key: string; label: string; account: string | null; list: Calendar[] };

/** Shows or hides each calendar's events in the views. The choice is saved, so it follows you across devices. */
export function CalendarFilter({ compact = false }: { compact?: boolean } = {}): JSX.Element {
  const { t } = useTranslation();
  const { calendars } = useCalendarPageModel();
  const update = useCalendarUpdate();
  const announce = useAnnouncer((s) => s.announce);
  const hidden = calendars.filter((c) => c.hidden);
  const connections = useConnections().data ?? [];
  const owned = calendars.filter((c) => c.access === 'owner');
  const { people, others } = splitFollowed(calendars, useFollows().data ?? []);
  const { unfollow } = useFollowMutations();
  const [opened, setOpened] = useState(false);
  const [feedFor, setFeedFor] = useState<string>();
  const feedGroup = people.find((p) => p.person.id === feedFor);
  const target = useRef<HTMLButtonElement>(null);
  const inConnection = (ids: ReadonlySet<string>): Calendar[] =>
    owned.filter((c) => c.connectionId && ids.has(c.connectionId));
  // Your own calendars (by connection), then the people you follow, then other shared calendars
  // grouped by owner ("Shared by Ada").
  const groups: FilterGroup[] = [
    { key: 'mine', label: t('calendars.mine'), account: null, list: owned.filter((c) => !c.connectionId) },
    ...connections
      .filter((k) => k.provider !== 'ics')
      .map((k) => {
        const { provider, account } = accountHeading(k, t);
        return { key: k.id, label: provider, account, list: inConnection(new Set([k.id])) };
      }),
    {
      key: 'feeds',
      label: t('calendars.groups.feeds'),
      account: null,
      list: inConnection(new Set(connections.filter((k) => k.provider === 'ics').map((k) => k.id))),
    },
  ].filter((g) => g.list.length > 0);
  const sharedGroups: FilterGroup[] = others.map((g) => ({
    key: `shared:${g.ownerId}`,
    label: t('calendars.sharedBy', { name: g.ownerName }),
    account: null,
    list: g.calendars,
  }));
  const set = (c: Calendar, visible: boolean): void =>
    update.mutate(
      { id: c.id, hidden: !visible },
      { onSuccess: () => announce(t(visible ? 'calendars.shown' : 'calendars.hiddenDone', { name: c.name })) },
    );

  const renderGroup = (g: FilterGroup): JSX.Element => (
    <Stack key={g.key} gap={6} role="group" aria-label={g.account ? `${g.label} · ${g.account}` : g.label}>
      <Text size="xs" fw={600} c="dimmed" truncate title={g.account ?? undefined}>
        <Text span inherit tt="uppercase">
          {g.label}
        </Text>
        {g.account && ` · ${g.account}`}
      </Text>
      {g.list.map((c) => (
        <Checkbox
          key={c.id}
          label={c.name}
          checked={!c.hidden}
          color={displayDataColor(c.color)}
          autoContrast
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set(c, e.currentTarget.checked)}
        />
      ))}
    </Stack>
  );

  return (
    <>
      <Popover position="bottom-end" shadow="md" withArrow withinPortal={false} opened={opened} onChange={setOpened}>
        <Popover.Target>
          {compact ? (
            <ActionIcon
              ref={target}
              size="lg"
              variant="default"
              onClick={(): void => setOpened((o: boolean): boolean => !o)}
              aria-label={
                hidden.length > 0 ? t('calendars.filterHidden', { count: hidden.length }) : t('calendars.filter')
              }
            >
              <IconStack2 size={18} aria-hidden />
            </ActionIcon>
          ) : (
            <Button
              ref={target}
              onClick={(): void => setOpened((o: boolean): boolean => !o)}
              variant="default"
              leftSection={<IconStack2 size={16} aria-hidden />}
              rightSection={
                hidden.length > 0 && (
                  <Badge size="sm" variant="light" circle aria-hidden>
                    {hidden.length}
                  </Badge>
                )
              }
              aria-label={
                hidden.length > 0 ? t('calendars.filterHidden', { count: hidden.length }) : t('calendars.filter')
              }
            >
              {t('calendars.filter')}
            </Button>
          )}
        </Popover.Target>
        <Popover.Dropdown miw={240} maw={320}>
          <Stack gap="sm">
            {groups.map(renderGroup)}
            {people.length > 0 && (
              <Stack gap={6} role="group" aria-label={t('follow.people')}>
                <Text size="xs" fw={600} c="dimmed" tt="uppercase">
                  {t('follow.people')}
                </Text>
                {people.map((g) => (
                  <FollowedPersonRow
                    key={g.person.id}
                    group={g}
                    onSet={set}
                    onFeed={(): void => {
                      // One overlay at a time: close the filter, then open the dialog.
                      setOpened(false);
                      setFeedFor(g.person.id);
                    }}
                    onUnfollow={(): void =>
                      unfollow.mutate(g.person.id, {
                        onSuccess: () => announce(t('follow.unfollowed', { name: g.person.name })),
                      })
                    }
                  />
                ))}
              </Stack>
            )}
            {sharedGroups.map(renderGroup)}
            {update.isError && (
              <Text size="xs" c="red" role="alert">
                {t('calendars.saveFailed', { message: update.error.message })}
              </Text>
            )}
            <Divider />
            <Group justify="space-between" gap="xs">
              <Button
                size="compact-xs"
                variant="subtle"
                disabled={hidden.length === 0}
                onClick={() => {
                  for (const c of hidden) set(c, true);
                }}
              >
                {t('calendars.showAll')}
              </Button>
              <Anchor
                size="xs"
                renderRoot={(props: Record<string, unknown>): JSX.Element => (
                  <Link {...props} to="/settings" search={{ tab: 'calendars' }} />
                )}
              >
                {t('calendars.manage')}
              </Anchor>
            </Group>
          </Stack>
        </Popover.Dropdown>
      </Popover>
      {feedGroup && (
        <FeedLinkModal
          person={feedGroup.person}
          hasFeed={feedGroup.hasFeed}
          onClose={(): void => {
            setFeedFor(undefined);
            target.current?.focus();
          }}
        />
      )}
    </>
  );
}
