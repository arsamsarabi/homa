import { z } from '@hono/zod-openapi';

export const PlaceQuery = z.object({
  q: z.string().trim().min(2).max(200),
  lang: z.enum(['en', 'fa']).optional(),
});

export const PlaceHit = z
  .object({
    id: z.string(),
    name: z.string(),
    label: z.string(),
    lat: z.number(),
    lng: z.number(),
  })
  .openapi('PlaceHit');

export const PlaceSearch = z.object({ results: z.array(PlaceHit) }).openapi('PlaceSearch');

export const MapAssetQuery = z.object({
  path: z.string().min(1).max(500).openapi({ description: 'A path on the configured tile host, starting with /' }),
});
