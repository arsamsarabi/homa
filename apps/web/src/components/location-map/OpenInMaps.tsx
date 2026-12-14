import { Button, Menu } from '@mantine/core';
import { IconMap } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { MAP_APPS, mapsLink } from '@/services/maps';

export type OpenInMapsProps = { lat: number; lng: number; name: string };

/** A short menu: Apple Maps, Google Maps or OpenStreetMap. */
export function OpenInMaps({ lat, lng, name }: OpenInMapsProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <Button size="xs" variant="default" leftSection={<IconMap size={14} aria-hidden />}>
          {t('place.openInMaps')}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {MAP_APPS.map((app) => (
          <Menu.Item key={app} component="a" href={mapsLink(app, lat, lng, name)} target="_blank" rel="noreferrer">
            {t(`place.apps.${app}`)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
