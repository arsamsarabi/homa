import { Alert, Button, Group, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { useGeocode } from '@/hooks/places';
import { LocationMap } from './LocationMap';
import { OpenInMaps } from './OpenInMaps';

export type LocationPreviewProps = {
  location: string | null | undefined;
  lat?: number | null;
  lng?: number | null;
};

/**
 * Map and Open in maps when a place has coordinates. Text-only places are geocoded for display;
 * a miss shows nothing extra, a failed lookup shows retry.
 */
export function LocationPreview({ location, lat, lng }: LocationPreviewProps): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const text = location?.trim() || null;
  const pinned = lat != null && lng != null;
  const geocode = useGeocode(text, i18n.language, Boolean(text) && !pinned);
  if (!text) return null;

  const pinLat = pinned ? lat : geocode.data?.lat;
  const pinLng = pinned ? lng : geocode.data?.lng;
  const hasPin = pinLat != null && pinLng != null;
  const miss = geocode.error instanceof ApiError && geocode.error.status === 404;

  return (
    <Stack gap="xs">
      {!pinned && geocode.isPending && (
        <Text size="xs" c="dimmed">
          {t('place.lookingUp')}
        </Text>
      )}
      {!pinned && geocode.error && !miss && (
        <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={16} aria-hidden />}>
          <Group justify="space-between" wrap="wrap" gap="xs">
            <Text size="sm">{t('place.lookupFailed')}</Text>
            <Button size="xs" variant="default" onClick={(): void => void geocode.refetch()}>
              {t('common.retry')}
            </Button>
          </Group>
        </Alert>
      )}
      {hasPin && (
        <>
          <LocationMap lat={pinLat} lng={pinLng} label={text} />
          <OpenInMaps lat={pinLat} lng={pinLng} name={text} />
        </>
      )}
    </Stack>
  );
}
