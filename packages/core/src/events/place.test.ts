import { expect, test } from 'bun:test';
import { ValidationError } from '../errors';
import { applyPlacePatch, hasPlacePin, placeCoords } from './place';

test('free text stores no coordinates', () => {
  expect(placeCoords('Room 4', null, null)).toEqual({ locationLat: null, locationLng: null });
  expect(placeCoords(null, 51.5, -0.1)).toEqual({ locationLat: null, locationLng: null });
});

test('a pick stores the pair', () => {
  expect(placeCoords('The library', 51.5, -0.12)).toEqual({ locationLat: 51.5, locationLng: -0.12 });
});

test('a half pair or out-of-range value is refused', () => {
  expect(() => placeCoords('Here', 51.5, null)).toThrow(ValidationError);
  expect(() => placeCoords('Here', 91, 0)).toThrow(ValidationError);
  expect(() => placeCoords('Here', 0, 181)).toThrow(ValidationError);
});

test('a patch that leaves the place alone returns only the place', () => {
  const current = { location: 'Library', locationLat: null, locationLng: null, summary: 'Book club' };
  expect(applyPlacePatch(current, {})).toEqual({
    location: 'Library',
    locationLat: null,
    locationLng: null,
  });
});

test('hasPlacePin accepts a usable pair', () => {
  expect(hasPlacePin(51.5, -0.12)).toBe(true);
  expect(hasPlacePin(null, null)).toBe(false);
  expect(hasPlacePin(91, 0)).toBe(false);
});
