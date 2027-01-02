import { Badge, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryErrorAlert } from '@/components';
import { useBookingTypes } from '@/hooks/booking';
import { isolate } from '@/lib/i18n';
import type { BookingType } from '@/schemas';
import { bookingLink } from './links';

type Props = { username: string | null; onEdit: (t: BookingType) => void };

/** Your booking types, each with its public link (Copy) and Edit. */
export function BookingTypesSection({ username, onEdit }: Props): JSX.Element {
  const { t } = useTranslation();
  const types = useBookingTypes();
  const [copied, setCopied] = useState<string | null>(null);
  // The clipboard is missing on plain http; the link stays on screen to copy by hand.
  const copy = async (bt: BookingType, link: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(link);
      setCopied(bt.id);
    } catch {
      setCopied(null);
    }
  };
  return (
    <Stack component="section" aria-labelledby="booking-types">
      <Title order={2} size="h3" id="booking-types">
        {t('booking.types')}
      </Title>
      {types.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {types.error && (
        <QueryErrorAlert
          title={t('booking.loadFailed')}
          error={types.error}
          onRetry={(): void => void types.refetch()}
        />
      )}
      {types.data?.length === 0 && <Text c="dimmed">{t('booking.noTypes')}</Text>}
      {types.data?.map((bt) => {
        const link = username ? bookingLink(window.location.origin, username, bt.slug) : null;
        return (
          <Paper key={bt.id} withBorder p="md">
            <Group justify="space-between" align="flex-start" wrap="nowrap">
              <Stack gap={4}>
                <Group gap="xs">
                  <Text fw={600}>{isolate(bt.title)}</Text>
                  <Badge variant="light">{t('booking.minutes', { count: bt.durationMinutes })}</Badge>
                  {bt.requiresApproval && <Badge variant="outline">{t('booking.approval')}</Badge>}
                  {bt.overLimit && (
                    <Badge color="gray" variant="filled">
                      {t('billing.overLimit')}
                    </Badge>
                  )}
                  {!bt.enabled && (
                    <Badge color="gray" variant="filled">
                      {t('booking.off')}
                    </Badge>
                  )}
                </Group>
                {link && (
                  <Text size="sm" c="dimmed" dir="ltr" style={{ wordBreak: 'break-all' }}>
                    {link}
                  </Text>
                )}
                <Text size="xs" c="dimmed" role="status">
                  {copied === bt.id ? t('booking.copied') : ''}
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {link && (
                  <Button
                    size="xs"
                    variant="default"
                    aria-label={t('booking.copyLinkFor', { title: bt.title })}
                    onClick={(): void => void copy(bt, link)}
                  >
                    {t('booking.copyLink')}
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="subtle"
                  aria-label={t('booking.editType', { title: bt.title })}
                  onClick={(): void => onEdit(bt)}
                >
                  {t('booking.edit')}
                </Button>
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
