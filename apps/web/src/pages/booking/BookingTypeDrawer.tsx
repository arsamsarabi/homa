import { Button, Group, NativeSelect, NumberInput, Stack, Switch, Text, Textarea, TextInput } from '@mantine/core';
import { IconCalendarUser } from '@tabler/icons-react';
import { type ChangeEvent, type FormEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter, LocationField, type PlaceValue, PlanLock } from '@/components';
import { useAllowed } from '@/hooks/billing';
import { useBookingTypeMutations } from '@/hooks/booking';
import { useCalendars } from '@/hooks/calendar';
import { useConfirmClose } from '@/hooks/confirm-close';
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
  const guard = useConfirmClose(onClose);
  useEffect(() => {
    if (opened) guard.resetDirty();
  }, [opened]);
  return (
    <FormDrawer
      opened={opened}
      onClose={onClose}
      guard={guard}
      title={t(type ? 'booking.form.editTitle' : 'booking.form.newTitle')}
      icon={<IconCalendarUser size={20} />}
    >
      <BookingTypeForm type={type} onCancel={guard.requestClose} onDone={guard.forceClose} onDirty={guard.markDirty} />
    </FormDrawer>
  );
}

function BookingTypeForm({
  type,
  onCancel,
  onDone,
  onDirty,
}: {
  type: BookingType | null;
  onCancel: () => void;
  onDone: () => void;
  onDirty: () => void;
}): JSX.Element {
  const approvalAllowed = useAllowed('bookingApproval');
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
        location: null,
        locationLat: null,
        locationLng: null,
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
  const set = (patch: Partial<BookingTypeInput>): void => {
    onDirty();
    setV((old) => ({ ...old, ...patch }));
  };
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
        <LocationField
          size="sm"
          value={{ location: v.location ?? '', lat: v.locationLat ?? null, lng: v.locationLng ?? null }}
          onChange={(place: PlaceValue): void =>
            set({
              location: place.location.trim() || null,
              locationLat: place.lat,
              locationLng: place.lng,
            })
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
          disabled={!approvalAllowed && !v.requiresApproval}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ requiresApproval: e.currentTarget.checked })}
        />
        {!approvalAllowed && <PlanLock feature="bookingApproval" />}
        <Switch
          label={t('booking.form.enabled')}
          description={t('booking.form.enabledHint')}
          checked={v.enabled}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ enabled: e.currentTarget.checked })}
        />
        {confirmDelete && (
          <Text size="sm" role="status">
            {t('booking.form.deleteWarning')}
          </Text>
        )}
        <FormFooter
          submitLabel={t('booking.form.save')}
          submitting={save.isPending}
          submitDisabled={!v.title.trim() || !v.slug || slugBad || !calendarId || v.hours.from >= v.hours.to}
          onCancel={onCancel}
          error={
            (save.error ?? remove.error) && t('booking.saveFailed', { message: (save.error ?? remove.error)?.message })
          }
          start={
            type && (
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
            )
          }
        />
      </Stack>
    </form>
  );
}
