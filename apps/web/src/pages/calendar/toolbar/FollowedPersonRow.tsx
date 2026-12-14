import { ActionIcon, Checkbox, Group, Menu, Stack, Text } from '@mantine/core';
import { IconDots, IconLink, IconUserMinus } from '@tabler/icons-react';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { Calendar } from '@/schemas';
import type { FollowedGroup } from '@/services/calendar-sharing';
import { displayDataColor } from '@/services/palettes';
import classes from './FollowedPersonRow.module.css';

export type FollowedPersonRowProps = {
  group: FollowedGroup;
  /** Shows or hides one calendar. */
  onSet: (c: Calendar, visible: boolean) => void;
  onFeed: () => void;
  onUnfollow: () => void;
};

/**
 * A person you follow in the calendar filter: one toggle for all their calendars (on while any is
 * shown), a menu with the feed link and Unfollow, and their calendars indented under the row.
 * The row takes the colour of their first calendar, which is your colour for it.
 */
export function FollowedPersonRow({ group, onSet, onFeed, onUnfollow }: FollowedPersonRowProps): JSX.Element {
  const { t } = useTranslation();
  const { person, calendars } = group;
  const anyShown = calendars.some((c) => !c.hidden);
  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Checkbox
          label={person.name}
          aria-label={t('follow.showCalendars', { name: person.name })}
          checked={anyShown}
          disabled={calendars.length === 0}
          color={calendars[0]?.color ? displayDataColor(calendars[0].color) : undefined}
          autoContrast
          classNames={{ body: classes.check }}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => {
            const visible = e.currentTarget.checked;
            for (const c of calendars) if (c.hidden === visible) onSet(c, visible);
          }}
        />
        <Menu position="bottom-end" withinPortal={false}>
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              color="gray"
              className={classes.target}
              aria-label={t('follow.actions', { name: person.name })}
            >
              <IconDots size={16} aria-hidden />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<IconLink size={14} aria-hidden />}
              aria-label={t('follow.getFeedFor', { name: person.name })}
              onClick={onFeed}
            >
              {t('follow.getFeed')}
            </Menu.Item>
            <Menu.Item
              color="red"
              leftSection={<IconUserMinus size={14} aria-hidden />}
              aria-label={t('follow.unfollowLabel', { name: person.name })}
              onClick={onUnfollow}
            >
              {t('follow.unfollow')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      {calendars.length === 0 ? (
        <Text size="xs" c="dimmed" className={classes.calendars}>
          {t('follow.nothingShared')}
        </Text>
      ) : (
        <Stack gap={6} className={classes.calendars}>
          {calendars.map((c) => (
            <Checkbox
              key={c.id}
              label={c.name}
              checked={!c.hidden}
              color={displayDataColor(c.color)}
              autoContrast
              classNames={{ body: classes.check }}
              onChange={(e: ChangeEvent<HTMLInputElement>): void => onSet(c, e.currentTarget.checked)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
