import { Alert, Box, Button, Drawer, type DrawerProps, Group, Skeleton, Stack, Text, ThemeIcon } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { JSX, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmCloseModal } from '@/components/confirm-close';
import { QueryErrorAlert } from '@/components/query-error-alert';
import type { UseConfirmClose } from '@/hooks/confirm-close';
import classes from './FormDrawer.module.css';

export type FormDrawerProps = {
  opened: boolean;
  /** Without a guard; with one, the drawer closes through guard.requestClose. */
  onClose: () => void;
  title: ReactNode;
  /** One dimmed line under the title. */
  description?: ReactNode;
  icon?: ReactNode;
  /** md for most forms, lg for the wide ones, xl for the planner. */
  size?: 'md' | 'lg' | 'xl';
  /** Asks before discarding unsaved edits. */
  guard?: UseConfirmClose;
  /** Data the form needs is still loading: skeleton fields instead. */
  loading?: boolean;
  /** Data the form needs failed to load. */
  loadError?: { title: string; error: Error; onRetry: () => void };
  children?: ReactNode;
} & Pick<DrawerProps, 'returnFocus' | 'trapFocus'>;

const SKELETON_ROWS = 4;

/**
 * The one container for the app's forms: a side panel on wide screens and a full-height sheet on
 * phones, with a title, an optional description, a body that scrolls and a footer that doesn't.
 */
export function FormDrawer(props: FormDrawerProps): JSX.Element {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false);
  const close = props.guard?.requestClose ?? props.onClose;
  return (
    <>
      <Drawer
        opened={props.opened}
        onClose={close}
        position={phone ? 'bottom' : 'right'}
        size={phone ? '100%' : (props.size ?? 'md')}
        padding="lg"
        classNames={{ header: classes.header, body: classes.body, title: classes.titleSlot }}
        returnFocus={props.returnFocus}
        trapFocus={props.trapFocus}
        title={
          <Group gap="sm" wrap="nowrap" align="flex-start">
            {props.icon && (
              <ThemeIcon variant="light" size="lg" radius="md" aria-hidden>
                {props.icon}
              </ThemeIcon>
            )}
            <Stack gap={2}>
              <Text component="span" fw={600} size="lg" className={classes.title}>
                {props.title}
              </Text>
              {props.description && (
                <Text component="span" size="sm" c="dimmed">
                  {props.description}
                </Text>
              )}
            </Stack>
          </Group>
        }
      >
        <div className={classes.content}>
          {props.loadError ? (
            <QueryErrorAlert {...props.loadError} />
          ) : props.loading ? (
            <Stack aria-busy aria-label={t('common.loading')}>
              {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <Stack key={i} gap={6}>
                  <Skeleton h={12} w="30%" radius="sm" />
                  <Skeleton h={36} radius="md" />
                </Stack>
              ))}
            </Stack>
          ) : (
            props.children
          )}
        </div>
      </Drawer>
      {props.guard && (
        <ConfirmCloseModal
          opened={props.guard.asking}
          onDiscard={props.guard.discard}
          onKeep={props.guard.keepEditing}
        />
      )}
    </>
  );
}

export type FormFooterProps = {
  /** Without it the primary button submits the form the footer is in. */
  onSubmit?: () => void;
  /** The id of the form to submit, when the footer sits after it rather than inside it. */
  form?: string;
  /** The primary action; none on a last step that brings its own. */
  submitLabel?: ReactNode;
  submitting?: boolean;
  submitDisabled?: boolean;
  onCancel?: () => void;
  cancelLabel?: ReactNode;
  /** A failed save, shown above the buttons. */
  error?: ReactNode;
  /** Delete, or another action on the start side. */
  start?: ReactNode;
  /** Extra buttons before the primary one, such as Back. */
  extra?: ReactNode;
};

/**
 * Last child of a FormDrawer's form: the error banner and the action row, start side (Delete), then
 * Cancel and the primary action. It sticks to the bottom while a long form scrolls.
 */
export function FormFooter(props: FormFooterProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <Stack gap="sm" className={classes.footer}>
      {props.error && (
        <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {props.error}
        </Alert>
      )}
      <Group justify="space-between" wrap="nowrap">
        <Box>{props.start}</Box>
        <Group gap="xs" wrap="nowrap">
          {props.onCancel && (
            <Button variant="default" onClick={props.onCancel}>
              {props.cancelLabel ?? t('common.cancel')}
            </Button>
          )}
          {props.extra}
          {props.submitLabel && (
            <Button
              type={props.onSubmit ? 'button' : 'submit'}
              form={props.form}
              onClick={props.onSubmit}
              loading={props.submitting}
              disabled={props.submitDisabled}
            >
              {props.submitLabel}
            </Button>
          )}
        </Group>
      </Group>
    </Stack>
  );
}
