// Place search (signed in) and public geocode/map tiles. Search needs a session; maps and geocode
// are public so guest poll and booking pages can draw a pin. The server fetches only the
// configured geocoder and tile hosts.
import { TooManyRequestsError } from '@homa/core';
import { createRoute, type OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { clientIp } from '@/http/client-ip';
import { errorResponses as errors, jsonContent, newApi } from '@/http/openapi';
import { fixedWindow } from '@/polls/rate-limit';
import { geocodePlace, type MapSettings, mapAsset, mapStyle, searchPlaces } from './places-service';
import { MapAssetQuery, PlaceHit, PlaceQuery, PlaceSearch } from './schemas';

const tags = ['Maps'];

const r = {
  search: createRoute({
    method: 'get',
    path: '/places/search',
    operationId: 'searchPlaces',
    tags,
    summary: 'Find places for a location field',
    request: { query: PlaceQuery },
    responses: {
      200: jsonContent(PlaceSearch, 'Best matches first'),
      400: errors[400],
      401: errors[401],
      503: errors[503],
    },
  }),
  geocode: createRoute({
    method: 'get',
    path: '/places/geocode',
    operationId: 'geocodePlace',
    tags,
    summary: 'The best match for a saved location name, so a map can be shown',
    security: [],
    request: { query: PlaceQuery },
    responses: {
      200: jsonContent(PlaceHit, 'The match'),
      400: errors[400],
      404: errors[404],
      429: errors[429],
      503: errors[503],
    },
  }),
  style: createRoute({
    method: 'get',
    path: '/maps/style',
    operationId: 'getMapStyle',
    tags,
    summary: 'MapLibre style JSON, with tile URLs pointing at this server',
    security: [],
    responses: { 200: { description: 'The style' }, 503: errors[503] },
  }),
  asset: createRoute({
    method: 'get',
    path: '/maps/asset',
    operationId: 'getMapAsset',
    tags,
    summary: 'A tile, glyph or sprite from the configured tile host',
    security: [],
    request: { query: MapAssetQuery },
    responses: { 200: { description: 'The asset' }, 400: errors[400], 429: errors[429], 503: errors[503] },
  }),
};

export type PlacesDeps = {
  auth: Auth;
  maps: MapSettings;
  trustedProxy?: boolean;
};

/** Places and maps. Without `deps` (the OpenAPI dump) search answers 401. */
export function placesApi(deps?: PlacesDeps): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  const publicLimit = fixedWindow(120, 60_000);
  const tileLimit = fixedWindow(2400, 60_000);
  const ipOf = (c: Context): string => clientIp(c, deps?.trustedProxy);

  app.use('/places/search', requireUser(deps?.auth));
  app.use('/places/geocode', async (c, next) => {
    if (!publicLimit(`g:${ipOf(c)}`)) throw new TooManyRequestsError();
    await next();
  });
  app.use('/maps/*', async (c, next) => {
    if (!tileLimit(`m:${ipOf(c)}`)) throw new TooManyRequestsError();
    await next();
  });

  const maps = (): MapSettings => {
    if (!deps) throw new Error('places ran without settings');
    return deps.maps;
  };

  // MapLibre appends .json and .png, so the sprite URL is a path, not the query asset route.
  app.get('/maps/sprite/*', async (c) => {
    const marker = '/maps/sprite';
    const path = c.req.path.slice(c.req.path.indexOf(marker) + marker.length) || '/';
    const asset = await mapAsset(maps(), path);
    const bytes = new Uint8Array(asset.bytes.byteLength);
    bytes.set(asset.bytes);
    return c.body(bytes, 200, {
      'content-type': asset.contentType ?? 'application/octet-stream',
      'cache-control': 'public, max-age=86400',
    });
  });

  return app
    .openapi(r.search, async (c) => {
      const { q, lang } = c.req.valid('query');
      return c.json({ results: await searchPlaces(maps(), q, lang) }, 200);
    })
    .openapi(r.geocode, async (c) => {
      const { q, lang } = c.req.valid('query');
      return c.json(await geocodePlace(maps(), q, lang), 200);
    })
    .openapi(r.style, async (c) => c.json(await mapStyle(maps(), '/api/maps/asset'), 200))
    .openapi(r.asset, async (c) => {
      const asset = await mapAsset(maps(), c.req.valid('query').path);
      const bytes = new Uint8Array(asset.bytes.byteLength);
      bytes.set(asset.bytes);
      return c.body(bytes, 200, {
        'content-type': asset.contentType ?? 'application/octet-stream',
        'cache-control': 'public, max-age=86400',
      });
    });
}
