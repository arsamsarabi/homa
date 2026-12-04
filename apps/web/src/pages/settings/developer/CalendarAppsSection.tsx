import { Alert, Button, Code, Group, List, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type ChangeEvent, type FocusEvent, type FormEvent, type JSX, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiKeyMutations, useApiKeys } from '@/hooks/api-keys';
import { useSession } from '@/hooks/session';
import { useSettings, useUpdateSettings } from '@/hooks/settings';
import { isolate } from '@/lib/i18n';
import type { CreatedApiKey } from '@/schemas';

/** An app password: a key that may only reach CalDAV. */
export const isAppPassword = (scopes: readonly string[]): boolean => scopes.length === 1 && scopes[0] === 'dav';

const APPS = ['apple', 'thunderbird', 'davx5'] as const;

/**
 * Settings → Developer → Connect a calendar app (9d): the server URL and user name, app passwords
 * (made here, shown once, revoked here), short steps per app, and Also sync my tasks.
 */
export function CalendarAppsSection(): JSX.Element {
  const { t, i18n } = useTranslation();
  const keys = useApiKeys();
  const { create, revoke } = useApiKeyMutations();
  const settings = useSettings();
  const update = useUpdateSettings();
  const email = useSession().data?.user.email ?? '';
  const [name, setName] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState<'copied' | 'byHand' | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const secretInput = useRef<HTMLInputElement>(null);
  const serverUrl = `${window.location.origin}/dav/`;
  const passwords = keys.data?.filter((k) => isAppPassword(k.scopes)) ?? [];
  const error = create.error ?? revoke.error ?? update.error;

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    create.mutate(
      { name: name.trim(), scopes: ['dav'], expiresInDays: null },
      {
        onSuccess: (made: CreatedApiKey): void => {
          setSecret(made.key);
          setCopied(null);
          setName('');
        },
      },
    );
  };
  // The clipboard is missing on plain http; the password stays on screen, selected to copy by hand.
  const copy = async (value: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(value);
      setCopied('copied');
    } catch {
      secretInput.current?.select();
      setCopied('byHand');
    }
  };

  return (
    <Stack component="section" gap="md" aria-labelledby="calendar-apps">
      <Stack gap={4}>
        <Title order={2} size="h4" id="calendar-apps">
          {t('calendarApps.title')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('calendarApps.hint')}
        </Text>
      </Stack>
      <Stack gap={4}>
        <Text size="sm">
          {t('calendarApps.server')}{' '}
          <Code dir="ltr" data-testid="dav-server">
            {serverUrl}
          </Code>
        </Text>
        <Text size="sm">
          {t('calendarApps.username')}{' '}
          <Code dir="ltr" data-testid="dav-username">
            {email}
          </Code>
        </Text>
      </Stack>
      {error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('developer.failed', { message: error.message })}
        </Alert>
      )}
      {secret ? (
        <Stack gap={4}>
          <Alert color="yellow">{t('calendarApps.onlyOnce')}</Alert>
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              ref={secretInput}
              label={t('calendarApps.passwordLabel')}
              value={secret}
              readOnly
              dir="ltr"
              style={{ flex: 1 }}
              onFocus={(e: FocusEvent<HTMLInputElement>): void => e.currentTarget.select()}
            />
            <Button variant="default" onClick={(): void => void copy(secret)}>
              {t('developer.create.copy')}
            </Button>
            <Button onClick={(): void => setSecret(null)}>{t('common.done')}</Button>
          </Group>
          <Text size="xs" c="dimmed" role="status">
            {copied && t(copied === 'copied' ? 'calendarApps.copied' : 'developer.create.copyByHand')}
          </Text>
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Group align="flex-end">
            <TextInput
              label={t('calendarApps.name')}
              placeholder={t('calendarApps.namePlaceholder')}
              value={name}
              maxLength={64}
              required
              onChange={(e: ChangeEvent<HTMLInputElement>): void => setName(e.currentTarget.value)}
            />
            <Button type="submit" loading={create.isPending} disabled={name.trim() === ''}>
              {t('calendarApps.create')}
            </Button>
          </Group>
        </form>
      )}
      {passwords.map((k) => (
        <Group key={k.id} justify="space-between" wrap="nowrap">
          <Stack gap={2}>
            <Text size="sm" fw={500}>
              {isolate(k.name)}
            </Text>
            <Text size="xs" c="dimmed">
              {k.lastUsedAt
                ? t('developer.lastUsed', { date: new Date(k.lastUsedAt).toLocaleDateString(i18n.language) })
                : t('developer.neverUsed')}
            </Text>
          </Stack>
          {confirming === k.id ? (
            <Group gap="xs">
              <Button size="xs" variant="default" onClick={(): void => setConfirming(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="xs"
                color="red"
                loading={revoke.isPending}
                onClick={(): void => revoke.mutate(k.id, { onSettled: (): void => setConfirming(null) })}
              >
                {t('calendarApps.revokeConfirm')}
              </Button>
            </Group>
          ) : (
            <Button size="xs" variant="subtle" color="red" onClick={(): void => setConfirming(k.id)}>
              {t('developer.revoke')}
            </Button>
          )}
        </Group>
      ))}
      <Stack gap="xs">
        <Text size="sm" fw={500}>
          {t('calendarApps.stepsTitle')}
        </Text>
        <List size="sm" spacing="xs">
          {APPS.map((app) => (
            <List.Item key={app}>
              <Text span size="sm" fw={500}>
                {t(`calendarApps.app.${app}`)}
              </Text>
              {': '}
              {t(`calendarApps.steps.${app}`)}
            </List.Item>
          ))}
        </List>
      </Stack>
      <Switch
        label={t('calendarApps.syncTasks')}
        description={t('calendarApps.syncTasksHint')}
        checked={settings.data?.davTasks ?? false}
        disabled={!settings.data || update.isPending}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => update.mutate({ davTasks: e.currentTarget.checked })}
      />
    </Stack>
  );
}
