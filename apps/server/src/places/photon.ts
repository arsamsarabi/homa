// Maps a Photon GeoJSON search result to Homa's place suggestions. Names follow the requested
// language when Photon has one; otherwise the local name is kept.
export type PlaceHit = {
  id: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
};

type PhotonProps = {
  osm_id?: number | string;
  osm_type?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  city?: string;
  town?: string;
  village?: string;
  state?: string;
  country?: string;
  postcode?: string;
};

type PhotonFeature = {
  geometry?: { coordinates?: unknown };
  properties?: PhotonProps;
};

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Builds a one-line label from Photon properties, falling back to the place name. */
export function placeLabel(p: PhotonProps): string {
  const name = text(p.name);
  const street = [text(p.housenumber), text(p.street)].filter(Boolean).join(' ');
  const locality = text(p.city) ?? text(p.town) ?? text(p.village);
  const parts = [name, street && street !== name ? street : undefined, locality, text(p.state), text(p.country)].filter(
    (x): x is string => Boolean(x),
  );
  return [...new Set(parts)].join(', ') || name || street || locality || '';
}

/** Turns Photon's FeatureCollection into place hits. Drops features without a name or coordinates. */
export function placesFromPhoton(body: unknown): PlaceHit[] {
  if (!body || typeof body !== 'object' || !('features' in body) || !Array.isArray(body.features)) return [];
  const out: PlaceHit[] = [];
  for (const raw of body.features) {
    const f = raw as PhotonFeature;
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = num(coords[0]);
    const lat = num(coords[1]);
    if (lat === undefined || lng === undefined) continue;
    const props = f.properties ?? {};
    const name = text(props.name) ?? placeLabel(props);
    if (!name) continue;
    const id = [props.osm_type, props.osm_id, lat, lng].filter((x) => x !== undefined).join(':');
    out.push({ id: id || `${lat},${lng}`, name, label: placeLabel(props) || name, lat, lng });
  }
  return out;
}

/** Photon `lang` for the interface language. Photon has no Farsi names, so `fa` asks for the default. */
export const photonLang = (lang: string | undefined): string | undefined => {
  if (lang === 'en' || lang === 'de' || lang === 'fr' || lang === 'it') return lang;
  return undefined;
};
