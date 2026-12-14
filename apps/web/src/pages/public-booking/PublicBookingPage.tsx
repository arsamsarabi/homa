import { Button, Group, Loader, NativeSelect, Stack, Text, Title } from '@mantine/core';
import { useParams } from '@tanstack/react-router';
import { type ChangeEvent, type JSX, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { LocationPreview, QueryErrorAlert } from '@/components';
import { useBook, usePublicBookingType, usePublicSlots } from '@/hooks/booking';
import { GuestLayout } from '@/pages/guest-poll/GuestLayout';
import type { BookResult } from '@/schemas';
import { addMonths, type Month, monthOf, monthRange } from '@/services/booking';
import { browserTimeZone, timeZones, wallOf } from '@/services/zones';
import { BookingForm } from './BookingForm';
import { MonthPicker } from './MonthPicker';

/** A public booking page, /b/{username}/{slug}: no sign-in. Pick a day, a time, then give a name and email. */
export function PublicBookingPage(): JSX.Element {
  const { t } = useTranslation();
  const address = useParams({ from: '/b/$username/$slug' });
  const type = usePublicBookingType(address);
  const missing = type.error instanceof ApiError && type.error.status === 404;
  return (
    <GuestLayout>
      {type.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {missing && (
        <Stack>
          <Title order={1}>{t('publicBooking.missingTitle')}</Title>
          <Text>{t('publicBooking.missing')}</Text>
        </Stack>
      )}
      {type.error && !missing && (
        <QueryErrorAlert
          title={t('publicBooking.loadFailed')}
          error={type.error}
          onRetry={(): void => void type.refetch()}
        />
      )}
      {type.data && (
        <Stack>
          <Stack gap={4}>
            <Text c="dimmed">{type.data.ownerName}</Text>
            <Title order={1}>{type.data.title}</Title>
            <Text size="sm">{t('booking.minutes', { count: type.data.durationMinutes })}</Text>
            {type.data.description && <Text style={{ whiteSpace: 'pre-line' }}>{type.data.description}</Text>}
            {type.data.location && <Text size="sm">{type.data.location}</Text>}
            <LocationPreview location={type.data.location} lat={type.data.locationLat} lng={type.data.locationLng} />
          </Stack>
          <Picker address={address} requiresApproval={type.data.requiresApproval} />
        </Stack>
      )}
    </GuestLayout>
  );
}

function Picker({
  address,
  requiresApproval,
}: {
  address: { username: string; slug: string };
  requiresApproval: boolean;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const [tz, setTz] = useState(browserTimeZone);
  const first = useRef(monthOf(wallOf(new Date(), tz))).current;
  const [month, setMonth] = useState<Month>(first);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [done, setDone] = useState<BookResult | null>(null);
  const slots = usePublicSlots(address, { ...monthRange(month), tz });
  const book = useBook(address);
  const zones = useMemo(timeZones, []);
  const counts = useMemo(
    () => new Map((slots.data?.days ?? []).map((d) => [d.date, d.slots.length] as const)),
    [slots.data],
  );
  const locale = i18n.language === 'fa' ? 'fa-IR' : 'en-GB';
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: tz });
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone: tz });
  // A plain date: read in UTC.
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const times = slots.data?.days.find((d) => d.date === date)?.slots ?? [];

  if (done)
    return (
      <Stack role="status">
        <Title order={2}>{t(done.status === 'pending' ? 'publicBooking.requested' : 'publicBooking.booked')}</Title>
        <Text>{full.format(new Date(done.start))}</Text>
        <Text>{t(done.status === 'pending' ? 'publicBooking.requestedHint' : 'publicBooking.bookedHint')}</Text>
      </Stack>
    );

  if (slot)
    return (
      <BookingForm
        when={full.format(new Date(slot))}
        busy={book.isPending}
        error={book.error}
        onBack={(): void => {
          book.reset();
          setSlot(null);
        }}
        onSubmit={(v: { name: string; email: string; note: string }): void =>
          book.mutate(
            { start: slot, name: v.name, email: v.email, tz, ...(v.note && { note: v.note }) },
            {
              onSuccess: setDone,
              onError: (err: Error): void => {
                // Someone else just took it: show fresh times.
                if (err instanceof ApiError && err.status === 409) void slots.refetch();
              },
            },
          )
        }
      />
    );

  return (
    <Stack>
      {requiresApproval && <Text size="sm">{t('publicBooking.approvalNote')}</Text>}
      <NativeSelect
        label={t('publicBooking.timeZone')}
        data={zones}
        value={tz}
        onChange={(e: ChangeEvent<HTMLSelectElement>): void => {
          setTz(e.currentTarget.value);
          setDate(null);
        }}
      />
      {slots.error && (
        <QueryErrorAlert
          title={t('publicBooking.loadFailed')}
          error={slots.error}
          onRetry={(): void => void slots.refetch()}
        />
      )}
      <MonthPicker
        month={month}
        counts={counts}
        selected={date}
        loading={slots.isPending}
        canGoBack={month.year * 12 + month.month > first.year * 12 + first.month}
        onMonth={(step: -1 | 1): void => {
          setMonth(addMonths(month, step));
          setDate(null);
        }}
        onPick={setDate}
      />
      {date && (
        <Stack component="section" aria-labelledby="booking-times" gap="xs">
          <Title order={2} size="h4" id="booking-times">
            {t('publicBooking.timesFor', { date: day.format(new Date(`${date}T00:00:00Z`)) })}
          </Title>
          <Group gap="xs">
            {times.map((s) => (
              <Button key={s} variant="default" onClick={(): void => setSlot(s)}>
                {time.format(new Date(s))}
              </Button>
            ))}
          </Group>
        </Stack>
      )}
    </Stack>
  );
}
