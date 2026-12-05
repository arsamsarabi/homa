import { Stack, Text } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useConnections } from '@/hooks/connections';
import { CalendarsTab } from '@/pages/settings/calendars';
import { StepActions } from './StepActions';
import type { WelcomeStepProps } from './YouStep';

/**
 * Bring in the calendars you already use: Settings → Calendars itself, so adding one here works
 * the same. Google and Outlook leave for their consent screen and come back to Settings → Calendars.
 */
export function CalendarsStep({ onDone, onBack }: WelcomeStepProps): JSX.Element {
  const { t } = useTranslation();
  const connected = (useConnections().data?.length ?? 0) > 0;
  return (
    <Stack mt="md">
      <Text size="sm">{t('welcome.calendarsIntro')}</Text>
      <CalendarsTab />
      <StepActions
        onContinue={onDone}
        onBack={onBack}
        continueLabel={connected ? t('setup.continue') : t('welcome.skip')}
      />
    </Stack>
  );
}
