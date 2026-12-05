import { Alert, Badge, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert } from '@/components';
import { type BookingAction, useBookingAction, useBookings } from '@/hooks/booking';
import { useHomeZone } from '@/hooks/settings';
import { isolate } from '@/lib/i18n';
import type { Booking } from '@/schemas';

/** Bookings coming up: Approve and Decline for pending ones, Cancel (asked first) for any. */
export function BookingsSection(): JSX.Element {
  const { t, i18n } = useTranslation();
  const bookings = useBookings();
  const act = useBookingAction();
  const tz = useHomeZone();
  const [confirming, setConfirming] = useState<string | null>(null);
  const when = new Intl.DateTimeFormat(i18n.language === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: tz,
  });
  const run = (b: Booking, action: BookingAction): void =>
    act.mutate({ id: b.id, action }, { onSettled: (): void => setConfirming(null) });
  const who = (b: Booking): { name: string; title: string } => ({ name: b.guestName, title: b.typeTitle });
  return (
    <Stack component="section" aria-labelledby="upcoming-bookings">
      <Title order={2} size="h3" id="upcoming-bookings">
        {t('booking.upcoming')}
      </Title>
      {act.error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('booking.actionFailed', { message: act.error.message })}
        </Alert>
      )}
      {bookings.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {bookings.error && (
        <QueryErrorAlert
          title={t('booking.loadFailed')}
          error={bookings.error}
          onRetry={(): void => void bookings.refetch()}
        />
      )}
      {bookings.data?.length === 0 && <Text c="dimmed">{t('booking.noBookings')}</Text>}
      {bookings.data?.map((b) => (
        <Paper key={b.id} withBorder p="md" radius="md">
          <Stack gap="xs">
            <Group justify="space-between" align="flex-start" wrap="nowrap">
              <Stack gap={2}>
                <Group gap="xs">
                  <Text fw={600}>{t('booking.withGuest', { title: b.typeTitle, name: b.guestName })}</Text>
                  {b.status === 'pending' && <Badge color="yellow">{t('booking.pending')}</Badge>}
                </Group>
                <Text size="sm">{when.format(new Date(b.start))}</Text>
                <Text size="sm" c="dimmed">
                  {isolate(b.guestEmail)}
                </Text>
                {b.note && <Text size="sm">{b.note}</Text>}
              </Stack>
              {confirming !== b.id && (
                <Group gap="xs" wrap="nowrap">
                  {b.status === 'pending' && (
                    <>
                      <Button
                        size="xs"
                        aria-label={t('booking.approveFor', who(b))}
                        onClick={(): void => run(b, 'approve')}
                      >
                        {t('booking.approve')}
                      </Button>
                      <Button
                        size="xs"
                        variant="default"
                        aria-label={t('booking.declineFor', who(b))}
                        onClick={(): void => run(b, 'decline')}
                      >
                        {t('booking.decline')}
                      </Button>
                    </>
                  )}
                  {b.status === 'confirmed' && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      aria-label={t('booking.cancelFor', who(b))}
                      onClick={(): void => setConfirming(b.id)}
                    >
                      {t('booking.cancel')}
                    </Button>
                  )}
                </Group>
              )}
            </Group>
            {confirming === b.id && (
              <Group gap="xs" justify="flex-end">
                <Text size="sm">{t('booking.cancelWarning', { name: b.guestName })}</Text>
                <Button size="xs" variant="default" onClick={(): void => setConfirming(null)}>
                  {t('booking.keep')}
                </Button>
                <Button size="xs" color="red" loading={act.isPending} onClick={(): void => run(b, 'cancel')}>
                  {t('booking.cancelConfirm')}
                </Button>
              </Group>
            )}
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
