import { expect, test } from 'bun:test';
import { photonLang, placeLabel, placesFromPhoton } from './photon';

test('maps a Photon feature to a named place with coordinates', () => {
  const hits = placesFromPhoton({
    features: [
      {
        geometry: { coordinates: [-0.1278, 51.5074] },
        properties: { osm_type: 'N', osm_id: 1, name: 'Trafalgar Square', city: 'London', country: 'United Kingdom' },
      },
    ],
  });
  expect(hits).toEqual([
    {
      id: 'N:1:51.5074:-0.1278',
      name: 'Trafalgar Square',
      label: 'Trafalgar Square, London, United Kingdom',
      lat: 51.5074,
      lng: -0.1278,
    },
  ]);
});

test('falls back to street and city when the feature has no name', () => {
  expect(placeLabel({ street: 'High Street', city: 'Oxford' })).toBe('High Street, Oxford');
  const hits = placesFromPhoton({
    features: [{ geometry: { coordinates: [-1.25, 51.75] }, properties: { street: 'High Street', city: 'Oxford' } }],
  });
  expect(hits[0]?.name).toBe('High Street, Oxford');
});

test('drops features without coordinates or a usable name', () => {
  expect(placesFromPhoton({ features: [{ properties: { name: 'Nowhere' } }] })).toEqual([]);
  expect(placesFromPhoton({ features: [{ geometry: { coordinates: [0, 0] }, properties: {} }] })).toEqual([]);
  expect(placesFromPhoton({})).toEqual([]);
});

test('Photon language follows English and otherwise uses the default names', () => {
  expect(photonLang('en')).toBe('en');
  expect(photonLang('fa')).toBeUndefined();
  expect(photonLang(undefined)).toBeUndefined();
});
