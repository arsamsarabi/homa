import { expect, test } from 'bun:test';
import { mapsLink } from './links';

test('builds Apple, Google and OpenStreetMap links for a pin', () => {
  expect(mapsLink('apple', 51.5, -0.12, 'The library')).toBe('https://maps.apple.com/?ll=51.5,-0.12&q=The%20library');
  expect(mapsLink('google', 51.5, -0.12, 'The library')).toBe(
    'https://www.google.com/maps/search/?api=1&query=51.5%2C-0.12',
  );
  expect(mapsLink('osm', 51.5, -0.12, 'The library')).toBe(
    'https://www.openstreetmap.org/?mlat=51.5&mlon=-0.12#map=16/51.5/-0.12',
  );
});
