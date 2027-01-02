// Runtime schemas for routines and their runs (sessions in the UI) as the API returns them, and
// the routines route's search params (?filter=paused).
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });

export const TIMES_OF_DAY = ['any', 'morning', 'afternoon', 'evening', 'custom'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export const RoutineRunSchema = z.object({
  id: z.string(),
  routineId: z.string(),
  eventId: z.string().nullable(),
  start: isoDateTime,
  end: isoDateTime,
  status: z.enum(['open', 'done', 'skipped']),
  /** Open, and ended more than 24 hours ago. */
  missed: z.boolean(),
  checkedAt: isoDateTime.nullable(),
  completionNote: z.string().nullable().default(null),
});
export type RoutineRun = z.infer<typeof RoutineRunSchema>;
export type RunStatus = RoutineRun['status'];
export const RoutineRunListSchema = z.array(RoutineRunSchema);

export const RoutineSchema = z.object({
  id: z.string(),
  overLimit: z.boolean().optional(),
  title: z.string(),
  color: z.string(),
  notes: z.string().nullable(),
  durationMinutes: z.number().int(),
  perWeek: z.number().int(),
  /** Allowed weekdays as bits, bit 0 = Sunday. */
  days: z.number().int(),
  timeOfDay: z.enum(TIMES_OF_DAY),
  /** A custom window, minutes after midnight. */
  windowFrom: z.number().int().nullable(),
  windowTo: z.number().int().nullable(),
  calendarId: z.string().nullable(),
  reminderMinutes: z.number().int().nullable(),
  participants: z.array(z.string()),
  nudge: z.boolean(),
  tz: z.string(),
  pausedAt: isoDateTime.nullable(),
  archivedAt: isoDateTime.nullable(),
  stats: z.object({
    thisWeek: z.object({ done: z.number().int(), target: z.number().int() }),
    currentStreak: z.number().int(),
    bestStreak: z.number().int(),
    /** The last 12 weeks, oldest first, ending with this week. */
    weeks: z.array(
      z.object({ start: z.iso.date(), done: z.number().int(), skipped: z.number().int(), missed: z.number().int() }),
    ),
  }),
  nextRun: RoutineRunSchema.nullable(),
  /** Sessions this week is short of the target, for lack of room. */
  unplacedThisWeek: z.number().int(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Routine = z.infer<typeof RoutineSchema>;
export const RoutineListSchema = z.array(RoutineSchema);

export const ROUTINE_FILTERS = ['active', 'paused', 'archived'] as const;
export type RoutineFilter = (typeof ROUTINE_FILTERS)[number];

/** A bad filter falls back to Active instead of failing the route. */
export const RoutinesSearchSchema = z.object({ filter: z.enum(ROUTINE_FILTERS).optional().catch(undefined) });
export type RoutinesSearch = z.infer<typeof RoutinesSearchSchema>;
