import { Text } from '@mantine/core';
import type { JSX } from 'react';
import { ConfirmDialog } from '@/components';

export type ConfirmModalProps = {
  opened: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** A short "are you sure?" with the consequence spelled out. */
export function ConfirmModal(p: ConfirmModalProps): JSX.Element {
  return (
    <ConfirmDialog
      opened={p.opened}
      onClose={p.onClose}
      title={p.title}
      confirmLabel={p.confirmLabel}
      onConfirm={p.onConfirm}
      danger={p.danger}
    >
      <Text size="sm">{p.body}</Text>
    </ConfirmDialog>
  );
}
