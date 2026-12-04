// Runtime schemas for search results (9a) as the API returns them, and the search page's params
// (?q=dentist&types=events,tasks).
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });

export const SEARCH_TYPES = ['events', 'tasks', 'routines'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

const base = {
  id: z.string(),
  title: z.string(),
  /** Where the words were found; null for events on shared calendars. */
  snippet: z.string().nullable(),
  /** All day: a UTC midnight naming a date. */
  allDay: z.boolean(),
};

export const SearchHitSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('event'), ...base, when: isoDateTime, calendarId: z.string(), start: isoDateTime }),
  z.object({
    type: z.literal('task'),
    ...base,
    when: isoDateTime.nullable(),
    projectId: z.string().nullable(),
    done: z.boolean(),
  }),
  z.object({ type: z.literal('routine'), ...base, when: isoDateTime.nullable() }),
]);
export type SearchHit = z.infer<typeof SearchHitSchema>;
export const SearchResultsSchema = z.object({ results: z.array(SearchHitSchema) });

export const SearchPageSchema = z.object({
  q: z.string().max(200).optional().catch(undefined),
  types: z
    .string()
    .regex(/^(events|tasks|routines)(,(events|tasks|routines))*$/)
    .optional()
    .catch(undefined),
});
export type SearchPageSearch = z.infer<typeof SearchPageSchema>;
