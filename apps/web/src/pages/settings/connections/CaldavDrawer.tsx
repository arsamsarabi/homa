import { PasswordInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconServer2 } from '@tabler/icons-react';
import { type ChangeEvent, type FormEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter } from '@/components';
import { useConfirmClose } from '@/hooks/confirm-close';
import { useConnectionMutations } from '@/hooks/connections';
import type { Connection } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { RemoteCalendarPicker } from './RemoteCalendarPicker';

export type CaldavDrawerProps = {
  opened: boolean;
  /** An existing CalDAV connection: open straight on choosing its calendars. */
  connectionId?: string;
  /** The server picked in the Add calendar drawer; the form starts on it. */
  preset?: string;
  onClose: () => void;
};

/** Servers people often use, with the address to fill in. Nextcloud's needs the user's own host. */
const PRESETS = {
  icloud: 'https://caldav.icloud.com',
  fastmail: 'https://caldav.fastmail.com',
  mailbox: 'https://dav.mailbox.org',
  posteo: 'https://posteo.de:8443',
  zoho: 'https://calendar.zoho.com',
  nextcloud: 'https://',
  other: '',
} as const;
type Preset = keyof typeof PRESETS;
const isPreset = (p: string | undefined): p is Preset => p !== undefined && p in PRESETS;

/** Connect a CalDAV account with an app password, then choose which of its calendars sync. */
export function CaldavDrawer({ opened, connectionId, preset: initial, onClose }: CaldavDrawerProps): JSX.Element {
  const { t } = useTranslation();
  const { addCaldav } = useConnectionMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [preset, setPreset] = useState<Preset>('icloud');
  const [serverUrl, setServerUrl] = useState<string>(PRESETS.icloud);
  const [added, setAdded] = useState<string>();
  const choosing = connectionId ?? added;

  const guard = useConfirmClose(() => {
    addCaldav.reset();
    setAdded(undefined);
    onClose();
  });
  useEffect(() => {
    if (!opened) guard.resetDirty();
    else if (isPreset(initial)) {
      setPreset(initial);
      setServerUrl(PRESETS[initial]);
    }
  }, [opened, initial]);

  const pick = (value: string | null): void => {
    const next = (value ?? 'other') as Preset;
    guard.markDirty();
    setPreset(next);
    setServerUrl(PRESETS[next]);
  };

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    addCaldav.mutate(
      { serverUrl, username: String(form.get('username') ?? ''), password: String(form.get('password') ?? '') },
      {
        onSuccess: (c: Connection): void => {
          announce(t('caldav.connected'));
          setAdded(c.id);
        },
      },
    );
  };

  return (
    <FormDrawer
      opened={opened}
      onClose={choosing ? guard.forceClose : guard.requestClose}
      guard={guard}
      title={choosing ? t('caldav.chooseTitle') : t('caldav.title')}
      icon={<IconServer2 size={20} />}
    >
      {choosing ? (
        <RemoteCalendarPicker connectionId={choosing} onDone={guard.forceClose} />
      ) : (
        <form onSubmit={submit} onInput={guard.markDirty} onChange={guard.markDirty}>
          <Stack>
            <Select
              label={t('caldav.provider')}
              data={(Object.keys(PRESETS) as Preset[]).map((p) => ({ value: p, label: t(`caldav.presets.${p}`) }))}
              value={preset}
              onChange={pick}
              allowDeselect={false}
            />
            <TextInput
              label={t('caldav.server')}
              description={t(`caldav.hints.${preset}`)}
              value={serverUrl}
              onChange={(e: ChangeEvent<HTMLInputElement>): void => setServerUrl(e.currentTarget.value)}
              placeholder="https://"
              type="url"
              required
            />
            <TextInput name="username" label={t('caldav.username')} autoComplete="username" required data-autofocus />
            <PasswordInput
              name="password"
              label={t('caldav.password')}
              description={t('caldav.passwordHint')}
              autoComplete="off"
              required
            />
            {addCaldav.isPending && (
              <Text size="sm" role="status">
                {t('caldav.checking')}
              </Text>
            )}
            <FormFooter
              submitLabel={t('caldav.connect')}
              submitting={addCaldav.isPending}
              onCancel={guard.requestClose}
              error={addCaldav.isError && addCaldav.error.message}
            />
          </Stack>
        </form>
      )}
    </FormDrawer>
  );
}
