import { ColorInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconLink } from '@tabler/icons-react';
import { type FormEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter, QueryErrorAlert } from '@/components';
import { useConfirmClose } from '@/hooks/confirm-close';
import { type SubscribeVars, useConnectionMutations, useHolidayCalendars } from '@/hooks/connections';
import { SWATCHES } from '@/pages/settings/calendars/swatches';
import { useAnnouncer } from '@/stores';

/** A calendar link (an .ics or webcal address) or a public-holiday calendar; closed when undefined. */
export type SubscribeDrawerProps = { mode: 'link' | 'holidays' | undefined; onClose: () => void };

/** Subscribe to an ICS feed by its address, or pick a public-holiday calendar. */
export function SubscribeDrawer({ mode, onClose }: SubscribeDrawerProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'fa' ? 'fa' : 'en';
  const { subscribe } = useConnectionMutations();
  const holidays = useHolidayCalendars();
  const announce = useAnnouncer((s) => s.announce);
  const opened = mode !== undefined;
  const [holidayId, setHolidayId] = useState<string | null>(null);
  const [color, setColor] = useState('');
  const feed = holidays.data?.find((h) => h.id === holidayId);
  const guard = useConfirmClose(() => {
    subscribe.reset();
    onClose();
  });
  useEffect(() => {
    if (!opened) guard.resetDirty();
  }, [opened]);

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get('name') ?? '').trim() || (feed ? feed.names[lang] : undefined);
    const source = mode === 'link' ? { url: String(form.get('url') ?? '') } : { holidayId: feed?.id ?? '' };
    const vars: SubscribeVars = { ...source, ...(name && { name }), ...(color && { color }) };
    subscribe.mutate(vars, {
      onSuccess: () => {
        announce(t('connections.added'));
        guard.forceClose();
      },
    });
  };

  return (
    <FormDrawer
      opened={opened}
      onClose={guard.requestClose}
      guard={guard}
      title={t(mode === 'holidays' ? 'connections.holidaysTitle' : 'connections.linkTitle')}
      icon={<IconLink size={20} />}
    >
      <form onSubmit={submit} onInput={guard.markDirty} onChange={guard.markDirty}>
        <Stack>
          {mode === 'link' ? (
            <TextInput
              name="url"
              type="url"
              label={t('connections.url')}
              description={t('connections.urlHint')}
              placeholder="https://… .ics"
              required
              data-autofocus
            />
          ) : holidays.isError ? (
            <QueryErrorAlert
              title={t('connections.holidaysFailed')}
              error={holidays.error}
              onRetry={() => void holidays.refetch()}
            />
          ) : (
            <Select
              label={t('connections.holidayCalendar')}
              placeholder={t('connections.holidayPlaceholder')}
              data={holidays.data?.map((h) => ({ value: h.id, label: h.names[lang] })) ?? []}
              value={holidayId}
              onChange={setHolidayId}
              disabled={!holidays.data}
              searchable
              required
              description={feed ? t('connections.source', { source: feed.source }) : undefined}
            />
          )}
          <TextInput
            name="name"
            label={t('connections.name')}
            description={t('connections.nameHint')}
            maxLength={100}
          />
          <ColorInput
            label={t('connections.color')}
            value={color}
            onChange={(v: string): void => {
              guard.markDirty();
              setColor(v);
            }}
            format="hex"
            swatches={[...SWATCHES]}
            swatchesPerRow={7}
            closeOnColorSwatchClick
          />
          {subscribe.isPending && (
            <Text size="sm" role="status">
              {t('connections.fetching')}
            </Text>
          )}
          <FormFooter
            submitLabel={t('connections.subscribe')}
            submitting={subscribe.isPending}
            submitDisabled={mode === 'holidays' && !feed}
            onCancel={guard.requestClose}
            error={subscribe.isError && subscribe.error.message}
          />
        </Stack>
      </form>
    </FormDrawer>
  );
}
