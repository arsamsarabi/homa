import { z } from 'zod';

export const PlaceHitSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  lat: z.number(),
  lng: z.number(),
});
export type PlaceHit = z.infer<typeof PlaceHitSchema>;

export const PlaceSearchSchema = z.object({ results: z.array(PlaceHitSchema) });
