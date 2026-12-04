import {
  Alert,
  Button,
  Drawer,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBookingTypeMutations } from '@/hooks/booking';
import { useCalendars } from '@/hooks/calendar';
import { useSettings } from '@/hooks/settings';
import { PlanningHoursFields } from '@/pages/settings/PlanningFields';
import { type BookingType, type BookingTypeInput, DEFAULT_PLANNING_HOURS } from '@/schemas';
import { browserTimeZone } from '@/services/zones';
import { slugFrom } from './links';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const BUFFERS = [0, 5, 10, 15, 30, 60];
const NOTICES = [0, 60, 240, 720, 1440, 2880];
const SLUG = /^[a-z0-9-]{1,60}$/;

type Props = { opened: boolean; type: BookingType | null; onClose: () => void };

/** Make or change a booking type. The form lives in the content, so each open starts fresh. */
export function BookingTypeDrawer({ opened, type, onClose }: Props): JSX.Element {
  const { t } = useTranslation();
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size="md"
      padding="lg"
      title={t(type ? 'booking.form.editTitle' : 'booking.form.newTitle')}
    >
      <BookingTypeForm type={type} onDone={onClose} />
    </Drawer>
  );
}

function BookingTypeForm({ type, onDone }: { type: BookingType | null; onDone: () => void }): JSX.Element {
  const { t } = useTranslation();
  const settings = useSettings().data;
  const calendars = (useCalendars().data ?? []).filter((c) => c.access === 'owner' && !c.readOnly);
  const { create, update, remove } = useBookingTypeMutations();
  const [v, setV] = useState<BookingTypeInput>(
    (): BookingTypeInput =>
      type ?? {
        title: '',
        slug: '',
        description: null,
        durationMinutes: 30,
        hours: settings?.planningHours ?? { ...DEFAULT_PLANNING_HOURS },
        bufferBefore: 0,
        bufferAfter: 0,
        minNoticeMinutes: 240,
        maxDaysAhead: 30,
        calendarId: '',
        tz: settings?.homeTz ?? browserTimeZone(),
        requiresApproval: false,
        enabled: true,
      },
  );
  // A new type's slug follows its title until the slug is edited.
  const [slugEdited, setSlugEdited] = useState(type !== null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<BookingTypeInput>): void => setV((old) => ({ ...old, ...patch }));
  const calendarId = v.calendarId || calendars[0]?.id || '';
  const save = type ? update : create;
  const slugBad = v.slug !== '' && !SLUG.test(v.slug);
  const minutes = (m: number): string =>
    m % 1440 === 0 && m > 0
      ? t('booking.form.days', { count: m / 1440 })
      : m % 60 === 0 && m > 0
        ? t('booking.form.hours', { count: m / 60 })
        : t('booking.minutes', { count: m });
  const options = (list: number[]): { value: string; label: string }[] =>
    list.map((m) => ({ value: String(m), label: m === 0 ? t('booking.form.none') : minutes(m) }));

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const body = { ...v, title: v.title.trim(), description: v.description?.trim() || null, calendarId };
    if (type) update.mutate({ id: type.id, patch: body }, { onSuccess: onDone });
    else create.mutate(body, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit}>
      <Stack>
        <TextInput
          label={t('booking.form.title')}
          required
          maxLength={200}
          data-autofocus
          value={v.title}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => {
            const title = e.currentTarget.value;
            set(slugEdited ? { title } : { title, slug: slugFrom(title) });
          }}
        />
        <TextInput
          label={t('booking.form.slug')}
          description={t('booking.form.slugHint')}
          required
          dir="ltr"
          maxLength={60}
          value={v.slug}
          error={slugBad ? t('booking.form.slugError') : undefined}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => {
            setSlugEdited(true);
            set({ slug: e.currentTarget.value.toLowerCase() });
          }}
        />
        <NativeSelect
          label={t('booking.form.duration')}
          data={DURATIONS.map((m) => ({ value: String(m), label: minutes(m) }))}
          value={String(v.durationMinutes)}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void =>
            set({ durationMinutes: Number(e.currentTarget.value) })
          }
        />
        <Textarea
          label={t('booking.form.description')}
          autosize
          minRows={2}
          maxLength={2000}
          value={v.description ?? ''}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>): void => set({ description: e.currentTarget.value })}
        />
        <PlanningHoursFields value={v.hours} onChange={(hours: BookingTypeInput['hours']): void => set({ hours })} />
        <Group grow align="flex-start">
          <NativeSelect
            label={t('booking.form.bufferBefore')}
            data={options(BUFFERS)}
            value={String(v.bufferBefore)}
            onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ bufferBefore: Number(e.currentTarget.value) })}
          />
          <NativeSelect
            label={t('booking.form.bufferAfter')}
            data={options(BUFFERS)}
            value={String(v.bufferAfter)}
            onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ bufferAfter: Number(e.currentTarget.value) })}
          />
        </Group>
        <Group grow align="flex-start">
          <NativeSelect
            label={t('booking.form.notice')}
            data={options(NOTICES)}
            value={String(v.minNoticeMinutes)}
            onChange={(e: ChangeEvent<HTMLSelectElement>): void =>
              set({ minNoticeMinutes: Number(e.currentTarget.value) })
            }
          />
          <NumberInput
            label={t('booking.form.daysAhead')}
            min={1}
            max={365}
            clampBehavior="strict"
            allowDecimal={false}
            value={v.maxDaysAhead}
            onChange={(n: number | string): void => set({ maxDaysAhead: Number(n) || 1 })}
          />
        </Group>
        <NativeSelect
          label={t('booking.form.calendar')}
          description={t('booking.form.calendarHint')}
          required
          data={calendars.map((c) => ({ value: c.id, label: c.name }))}
          value={calendarId}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ calendarId: e.currentTarget.value })}
        />
        <Switch
          label={t('booking.form.approval')}
          description={t('booking.form.approvalHint')}
          checked={v.requiresApproval}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ requiresApproval: e.currentTarget.checked })}
        />
        <Switch
          label={t('booking.form.enabled')}
          description={t('booking.form.enabledHint')}
          checked={v.enabled}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ enabled: e.currentTarget.checked })}
        />
        {(save.error ?? remove.error) && (
          <Alert color="red" role="alert">
            {t('booking.saveFailed', { message: (save.error ?? remove.error)?.message })}
          </Alert>
        )}
        {confirmDelete && (
          <Text size="sm" role="status">
            {t('booking.form.deleteWarning')}
          </Text>
        )}
        <Group justify="space-between">
          {type ? (
            <Button
              variant="subtle"
              color="red"
              loading={remove.isPending}
              onClick={(): void =>
                confirmDelete ? remove.mutate(type.id, { onSuccess: onDone }) : setConfirmDelete(true)
              }
            >
              {t(confirmDelete ? 'booking.form.deleteConfirm' : 'booking.form.delete')}
            </Button>
          ) : (
            <span />
          )}
          <Group>
            <Button variant="default" onClick={onDone}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={!v.title.trim() || !v.slug || slugBad || !calendarId || v.hours.from >= v.hours.to}
            >
              {t('booking.form.save')}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
