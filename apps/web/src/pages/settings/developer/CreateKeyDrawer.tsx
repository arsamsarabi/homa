import { Alert, Button, Checkbox, Drawer, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { type ChangeEvent, type FocusEvent, type FormEvent, type JSX, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type NewApiKey, useApiKeyMutations } from '@/hooks/api-keys';
import { API_KEY_EXPIRIES, API_KEY_SCOPES, type ApiKeyExpiry, type CreatedApiKey } from '@/schemas';

type Scope = (typeof API_KEY_SCOPES)[number];

type Props = { opened: boolean; onClose: () => void };

/** Make an API key: name, scopes and expiry, then the key itself, shown this once with Copy. */
export function CreateKeyDrawer({ opened, onClose }: Props): JSX.Element {
  const { t } = useTranslation();
  // The form lives in the content, which unmounts on close: the next open starts empty, secret gone.
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size="md"
      padding="lg"
      title={t('developer.create.title')}
    >
      <CreateKeyContent onClose={onClose} />
    </Drawer>
  );
}

function CreateKeyContent({ onClose }: { onClose: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { create } = useApiKeyMutations();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<Scope[]>(['read']);
  const [expiry, setExpiry] = useState<ApiKeyExpiry>('never');
  const [secret, setSecret] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<'copied' | 'byHand' | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const body: NewApiKey = {
      name: name.trim(),
      scopes,
      expiresInDays: expiry === 'never' ? null : (Number(expiry) as 30 | 90 | 365),
    };
    create.mutate(body, { onSuccess: (made: CreatedApiKey): void => setSecret(made.key) });
  };
  // The clipboard is missing on plain http; the key stays on screen, selected to copy by hand.
  const copy = async (key: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(key);
      setCopyNote('copied');
    } catch {
      input.current?.select();
      setCopyNote('byHand');
    }
  };

  return (
    <>
      {secret ? (
        <Stack>
          <Alert color="yellow">{t('developer.create.onlyOnce')}</Alert>
          <Stack gap={4}>
            <Group align="flex-end" wrap="nowrap">
              <TextInput
                ref={input}
                label={t('developer.create.keyLabel')}
                value={secret}
                readOnly
                dir="ltr"
                style={{ flex: 1 }}
                onFocus={(e: FocusEvent<HTMLInputElement>): void => e.currentTarget.select()}
              />
              <Button variant="default" onClick={(): void => void copy(secret)}>
                {t('developer.create.copy')}
              </Button>
            </Group>
            <Text size="xs" c="dimmed" role="status">
              {copyNote && t(copyNote === 'copied' ? 'developer.create.copied' : 'developer.create.copyByHand')}
            </Text>
          </Stack>
          <Group justify="flex-end">
            <Button onClick={onClose}>{t('common.done')}</Button>
          </Group>
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Stack>
            <TextInput
              label={t('developer.create.name')}
              description={t('developer.create.nameHint')}
              value={name}
              maxLength={64}
              required
              data-autofocus
              onChange={(e: ChangeEvent<HTMLInputElement>): void => setName(e.currentTarget.value)}
            />
            <Checkbox.Group
              label={t('developer.create.scopes')}
              value={scopes}
              onChange={(v: string[]): void => setScopes(v as Scope[])}
            >
              <Stack gap="xs" mt="xs">
                {API_KEY_SCOPES.map((s) => (
                  <Checkbox
                    key={s}
                    value={s}
                    label={t(`developer.scope.${s}`)}
                    description={t(`developer.scopeHint.${s}`)}
                  />
                ))}
              </Stack>
            </Checkbox.Group>
            <Select
              label={t('developer.create.expiry')}
              data={API_KEY_EXPIRIES.map((v) => ({ value: v, label: t(`developer.expiry.${v}`) }))}
              value={expiry}
              allowDeselect={false}
              onChange={(v: string | null): void => setExpiry((v ?? 'never') as ApiKeyExpiry)}
            />
            {create.error && (
              <Alert color="red" role="alert">
                {t('developer.failed', { message: create.error.message })}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={create.isPending} disabled={name.trim() === '' || scopes.length === 0}>
                {t('developer.create.submit')}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </>
  );
}
