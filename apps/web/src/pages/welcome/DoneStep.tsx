import { Button, Group, Stack, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';

/** All set: where the other settings are, and on to the calendar. */
export function DoneStep({ onBack }: { onBack: () => void }): JSX.Element {
  const { t } = useTranslation();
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
        <Button component={Link} to="/">
          {t('onboarding.continue')}
        </Button>
      </Group>
    </Stack>
  );
}
