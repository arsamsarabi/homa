// Request and response schemas for search (9a).
import { z } from '@hono/zod-openapi';

export const SEARCH_TYPES = ['events', 'tasks', 'routines'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const SearchQuery = z.object({
  q: z.string().trim().min(1).max(200).openapi({ description: 'Words to find; each matches as a prefix' }),
  types: z
    .string()
    .regex(/^(events|tasks|routines)(,(events|tasks|routines))*$/, 'a comma list of events, tasks and routines')
    .optional()
    .transform((v): SearchType[] => (v ? [...new Set(v.split(','))] : [...SEARCH_TYPES]) as SearchType[])
    .openapi({ description: 'Default: all three', example: 'events,tasks' }),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const Base = {
  id: z.uuid(),
  title: z.string(),
  snippet: z.string().nullable().openapi({ description: 'Where the words were found; null for shared events' }),
  when: z.iso.datetime().nullable(),
  allDay: z.boolean().openapi({ description: '`when` is a UTC midnight naming a date' }),
};

const EventHit = z
  .object({
    type: z.literal('event'),
    ...Base,
    when: z.iso.datetime().openapi({ description: "The next occurrence that hasn't ended, else the last one" }),
    calendarId: z.uuid(),
    start: z.iso.datetime().openapi({ description: 'That occurrence, to open it in the calendar' }),
  })
  .openapi('EventSearchHit');
const TaskHit = z
  .object({
    type: z.literal('task'),
    ...Base,
    when: z.iso.datetime().nullable().openapi({ description: 'The due date (all day) or due time' }),
    projectId: z.uuid().nullable(),
    done: z.boolean(),
  })
  .openapi('TaskSearchHit');
const RoutineHit = z
  .object({
    type: z.literal('routine'),
    ...Base,
    when: z.iso.datetime().nullable().openapi({ description: 'The next session' }),
  })
  .openapi('RoutineSearchHit');

export const SearchHit = z.discriminatedUnion('type', [EventHit, TaskHit, RoutineHit]).openapi('SearchHit');
export type SearchHit = z.infer<typeof SearchHit>;
export const SearchResults = z.object({ results: z.array(SearchHit) }).openapi('SearchResults');
