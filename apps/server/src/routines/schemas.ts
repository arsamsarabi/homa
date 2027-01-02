// Request and response schemas for routines and their runs (8a).
import { REMINDER_LIMITS } from '@homa/core';
import { z } from '@hono/zod-openapi';
import { Tz } from '@/reminders';

const Color = z.string().regex(/^#[0-9a-f]{6}$/i, 'a hex color like #7d7fa3');
const When = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const TimeOfDay = z.enum(['any', 'morning', 'afternoon', 'evening', 'custom']).openapi({
  description: 'any 07:00–22:00, morning 06:00–12:00, afternoon 12:00–17:00, evening 17:00–22:00, or custom',
});
const RunStatus = z.enum(['open', 'done', 'skipped']);
const Minutes = z.int().min(0).max(1440);

export const RoutineRun = z
  .object({
    id: z.uuid(),
    routineId: z.uuid(),
    eventId: z.uuid().nullable().openapi({ description: 'Null once its event is deleted' }),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    status: RunStatus,
    missed: z.boolean().openapi({ description: 'Open, and ended more than 24 hours ago' }),
    checkedAt: z.iso.datetime().nullable(),
    completionNote: z.string().nullable().openapi({ description: 'Optional note after the session is done' }),
  })
  .openapi('RoutineRun', { description: 'One time you do a routine (a session)' });

const RoutineStats = z
  .object({
    thisWeek: z.object({ done: z.int(), target: z.int() }),
    currentStreak: z.int().openapi({ description: 'Weeks in a row that met the target' }),
    bestStreak: z.int(),
    weeks: z
      .array(z.object({ start: z.iso.date(), done: z.int(), skipped: z.int(), missed: z.int() }))
      .openapi({ description: 'The last 12 weeks, oldest first, ending with this week' }),
  })
  .openapi('RoutineStats');

export const Routine = z
  .object({
    id: z.uuid(),
    title: z.string(),
    color: z.string(),
    notes: z.string().nullable(),
    durationMinutes: z.int(),
    perWeek: z.int(),
    days: z.int().openapi({ description: 'Allowed weekdays as bits, bit 0 = Sunday' }),
    timeOfDay: TimeOfDay,
    windowFrom: z.int().nullable().openapi({ description: 'Custom window start, minutes after midnight' }),
    windowTo: z.int().nullable(),
    calendarId: z.uuid().nullable().openapi({ description: 'Null once its calendar is deleted' }),
    reminderMinutes: z.int().nullable(),
    participants: z.array(z.string()).openapi({ description: 'User ids, as notes only' }),
    nudge: z.boolean().openapi({ description: 'Ask "Did you do it?" after each session' }),
    tz: z.string().openapi({ description: 'The IANA zone its weeks and time of day are in' }),
    pausedAt: z.iso.datetime().nullable(),
    archivedAt: z.iso.datetime().nullable(),
    stats: RoutineStats,
    nextRun: RoutineRun.nullable().openapi({ description: "The next open session that hasn't ended" }),
    unplacedThisWeek: z.int().openapi({ description: 'Sessions this week is short of the target (no room)' }),
    overLimit: z.boolean().openapi({ description: 'Over your plan: no new sessions are placed' }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi('Routine');

const RoutineFields = z.object({
  title: z.string().trim().min(1).max(200),
  color: Color,
  notes: z.string().max(5000).nullable(),
  durationMinutes: z.int().min(5).max(720),
  perWeek: z.int().min(1).max(14),
  days: z.int().min(1).max(127),
  timeOfDay: TimeOfDay,
  windowFrom: Minutes.nullable(),
  windowTo: Minutes.nullable(),
  calendarId: z.uuid(),
  reminderMinutes: z.int().min(0).max(REMINDER_LIMITS.maxMinutes).nullable(),
  participants: z.array(z.string().min(1).max(200)).max(50),
  nudge: z.boolean(),
  tz: Tz,
});

export const RoutineInput = RoutineFields.partial()
  .required({ title: true, durationMinutes: true, perWeek: true, calendarId: true })
  .openapi('RoutineInput', {
    description:
      "Omitted fields: every day, any time, no reminder, nudges on, and your home time zone (a 400 if you haven't set one)",
  });
export const RoutinePatch = RoutineFields.partial()
  .extend({ paused: z.boolean(), archived: z.boolean() })
  .partial()
  .openapi('RoutinePatch');

export const RunPatch = z
  .object({
    status: RunStatus.optional(),
    completionNote: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
  })
  .refine((v) => v.status !== undefined || v.completionNote !== undefined, 'nothing to change')
  .openapi('RoutineRunPatch', {
    description: 'Mark the session, or add, edit or clear its completion note. Either field can be sent alone.',
  });
export const RunsQuery = z.object({ from: When.optional(), to: When.optional() });
export const Id = z.object({ id: z.uuid() });
export const RunDeleteQuery = z.object({
  refill: z
    .enum(['true', 'false'])
    .optional()
    .openapi({ description: "true: drop the session and place another in its week if there's room" }),
});
export const RefillResult = z
  .object({ placed: z.boolean().openapi({ description: 'A replacement session was placed' }) })
  .openapi('RoutineRunRefill');
