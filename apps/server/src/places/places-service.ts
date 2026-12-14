// Place search and the map style/tiles. Outbound requests go only to the configured geocoder and
// tile hosts.
import { NotFoundError, UnavailableError } from '@homa/core';
import {
  assetUrl,
  decodeText,
  fetchOnHost,
  GEOCODER_POLICY,
  parseHostUrl,
  STYLE_POLICY,
  TILE_POLICY,
} from './host-fetch';
import { type PlaceHit, photonLang, placesFromPhoton } from './photon';
import { rewriteStyle } from './style';

export const DEFAULT_GEOCODER_URL = 'https://photon.komoot.io';
export const DEFAULT_MAP_TILE_URL = 'https://tiles.openfreemap.org';

export type MapSettings = {
  geocoderUrl: string;
  tileUrl: string;
  demo?: boolean;
};

const geocoderOrigin = (s: MapSettings): URL => parseHostUrl(s.geocoderUrl);

const tileBase = (s: MapSettings): URL => parseHostUrl(s.tileUrl);

/** Style JSON URL: the tile URL itself when it has a path, else OpenFreeMap's liberty style. */
export function styleUrl(tile: URL): URL {
  if (tile.pathname && tile.pathname !== '/') return tile;
  return new URL('/styles/liberty', tile);
}

const guardDemo = (s: MapSettings): void => {
  if (s.demo) throw new UnavailableError('Maps and place search are turned off in the demo');
};

export async function searchPlaces(s: MapSettings, q: string, lang?: string): Promise<PlaceHit[]> {
  guardDemo(s);
  const origin = geocoderOrigin(s);
  const url = new URL('/api/', origin);
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '8');
  const photon = photonLang(lang);
  if (photon) url.searchParams.set('lang', photon);
  const { bytes } = await fetchOnHost(origin, url, GEOCODER_POLICY);
  try {
    return placesFromPhoton(JSON.parse(decodeText(bytes)));
  } catch {
    throw new UnavailableError("The geocoder's answer couldn't be read");
  }
}

export async function geocodePlace(s: MapSettings, q: string, lang?: string): Promise<PlaceHit> {
  const hits = await searchPlaces(s, q, lang);
  const hit = hits[0];
  if (!hit) throw new NotFoundError();
  return hit;
}

export async function mapStyle(s: MapSettings, proxyPrefix: string): Promise<unknown> {
  guardDemo(s);
  const tile = tileBase(s);
  const origin = new URL(tile.origin);
  const { bytes } = await fetchOnHost(origin, styleUrl(tile), STYLE_POLICY);
  try {
    return rewriteStyle(JSON.parse(decodeText(bytes)), origin, proxyPrefix);
  } catch {
    throw new UnavailableError("The map style couldn't be read");
  }
}

export async function mapAsset(
  s: MapSettings,
  path: string,
): Promise<{ bytes: Uint8Array; contentType: string | null }> {
  guardDemo(s);
  const origin = new URL(tileBase(s).origin);
  return fetchOnHost(origin, assetUrl(origin, path), TILE_POLICY);
}
