import { ColorInput, Stack, TextInput } from '@mantine/core';
import { IconCalendar } from '@tabler/icons-react';
import { type FormEvent, type JSX, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter } from '@/components';
import { useCalendarUpdate } from '@/hooks/calendar';
import { useConfirmClose } from '@/hooks/confirm-close';
import type { Calendar } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { CalendarSharingSection } from './CalendarSharingSection';
import { SWATCHES } from './swatches';

export type CalendarEditDrawerProps = { calendar: Calendar | undefined; onClose: () => void };

/** Rename or recolor a calendar you own, and manage who can see it. */
export function CalendarEditDrawer({ calendar, onClose }: CalendarEditDrawerProps): JSX.Element {
  const { t } = useTranslation();
  const editCalendar = useCalendarUpdate();
  const announce = useAnnouncer((s) => s.announce);
  const [color, setColor] = useState<string>();
  const formId = useId();
  const guard = useConfirmClose(() => {
    editCalendar.reset();
    setColor(undefined);
    onClose();
  });
  useEffect(() => {
    guard.resetDirty();
  }, [calendar?.id]);

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    if (!calendar) return;
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
    editCalendar.mutate(
      { id: calendar.id, name, color: color ?? calendar.color },
      {
        onSuccess: () => {
          announce(t('connections.calendarSaved'));
          guard.forceClose();
        },
      },
    );
  };

  return (
    <FormDrawer
      opened={calendar !== undefined}
      onClose={guard.requestClose}
      guard={guard}
      title={t('connections.editTitle')}
      icon={<IconCalendar size={20} />}
    >
      {calendar && (
        <Stack>
          <form id={formId} onSubmit={submit} onInput={guard.markDirty} onChange={guard.markDirty}>
            <Stack>
              <TextInput
                name="name"
                label={t('connections.name')}
                defaultValue={calendar.name}
                maxLength={100}
                required
                data-autofocus
              />
              <ColorInput
                label={t('connections.color')}
                value={color ?? calendar.color}
                onChange={(v: string): void => {
                  guard.markDirty();
                  setColor(v);
                }}
                format="hex"
                swatches={[...SWATCHES]}
                swatchesPerRow={7}
                closeOnColorSwatchClick
              />
            </Stack>
          </form>
          {calendar.access === 'owner' && <CalendarSharingSection calendarId={calendar.id} />}
          <FormFooter
            form={formId}
            submitLabel={t('connections.save')}
            submitting={editCalendar.isPending}
            onCancel={guard.requestClose}
            error={editCalendar.error?.message}
          />
        </Stack>
      )}
    </FormDrawer>
  );
}
