import { Button, Card, Group, Stack, Text } from '@mantine/core';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { travelDuration } from '@/services/event-form';
import { minutesOf } from '@/services/plan';
import { type Suggestion, usePlan } from './model';
import classes from './Plan.module.css';

function SuggestionCard({ s }: { s: Suggestion }): JSX.Element {
  const { t, i18n } = useTranslation();
  const m = usePlan();
  const formats = useDateFormats(useCalendarLocale());
  const [full, setFull] = useState(false);
  const day = formats.weekdayLong.format(new Date(`${s.day}T00:00:00Z`));
  const words = (minutes: number): string => travelDuration(minutes, i18n.language);
  return (
    <Card withBorder padding="sm" component="section" aria-label={day}>
      <Stack gap="xs">
        <Text size="sm" fw={500}>
          {t('plan.suggest', { time: words(s.freeMinutes), day })}
        </Text>
        <ul className={classes.blockList}>
          {s.taskIds.map((id) => {
            const task = m.byId.get(id);
            if (!task) return null;
            return (
              <li key={id} className={classes.row}>
                <Text size="sm">
                  <bdi>{task.title}</bdi> · {words(minutesOf(m.estimateOf(id)))}
                </Text>
                <Button
                  size="xs"
                  variant="light"
                  className={classes.target}
                  aria-label={t('plan.addOn', { title: task.title, day })}
                  onClick={(): void => setFull(!m.proposal.add(task, m.candidates.indexOf(task), s.day))}
                >
                  {t('plan.add')}
                </Button>
              </li>
            );
          })}
        </ul>
        {full && (
          <Text size="sm" role="status">
            {t('plan.noRoom', { day })}
          </Text>
        )}
        <Group>
          <Button
            size="xs"
            variant="subtle"
            className={classes.target}
            aria-label={t('plan.notNowFor', { day })}
            onClick={(): void => m.proposal.dismiss(s.day)}
          >
            {t('plan.notNow')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

/** "You have 3 hours free on Thursday. Fit some of these in?" — only when the setting is on (the server sends none otherwise). */
export function SuggestionCards(): JSX.Element | null {
  const m = usePlan();
  if (m.proposal.suggestions.length === 0) return null;
  return (
    <Stack gap="sm">
      {m.proposal.suggestions.map((s) => (
        <SuggestionCard key={s.day} s={s} />
      ))}
    </Stack>
  );
}
