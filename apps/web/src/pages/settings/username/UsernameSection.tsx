import { RESERVED_USERNAMES, USERNAME_PATTERN } from '@homa/core/booking';
import { Button, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { useSettings, useUpdateSettings } from '@/hooks/settings';

/** Settings → General → Username: the name in your booking links (9c). Taken names are refused. */
export function UsernameSection(): JSX.Element {
  const { t } = useTranslation();
  const saved = useSettings().data?.username ?? '';
  const update = useUpdateSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? saved;
  const bad = value !== '' && (!USERNAME_PATTERN.test(value) || RESERVED_USERNAMES.has(value));
  const taken = update.error instanceof ApiError && update.error.status === 409;
  const error = bad
    ? t('settings.username.invalid')
    : taken
      ? t('settings.username.taken')
      : update.error
        ? t('settings.saveFailed', { message: update.error.message })
        : undefined;
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    update.mutate({ username: value }, { onSuccess: (): void => setDraft(null) });
  };
  return (
    <Stack component="section" gap="sm" aria-labelledby="username-title">
      <Title order={2} size="h4" id="username-title">
        {t('settings.username.title')}
      </Title>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput
            label={t('settings.username.label')}
            description={t('settings.username.hint', { link: `${window.location.origin}/b/${value || '…'}/…` })}
            dir="ltr"
            maxLength={30}
            value={value}
            error={error}
            onChange={(e: ChangeEvent<HTMLInputElement>): void => {
              update.reset();
              setDraft(e.currentTarget.value.toLowerCase());
            }}
          />
          <Group>
            <Button
              type="submit"
              variant="default"
              loading={update.isPending}
              disabled={bad || !value || value === saved}
            >
              {t('settings.username.save')}
            </Button>
          </Group>
          <Text size="xs" c="dimmed" role="status">
            {update.isSuccess && draft === null ? t('settings.username.saved') : ''}
          </Text>
        </Stack>
      </form>
    </Stack>
  );
}
