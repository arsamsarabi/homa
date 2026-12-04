import { Alert, Button, Group, Modal, Stack, ThemeIcon } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { FormEvent, JSX, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export type ConfirmDialogProps = {
  opened: boolean;
  onClose: () => void;
  title: ReactNode;
  /** What happens if they go ahead, and any fields the answer needs. */
  children: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  /** Red action and a warning mark, for things that can't be undone. */
  danger?: boolean;
  busy?: boolean;
  confirmDisabled?: boolean;
  /** Why it failed, above the buttons. */
  error?: ReactNode;
  cancelLabel?: ReactNode;
  /** Focus the confirm button on open; off when a field inside takes focus. */
  autofocusConfirm?: boolean;
};

/** The app's one "are you sure?": a small centred dialog, consequence first, Cancel then the action. */
export function ConfirmDialog(p: ConfirmDialogProps): JSX.Element {
  const { t } = useTranslation();
  // A form, so Enter in a field inside confirms.
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!p.busy && !p.confirmDisabled) p.onConfirm();
  };
  return (
    <Modal
      opened={p.opened}
      onClose={p.onClose}
      centered
      size="sm"
      radius="lg"
      title={
        <Group gap="sm" wrap="nowrap">
          {p.danger && (
            <ThemeIcon color="red" variant="light" radius="md" aria-hidden>
              <IconAlertTriangle size={18} />
            </ThemeIcon>
          )}
          <span>{p.title}</span>
        </Group>
      }
      styles={{ title: { fontWeight: 600 } }}
    >
      <form onSubmit={submit}>
        <Stack>
          {p.children}
          {p.error && (
            <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={18} aria-hidden />}>
              {p.error}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={p.onClose}>
              {p.cancelLabel ?? t('common.cancel')}
            </Button>
            <Button
              type="submit"
              color={p.danger ? 'red' : undefined}
              loading={p.busy}
              disabled={p.confirmDisabled}
              data-autofocus={(p.autofocusConfirm ?? true) ? true : undefined}
            >
              {p.confirmLabel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
