// Search (9a): results for a query, how to label a hit's date, and where picking a hit goes.
import { keepPreviousData, type UseQueryResult, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { homaClient, unwrap } from '@/api';
import { useCalendarLocale, useDateFormats } from '@/hooks/locale';
import { useHomeZone } from '@/hooks/settings';
import { type SearchHit, SearchResultsSchema, type SearchType } from '@/schemas';
import { isoDate } from '@/services/dates';
import { wallOf } from '@/services/zones';

/** Shorter queries aren't sent; one letter matches almost everything. */
export const SEARCH_MIN_LENGTH = 2;

/** Results for `q` (trimmed), best first; idle until it has SEARCH_MIN_LENGTH characters. */
export const useSearchResults = (q: string, types: readonly SearchType[]): UseQueryResult<SearchHit[]> => {
  const term = q.trim();
  return useQuery({
    queryKey: ['search', term, types.join(',')],
    enabled: term.length >= SEARCH_MIN_LENGTH,
    // Keep the last results on screen while the next query loads, so the list doesn't flicker.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<SearchHit[]> =>
      SearchResultsSchema.parse(
        await unwrap(homaClient.GET('/search', { params: { query: { q: term, types: types.join(','), limit: 20 } } })),
      ).results,
  });
};

/** A hit's time as a wall time in the home zone (all-day ones keep their date). */
const wallTime = (hit: SearchHit, tz: string): Date | null => {
  if (!hit.when) return null;
  const at = new Date(hit.when);
  return hit.allDay ? at : wallOf(at, tz);
};

/** "Wednesday, 6 March 2030, 7:00" for a hit, or undefined when it has no date. */
export function useHitWhen(): (hit: SearchHit) => string | undefined {
  const tz = useHomeZone();
  const formats = useDateFormats(useCalendarLocale());
  return (hit: SearchHit): string | undefined => {
    const wall = wallTime(hit, tz);
    if (!wall) return undefined;
    const day = formats.fullDate.format(wall);
    return hit.allDay ? day : `${day}, ${formats.time.format(wall)}`;
  };
}

/**
 * Opens a hit: an event in the calendar's day view with its editor open, a task in its list with
 * the task drawer open, or a routine's page.
 * @example const open = useOpenSearchHit(); open(hit);
 */
export function useOpenSearchHit(): (hit: SearchHit) => void {
  const navigate = useNavigate();
  const tz = useHomeZone();
  return (hit: SearchHit): void => {
    if (hit.type === 'event') {
      const day = wallTime(hit, tz) ?? new Date(hit.start);
      void navigate({ to: '/', search: { view: 'day', date: isoDate(day), event: hit.id, at: hit.start } });
    } else if (hit.type === 'task') {
      const list = hit.done ? { list: 'completed' as const } : hit.projectId ? { project: hit.projectId } : {};
      void navigate({ to: '/tasks', search: { ...list, task: hit.id } });
    } else void navigate({ to: '/routines/$routineId', params: { routineId: hit.id } });
  };
}
