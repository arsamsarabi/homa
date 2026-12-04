import { Text } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/confirm-dialog';

export type ConfirmCloseModalProps = {
  opened: boolean;
  onDiscard: () => void;
  onKeep: () => void;
};

/** Short confirm before discarding unsaved edits (Esc, overlay, Close). */
export function ConfirmCloseModal({ opened, onDiscard, onKeep }: ConfirmCloseModalProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      opened={opened}
      onClose={onKeep}
      title={t('common.unsavedTitle')}
      confirmLabel={t('common.discard')}
      cancelLabel={t('common.keepEditing')}
      onConfirm={onDiscard}
      danger
      autofocusConfirm={false}
    >
      <Text size="sm">{t('common.unsavedBody')}</Text>
    </ConfirmDialog>
  );
}
