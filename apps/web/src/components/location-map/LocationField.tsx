import { Alert, Autocomplete, Button, Group, type OptionsFilter, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type JSX, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaceSearch } from '@/hooks/places';
import type { PlaceHit } from '@/schemas';
import { LocationPreview } from './LocationPreview';

export type PlaceValue = { location: string; lat: number | null; lng: number | null };

export type LocationFieldProps = {
  value: PlaceValue;
  onChange: (v: PlaceValue) => void;
  readOnly?: boolean;
  size?: 'xs' | 'sm';
  /** Named inputs so an editor can still submit with FormData. */
  named?: boolean;
};

/** Location lookup: type freely, or pick a suggestion to store the name and coordinates. */
export function LocationField({ value, onChange, readOnly, size = 'xs', named }: LocationFieldProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const [pickedLabel, setPickedLabel] = useState<string | null>(
    value.lat != null && value.lng != null ? value.location : null,
  );
  const search = usePlaceSearch(value.location, i18n.language, !readOnly);
  const data = useMemo(() => (search.data ?? []).map((h) => ({ value: h.id, label: h.label })), [search.data]);
  const byId = useMemo(() => new Map((search.data ?? []).map((h) => [h.id, h])), [search.data]);
  const keepAll = (input: Parameters<OptionsFilter>[0]): ReturnType<OptionsFilter> => input.options;

  const setText = (location: string): void => {
    const hit = (search.data ?? []).find((h) => h.id === location || h.label === location || h.name === location);
    if (hit) {
      setPickedLabel(hit.name);
      onChange({ location: hit.name, lat: hit.lat, lng: hit.lng });
      return;
    }
    if (pickedLabel && location === pickedLabel) {
      onChange({ ...value, location });
      return;
    }
    setPickedLabel(null);
    onChange({ location, lat: null, lng: null });
  };

  const pick = (id: string): void => {
    const hit: PlaceHit | undefined = byId.get(id) ?? (search.data ?? []).find((h) => h.label === id || h.name === id);
    if (!hit) return;
    setPickedLabel(hit.name);
    onChange({ location: hit.name, lat: hit.lat, lng: hit.lng });
  };

  return (
    <Stack gap="xs">
      <Autocomplete
        name={named ? 'location' : undefined}
        label={t('editor.location')}
        size={size}
        maxLength={500}
        value={value.location}
        data={data}
        readOnly={readOnly}
        onChange={setText}
        onOptionSubmit={pick}
        filter={keepAll}
        comboboxProps={{ withinPortal: true }}
      />
      {named && (
        <>
          <input type="hidden" name="locationLat" value={value.lat ?? ''} />
          <input type="hidden" name="locationLng" value={value.lng ?? ''} />
        </>
      )}
      {search.error && value.location.trim().length >= 2 && !readOnly && (
        <Alert color="red" role="alert" variant="light" icon={<IconAlertTriangle size={16} aria-hidden />}>
          <Group justify="space-between" wrap="wrap" gap="xs">
            <Text size="sm">{t('place.searchFailed')}</Text>
            <Button size="xs" variant="default" onClick={(): void => void search.refetch()}>
              {t('common.retry')}
            </Button>
          </Group>
        </Alert>
      )}
      <LocationPreview location={value.location || null} lat={value.lat} lng={value.lng} />
    </Stack>
  );
}

/** Reads named location fields from a form submit. */
export function placeFromForm(form: FormData): PlaceValue {
  const location = String(form.get('location') ?? '').trim();
  const latRaw = String(form.get('locationLat') ?? '');
  const lngRaw = String(form.get('locationLng') ?? '');
  const lat = latRaw === '' ? null : Number(latRaw);
  const lng = lngRaw === '' ? null : Number(lngRaw);
  const pin = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  return { location, lat: pin ? lat : null, lng: pin ? lng : null };
}

export type LocationTextProps = {
  name?: string;
  defaultValue?: string;
  defaultLat?: number | null;
  defaultLng?: number | null;
  readOnly?: boolean;
  size?: 'xs' | 'sm';
  onDirty?: () => void;
};

/** Uncontrolled wrapper for editors that still submit with FormData. */
export function LocationText({
  name = 'location',
  defaultValue = '',
  defaultLat = null,
  defaultLng = null,
  readOnly,
  size = 'xs',
  onDirty,
}: LocationTextProps): JSX.Element {
  const [value, setValue] = useState<PlaceValue>({
    location: defaultValue,
    lat: defaultLat,
    lng: defaultLng,
  });
  return (
    <LocationField
      named={name === 'location'}
      size={size}
      readOnly={readOnly}
      value={value}
      onChange={(v: PlaceValue): void => {
        onDirty?.();
        setValue(v);
      }}
    />
  );
}
