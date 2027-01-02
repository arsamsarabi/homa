import { Alert, Anchor, Badge, Button, Group, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlanLock } from '@/components';
import { useApiKeyMutations, useApiKeys } from '@/hooks/api-keys';
import { useAllowed } from '@/hooks/billing';
import { isolate } from '@/lib/i18n';
import type { ApiKey } from '@/schemas';
import { isAppPassword } from './CalendarAppsSection';
import { CreateKeyDrawer } from './CreateKeyDrawer';

const GUIDE_URL = 'https://github.com/arsamsarabi/homa/blob/main/docs/guides/api-and-mcp.md';

/** Settings → Developer: your API keys for the REST API and MCP, made, listed and revoked. */
export function DeveloperSection(): JSX.Element {
  const { t, i18n } = useTranslation();
  const all = useApiKeys();
  // App passwords are listed under Connect a calendar app.
  const keys = { ...all, data: all.data?.filter((k) => !isAppPassword(k.scopes)) };
  const { revoke } = useApiKeyMutations();
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const date = (iso: string): string => new Date(iso).toLocaleDateString(i18n.language);
  const allowed = useAllowed('apiKeys');

  const details = (k: ApiKey): string =>
    [
      t('developer.made', { date: date(k.createdAt) }),
      k.lastUsedAt ? t('developer.lastUsed', { date: date(k.lastUsedAt) }) : t('developer.neverUsed'),
      k.expiresAt ? t('developer.expires', { date: date(k.expiresAt) }) : t('developer.noExpiry'),
    ].join(' · ');

  if (!allowed)
    return (
      <Stack component="section" gap="md" aria-labelledby="developer-settings">
        <Title order={2} size="h4" id="developer-settings">
          {t('developer.title')}
        </Title>
        <PlanLock feature="apiKeys" />
      </Stack>
    );

  return (
    <Stack component="section" gap="md" aria-labelledby="developer-settings">
      <Stack gap={4}>
        <Title order={2} size="h4" id="developer-settings">
          {t('developer.title')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('developer.hint')}
        </Text>
        <Group gap="md">
          <Anchor href="/api/docs" target="_blank" size="sm">
            {t('developer.docs')}
          </Anchor>
          <Anchor href={GUIDE_URL} target="_blank" rel="noreferrer" size="sm">
            {t('developer.guide')}
          </Anchor>
        </Group>
      </Stack>
      {(keys.error ?? revoke.error) && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('developer.failed', { message: (keys.error ?? revoke.error)?.message })}
        </Alert>
      )}
      {keys.isPending && <Text size="sm">{t('common.loading')}</Text>}
      {keys.data?.length === 0 && (
        <Text size="sm" c="dimmed">
          {t('developer.empty')}
        </Text>
      )}
      {keys.data?.map((k) => (
        <Stack key={k.id} gap={4}>
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={2}>
              <Group gap="xs">
                <Text size="sm" fw={500}>
                  {isolate(k.name)}
                </Text>
                {k.start && (
                  <Text size="xs" c="dimmed" ff="monospace" dir="ltr">
                    {k.start}…
                  </Text>
                )}
                {k.scopes.map((s) => (
                  <Badge key={s} size="xs" variant="light">
                    {t(`developer.scope.${s}`)}
                  </Badge>
                ))}
              </Group>
              <Text size="xs" c="dimmed">
                {details(k)}
              </Text>
            </Stack>
            {confirming !== k.id && (
              <Button size="xs" variant="subtle" color="red" onClick={(): void => setConfirming(k.id)}>
                {t('developer.revoke')}
              </Button>
            )}
          </Group>
          {confirming === k.id && (
            <Group gap="xs" justify="flex-end">
              <Text size="sm">{t('developer.revokeWarning')}</Text>
              <Button size="xs" variant="default" onClick={(): void => setConfirming(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="xs"
                color="red"
                loading={revoke.isPending}
                onClick={(): void => revoke.mutate(k.id, { onSettled: (): void => setConfirming(null) })}
              >
                {t('developer.revokeConfirm')}
              </Button>
            </Group>
          )}
        </Stack>
      ))}
      <Group>
        <Button onClick={(): void => setCreating(true)}>{t('developer.createKey')}</Button>
      </Group>
      <CreateKeyDrawer opened={creating} onClose={(): void => setCreating(false)} />
    </Stack>
  );
}
