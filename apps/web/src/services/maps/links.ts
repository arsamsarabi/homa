/** External map apps a person can open a pin in. */
export const MAP_APPS = ['apple', 'google', 'osm'] as const;
export type MapApp = (typeof MAP_APPS)[number];

const enc = (s: string): string => encodeURIComponent(s);

/** A URL that opens `lat,lng` in the chosen maps app, labelled with the place name. */
export function mapsLink(app: MapApp, lat: number, lng: number, name: string): string {
  const q = name.trim() || `${lat},${lng}`;
  switch (app) {
    case 'apple':
      return `https://maps.apple.com/?ll=${lat},${lng}&q=${enc(q)}`;
    case 'google':
      return `https://www.google.com/maps/search/?api=1&query=${enc(`${lat},${lng}`)}`;
    case 'osm':
      return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
  }
}
