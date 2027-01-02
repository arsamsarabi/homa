import { Alert, Button, Group, List, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ChangeEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authClient } from '@/api';
import { ConfirmDialog } from '@/components';
import { useBilling } from '@/hooks/billing';
import { useInstance } from '@/hooks/instance';
import { useSignOut } from '@/hooks/session/useSignOut';
import { notifySuccess } from '@/lib/notify';

/** The server's answer when a passkey or OIDC account's sign-in is too old to delete with. */
const SIGN_IN_AGAIN = 'Sign in again, then delete your account within 10 minutes.';

/** Settings → Security: delete this account, after the password (or a fresh sign-in) proves it's you. */
export function DeleteAccountSection(): JSX.Element | null {
  const { t } = useTranslation();
  const demo = useInstance().data?.demo ?? null;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const storePlan = useBilling().data?.subscription?.provider === 'revenuecat';
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [hasPassword, setHasPassword] = useState<boolean>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || hasPassword !== undefined) return;
    void authClient.listAccounts().then((res) => {
      setHasPassword(Boolean(res.data?.some((a) => a.providerId === 'credential')));
    });
  }, [open, hasPassword]);

  // The demo's shared account can't be deleted.
  if (demo) return null;

  const close = (): void => {
    setOpen(false);
    setPassword('');
    setError(undefined);
  };

  async function submit(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const res = await authClient.deleteUser(hasPassword ? { password } : {});
    setBusy(false);
    if (res.error) {
      setError(res.error.message ?? res.error.statusText);
      return;
    }
    queryClient.clear();
    notifySuccess(t('deleteAccount.done'));
    await navigate({ to: '/sign-in' });
  }

  const stale = error === SIGN_IN_AGAIN;

  return (
    <Stack component="section" gap="sm" aria-labelledby="delete-account">
      <Title order={2} size="h4" id="delete-account">
        {t('deleteAccount.title')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('deleteAccount.hint')}
      </Text>
      <Group>
        <Button color="red" variant="light" onClick={(): void => setOpen(true)}>
          {t('deleteAccount.open')}
        </Button>
      </Group>
      <ConfirmDialog
        opened={open}
        onClose={close}
        title={t('deleteAccount.confirmTitle')}
        confirmLabel={t('deleteAccount.confirm')}
        onConfirm={(): void => void submit()}
        danger
        busy={busy}
        confirmDisabled={hasPassword === undefined || (hasPassword && password === '')}
        autofocusConfirm={false}
        error={
          error && (
            <Stack gap="xs" align="flex-start">
              <Text size="sm">{stale ? t('deleteAccount.signInAgain') : error}</Text>
              {stale && (
                <Button size="xs" variant="light" onClick={(): void => void signOut()}>
                  {t('security.signInAgain')}
                </Button>
              )}
            </Stack>
          )
        }
      >
        {storePlan && (
          <Alert color="yellow" icon={<IconAlertTriangle size={18} aria-hidden />}>
            {t('deleteAccount.storePlan')}
          </Alert>
        )}
        <Text size="sm">{t('deleteAccount.whatGoes')}</Text>
        <List size="sm" spacing={4}>
          <List.Item>{t('deleteAccount.goesData')}</List.Item>
          <List.Item>{t('deleteAccount.goesShares')}</List.Item>
          <List.Item>{t('deleteAccount.goesBookings')}</List.Item>
          <List.Item>{t('deleteAccount.goesPolls')}</List.Item>
        </List>
        <Text size="sm" fw={600}>
          {t('deleteAccount.noUndo')}
        </Text>
        {hasPassword && (
          <PasswordInput
            label={t('deleteAccount.password')}
            value={password}
            onChange={(e: ChangeEvent<HTMLInputElement>): void => setPassword(e.currentTarget.value)}
            autoComplete="current-password"
            required
            data-autofocus
          />
        )}
        {hasPassword === false && <Text size="sm">{t('deleteAccount.recentSignIn')}</Text>}
      </ConfirmDialog>
    </Stack>
  );
}
