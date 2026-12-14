// Coordinates stored beside a place's display name. ICS/CalDAV LOCATION stays the text; lat/lng
// are Homa-only, for the map. Both coordinates are set together, or both are null.
import { ValidationError } from '../errors';

export type PlaceCoords = { locationLat: number | null; locationLng: number | null };

const LAT = { min: -90, max: 90 } as const;
const LNG = { min: -180, max: 180 } as const;

const inRange = (n: number, min: number, max: number): boolean => Number.isFinite(n) && n >= min && n <= max;

/**
 * Validates a stored place. Empty location clears coordinates. A pair must be complete and in range.
 * Returns nulls when the place has no pin.
 */
export function placeCoords(
  location: string | null,
  lat: number | null | undefined,
  lng: number | null | undefined,
): PlaceCoords {
  if (!location) return { locationLat: null, locationLng: null };
  if (lat == null && lng == null) return { locationLat: null, locationLng: null };
  if (lat == null || lng == null) throw new ValidationError('Set both latitude and longitude, or neither');
  if (!inRange(lat, LAT.min, LAT.max)) throw new ValidationError('Latitude must be between -90 and 90');
  if (!inRange(lng, LNG.min, LNG.max)) throw new ValidationError('Longitude must be between -180 and 180');
  return { locationLat: lat, locationLng: lng };
}

/** True when a stored pin is usable on a map. */
export const hasPlacePin = (lat: number | null | undefined, lng: number | null | undefined): boolean =>
  lat != null && lng != null && inRange(lat, LAT.min, LAT.max) && inRange(lng, LNG.min, LNG.max);

export type StoredPlace = { location: string | null; locationLat: number | null; locationLng: number | null };

export type PlacePatch = {
  location?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
};

/**
 * Applies a place patch. Omitting every field keeps the stored pin. Changing the name without
 * coordinates clears the pin. Clearing the name clears the pin.
 */
export function applyPlacePatch(current: StoredPlace, patch: PlacePatch): StoredPlace {
  if (patch.location === undefined && patch.locationLat === undefined && patch.locationLng === undefined)
    return { location: current.location, locationLat: current.locationLat, locationLng: current.locationLng };
  const location = patch.location !== undefined ? patch.location : current.location;
  const lat =
    patch.locationLat !== undefined ? patch.locationLat : patch.location !== undefined ? null : current.locationLat;
  const lng =
    patch.locationLng !== undefined ? patch.locationLng : patch.location !== undefined ? null : current.locationLng;
  return { location, ...placeCoords(location, lat, lng) };
}
