import { Button, Group, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/hooks/session';
import { clearWelcomeStep } from './welcome-step';

/** All set: where the other settings are, and on to the calendar. */
export function DoneStep({ onBack }: { onBack: () => void }): JSX.Element {
  const { t } = useTranslation();
  const userId = useSession().data?.user.id;
  return (
    <Stack mt="md" maw={560}>
      <Text fw={600}>{t('welcome.done')}</Text>
      <Text size="sm" c="dimmed">
        {t('welcome.doneHint')}
      </Text>
      <Group>
        <Button variant="default" onClick={onBack}>
          {t('setup.back')}
        </Button>
        <Button component={Link} to="/" onClick={(): void => clearWelcomeStep(userId)}>
          {t('onboarding.continue')}
        </Button>
      </Group>
    </Stack>
  );
}
