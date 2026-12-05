import { Alert, Button, Group } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';

export type StepActionsProps = {
  onContinue: () => void;
  /** No Back on the first step a person can reach. */
  onBack?: () => void;
  continueLabel?: string;
  busy?: boolean;
  /** Why the last save failed, shown just above the buttons. */
  error?: string;
};

/** Back and Continue under each welcome step, with a failed save's reason above them. */
export function StepActions({ onContinue, onBack, continueLabel, busy, error }: StepActionsProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      {error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('settings.saveFailed', { message: error })}
        </Alert>
      )}
      <Group>
        {onBack && (
          <Button variant="default" onClick={onBack} disabled={busy}>
            {t('setup.back')}
          </Button>
        )}
        <Button onClick={onContinue} loading={busy}>
          {continueLabel ?? t('setup.continue')}
        </Button>
      </Group>
    </>
  );
}
