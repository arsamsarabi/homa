import { Stack, Text, Title } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { FollowersPanel } from './FollowersPanel';
import { PersonLevelsPanel } from './PersonLevelsPanel';
import { SharingPresetPanel } from './SharingPresetPanel';

/** Settings → Sharing: a level per person, and who follows you. */
export function SharingTab(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Stack component="section" gap="md" aria-labelledby="sharing-settings">
      <Stack gap={4}>
        <Title order={2} size="h4" id="sharing-settings">
          {t('settings.tabs.sharing')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('sharing.tabHint')}
        </Text>
      </Stack>
      <SharingPresetPanel />
      <PersonLevelsPanel />
      <FollowersPanel />
    </Stack>
  );
}
