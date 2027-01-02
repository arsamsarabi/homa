import { Badge, Card, ColorSwatch, Group, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useHomeZone } from '@/hooks/settings';
import type { Routine } from '@/schemas';
import { displayDataColor } from '@/services/palettes';
import { formatWhen } from '@/services/reminders';
import classes from './Routines.module.css';

/** One routine in the list: its colour and title, this week, the streak, the next session and any gap. */
export function RoutineRow({ routine: r }: { routine: Routine }): JSX.Element {
  const { t, i18n } = useTranslation();
  const tz = useHomeZone();
  const { done, target } = r.stats.thisWeek;
  return (
    <Link to="/routines/$routineId" params={{ routineId: r.id }} className={classes.card}>
      <Card withBorder padding="md">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={4} miw={0}>
            <Group gap="xs" wrap="nowrap">
              <ColorSwatch color={displayDataColor(r.color)} size={14} aria-hidden />
              <Text fw={600} truncate>
                <bdi>{r.title}</bdi>
              </Text>
            </Group>
            <Text size="sm">{t('routines.thisWeek', { done, count: target })}</Text>
            <Text size="sm" c="dimmed">
              {[
                r.stats.currentStreak > 0 ? t('routines.streak', { count: r.stats.currentStreak }) : null,
                r.nextRun
                  ? t('routines.next', { when: formatWhen(new Date(r.nextRun.start), false, i18n.language, tz) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {r.unplacedThisWeek > 0 && (
              <Text size="sm" c="orange.9">
                {t('routines.unplaced', { count: r.unplacedThisWeek })}
              </Text>
            )}
          </Stack>
          {r.overLimit && (
            <Badge variant="filled" color="gray">
              {t('billing.overLimit')}
            </Badge>
          )}
          {(r.archivedAt || r.pausedAt) && (
            <Badge variant="light" color="gray">
              {r.archivedAt ? t('routines.archived') : t('routines.paused')}
            </Badge>
          )}
        </Group>
      </Card>
    </Link>
  );
}
