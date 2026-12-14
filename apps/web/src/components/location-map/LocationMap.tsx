import { Alert, Button, Group, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type JSX, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMapStyle } from '@/hooks/places';
import { absoluteMapStyle } from '@/services/maps';
import 'maplibre-gl/dist/maplibre-gl.css';
import classes from './LocationMap.module.css';

export type LocationMapProps = { lat: number; lng: number; label: string };

/** Interactive MapLibre map with a pin. Tiles come from Homa, not a third-party key in the browser. */
export function LocationMap({ lat, lng, label }: LocationMapProps): JSX.Element {
  const { t } = useTranslation();
  const style = useMapStyle(true);
  const host = useRef<HTMLDivElement>(null);
  const [tileError, setTileError] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!style.data || !host.current) return;
    let cancelled = false;
    let map: { remove: () => void } | undefined;
    setTileError(false);
    void import('maplibre-gl').then((mod) => {
      if (cancelled || !host.current) return;
      const instance = new mod.Map({
        container: host.current,
        style: absoluteMapStyle(style.data, window.location.origin) as
          | string
          | import('maplibre-gl').StyleSpecification,
        center: [lng, lat],
        zoom: 14,
        attributionControl: {},
      });
      instance.addControl(new mod.NavigationControl({ showCompass: false }), 'top-right');
      new mod.Marker({ color: 'var(--mantine-primary-color-filled)' }).setLngLat([lng, lat]).addTo(instance);
      let ready = false;
      instance.on('load', () => {
        ready = true;
      });
      instance.on('error', () => {
        // A missing sprite used to blank a map that still drew. Keep a map that has loaded.
        if (!cancelled && !ready) setTileError(true);
      });
      map = instance;
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [style.data, lat, lng, tick]);

  if (style.isPending) {
    return (
      <div className={classes.frame} aria-busy="true" role="status" aria-label={t('place.map')}>
        <Text size="xs" c="dimmed" p="sm">
          {t('place.loadingMap')}
        </Text>
      </div>
    );
  }

  if (style.error || tileError) {
    return (
      <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={16} aria-hidden />}>
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Text size="sm">{t('place.mapFailed')}</Text>
          <Button
            size="xs"
            variant="default"
            onClick={(): void => {
              setTileError(false);
              setTick((n) => n + 1);
              void style.refetch();
            }}
          >
            {t('common.retry')}
          </Button>
        </Group>
      </Alert>
    );
  }

  return <div ref={host} className={classes.frame} role="img" aria-label={t('place.mapOf', { name: label })} />;
}
