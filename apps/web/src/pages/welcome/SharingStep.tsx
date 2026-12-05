import { Loader, Radio, Stack } from '@mantine/core';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings, useSettingsDraft } from '@/hooks/settings';
import type { SharingPreset } from '@/schemas';
import { StepActions } from './StepActions';
import type { WelcomeStepProps } from './YouStep';

type Visibility = 'private' | 'freebusy' | 'details';
/** The welcome says "details"; the API stores that as `read`. */
const toPreset = (v: Visibility): SharingPreset => (v === 'details' ? 'read' : v);
/** New accounts are private until they answer, so suggest free/busy (design decision 11). */
const fromPreset = (p: SharingPreset | undefined): Visibility => (p === 'read' ? 'details' : 'freebusy');

/** Who sees when you're busy, by default; each calendar can differ later. */
export function SharingStep({ onDone, onBack }: WelcomeStepProps): JSX.Element {
  const { t } = useTranslation();
  const settings = useSettings();
  if (settings.isPending) return <Loader mt="md" aria-label={t('setup.loadingSettings')} />;
  return <SharingChoice initial={fromPreset(settings.data?.sharingPreset)} onDone={onDone} onBack={onBack} />;
}

function SharingChoice({ initial, onDone, onBack }: WelcomeStepProps & { initial: Visibility }): JSX.Element {
  const { t } = useTranslation();
  const draft = useSettingsDraft();
  const [visibility, setVisibility] = useState<Visibility>(initial);
  const save = (): void => {
    draft
      .save({ sharingPreset: toPreset(visibility) })
      .then(onDone)
      .catch(() => undefined); // the error shows above the buttons through draft.error
  };
  return (
    <Stack mt="md" maw={560}>
      <Radio.Group
        label={t('onboarding.visibility')}
        description={t('welcome.sharingHint')}
        value={visibility}
        onChange={(v: string): void => setVisibility(v as Visibility)}
      >
        <Stack mt="xs">
          <Radio value="private" label={t('onboarding.visibilityPrivate')} />
          <Radio value="freebusy" label={t('onboarding.visibilityFreeBusy')} />
          <Radio value="details" label={t('onboarding.visibilityDetails')} />
        </Stack>
      </Radio.Group>
      <StepActions onContinue={save} onBack={onBack} busy={draft.busy} error={draft.error} />
    </Stack>
  );
}
