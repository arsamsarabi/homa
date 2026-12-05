import { Alert, Button, Group, Radio, Stack } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettingsDraft } from '@/hooks/settings';
import { SHARING_PRESETS, type SharingPreset } from '@/schemas';
import { useAnnouncer } from '@/stores';

/** How much people you share with see when a calendar has no default of its own. */
export function SharingPresetPanel(): JSX.Element {
  const { t } = useTranslation();
  const draft = useSettingsDraft();
  const announce = useAnnouncer((s) => s.announce);
  const save = (): void => {
    draft
      .save()
      .then(() => announce(t('settings.saved')))
      .catch(() => undefined); // the error shows above through draft.error
  };
  return (
    <Stack gap="xs">
      {draft.error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('settings.saveFailed', { message: draft.error })}
        </Alert>
      )}
      <Radio.Group
        label={t('sharing.preset')}
        description={t('sharing.presetHint')}
        value={draft.value.sharingPreset}
        onChange={(v: string): void => draft.change({ sharingPreset: v as SharingPreset })}
      >
        <Stack mt="xs" gap="xs">
          {SHARING_PRESETS.map((p) => (
            <Radio key={p} value={p} label={t(`sharing.presetOption.${p}`)} />
          ))}
        </Stack>
      </Radio.Group>
      <Group>
        <Button onClick={save} loading={draft.busy} disabled={draft.busy}>
          {t('sharing.presetSave')}
        </Button>
      </Group>
    </Stack>
  );
}
