import { Alert, Anchor, Button, Container, Group, Stack, Title } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageBreadcrumbs } from '@/components';
import { useSettings } from '@/hooks/settings';
import type { BookingType } from '@/schemas';
import { BookingsSection } from './BookingsSection';
import { BookingTypeDrawer } from './BookingTypeDrawer';
import { BookingTypesSection } from './BookingTypesSection';

/** Booking (9c): your booking types with their public links, and the bookings coming up. */
export function BookingPage(): JSX.Element {
  const { t } = useTranslation();
  const username = useSettings().data?.username ?? null;
  // `undefined`: the drawer is closed; null: a new type; a type: editing it.
  const [editing, setEditing] = useState<BookingType | null | undefined>(undefined);
  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Stack>
          <PageBreadcrumbs trail={[{ label: t('booking.title') }]} />
          <Group justify="space-between">
            <Title order={1}>{t('booking.title')}</Title>
            <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={(): void => setEditing(null)}>
              {t('booking.new')}
            </Button>
          </Group>
          {username === null && (
            <Alert color="yellow">
              {t('booking.noUsername')}{' '}
              <Anchor component={Link} to="/settings">
                {t('booking.openSettings')}
              </Anchor>
            </Alert>
          )}
        </Stack>
        <BookingTypesSection username={username} onEdit={setEditing} />
        <BookingsSection />
      </Stack>
      <BookingTypeDrawer
        opened={editing !== undefined}
        type={editing ?? null}
        onClose={(): void => setEditing(undefined)}
      />
    </Container>
  );
}
