import { Loader, Stack, Text } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert, SettingsFields } from '@/components';
import { useSettings, useSettingsDraft } from '@/hooks/settings';
import { browserTimeZone } from '@/services/zones';
import { StepActions } from './StepActions';

export type WelcomeStepProps = { onDone: () => void; onBack?: () => void };

/** Where you are and how your week looks; the rest keeps its defaults until Settings. */
export function YouStep({ onDone, onBack }: WelcomeStepProps): JSX.Element {
  const { t } = useTranslation();
  const settings = useSettings();
  const draft = useSettingsDraft();
  if (settings.isPending) return <Loader mt="md" aria-label={t('setup.loadingSettings')} />;
  if (settings.isError)
    return (
      <QueryErrorAlert
        title={t('setup.settingsLoadFailed')}
        error={settings.error}
        onRetry={(): void => void settings.refetch()}
      />
    );

  const save = (): void => {
    draft
      .save()
      .then(onDone)
      .catch(() => undefined); // the error shows above the buttons through draft.error
  };
  return (
    <Stack mt="md" maw={560}>
      <Text size="sm">{t('welcome.youIntro')}</Text>
      <SettingsFields value={draft.value} browserTz={browserTimeZone()} onChange={draft.change} essentials />
      <StepActions onContinue={save} onBack={onBack} busy={draft.busy} error={draft.error} />
    </Stack>
  );
}
