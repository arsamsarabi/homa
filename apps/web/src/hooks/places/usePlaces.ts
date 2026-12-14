// Place search, geocode and the map style, through the Homa API. Components never call fetch.
import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type PlaceHit, PlaceHitSchema, PlaceSearchSchema } from '@/schemas';

const langOf = (language: string): 'en' | 'fa' => (language.startsWith('fa') ? 'fa' : 'en');

export const usePlaceSearch = (q: string, language: string, enabled: boolean): UseQueryResult<PlaceHit[]> =>
  useQuery({
    queryKey: ['places', 'search', q, language],
    enabled: enabled && q.trim().length >= 2,
    queryFn: async (): Promise<PlaceHit[]> =>
      PlaceSearchSchema.parse(
        await unwrap(homaClient.GET('/places/search', { params: { query: { q: q.trim(), lang: langOf(language) } } })),
      ).results,
  });

export const useGeocode = (q: string | null, language: string, enabled: boolean): UseQueryResult<PlaceHit> =>
  useQuery({
    queryKey: ['places', 'geocode', q, language],
    enabled: enabled && Boolean(q && q.trim().length >= 2),
    retry: false,
    queryFn: async (): Promise<PlaceHit> =>
      PlaceHitSchema.parse(
        await unwrap(
          homaClient.GET('/places/geocode', {
            params: { query: { q: (q ?? '').trim(), lang: langOf(language) } },
          }),
        ),
      ),
  });

export const useMapStyle = (enabled: boolean): UseQueryResult<unknown> =>
  useQuery({
    queryKey: ['maps', 'style'],
    enabled,
    retry: false,
    queryFn: async (): Promise<unknown> => {
      const res = await fetch('/api/maps/style');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? res.statusText);
      }
      return res.json();
    },
  });
