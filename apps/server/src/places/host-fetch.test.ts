import { expect, test } from 'bun:test';
import { ValidationError } from '@homa/core';
import { assetUrl, parseHostUrl } from './host-fetch';

test('asset paths stay on the configured host', () => {
  const origin = parseHostUrl('https://tiles.openfreemap.org');
  expect(assetUrl(origin, '/planet/1/2/3.pbf').href).toBe('https://tiles.openfreemap.org/planet/1/2/3.pbf');
  expect(() => assetUrl(origin, 'https://evil.example/x')).toThrow(ValidationError);
  expect(() => assetUrl(origin, '//evil.example/x')).toThrow(ValidationError);
  expect(() => assetUrl(origin, '/../secret')).toThrow(ValidationError);
});

test('operator URLs must be http(s) without a password', () => {
  expect(parseHostUrl('https://photon.komoot.io').origin).toBe('https://photon.komoot.io');
  expect(() => parseHostUrl('file:///tmp/x')).toThrow(ValidationError);
  expect(() => parseHostUrl('https://user:pass@photon.komoot.io')).toThrow(ValidationError);
});
