// Request and response schemas for the planning wizard (8b).
import { z } from '@hono/zod-openapi';
import { Tz } from '@/reminders';
import { PlanningHours } from '@/settings';

/** At most this many tasks in one plan. */
export const PLAN_MAX_TASKS = 50;
/** The longest range, in days. */
export const PLAN_MAX_DAYS = 31;

const Day = z.iso.date().openapi({ example: '2026-12-07' });
const When = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const Instant = z.iso.datetime();
const Interval = z.object({ start: Instant, end: Instant });
const Estimate = z.int().min(15).max(240).nullable();

export const PlanPreviewInput = z
  .object({
    range: z.object({ from: Day, to: Day }).openapi({ description: `Inclusive days in tz, at most ${PLAN_MAX_DAYS}` }),
    hours: PlanningHours.optional().openapi({ description: 'Default: your planning hours from settings' }),
    tz: Tz.openapi({ description: "The browser's zone; the range and hours are in it" }),
    taskIds: z
      .array(z.uuid())
      .max(PLAN_MAX_TASKS)
      .optional()
      .openapi({ description: 'The tasks to plan. Default: overdue ones and those due by the end of the range' }),
    replanBlocked: z.boolean().openapi({ description: 'Include tasks that already have a block, to move it' }),
  })
  .openapi('PlanPreviewInput');

export const PlanCandidate = z
  .object({
    id: z.uuid(),
    title: z.string(),
    due: Instant.nullable().openapi({ description: 'The due instant; a date-only due is the end of that day' }),
    estimateMinutes: Estimate,
    priority: z.int(),
    projectId: z.uuid().nullable(),
    blocked: Interval.nullable().openapi({ description: 'The block it has now' }),
    overdue: z.boolean(),
    ticked: z.boolean().openapi({ description: 'In this plan' }),
  })
  .openapi('PlanCandidate');

const Proposed = z.object({ taskId: z.uuid(), start: Instant, end: Instant, late: z.boolean() });

export const PlanPreview = z
  .object({
    tasks: z.array(PlanCandidate).openapi({
      description: "Every task that can be planned, in the list's order (the index is planTasks' order)",
    }),
    busy: z.array(Interval).openapi({ description: 'Your busy time in the range, merged' }),
    proposal: z.array(Proposed),
    unplaced: z.array(z.object({ taskId: z.uuid(), reason: z.enum(['no-time-before-due', 'no-time-in-range']) })),
    freeMinutes: z.int().openapi({ description: 'Free minutes in the planning hours, before the proposal' }),
    suggestions: z
      .array(z.object({ day: Day, freeMinutes: z.int(), taskIds: z.array(z.uuid()) }))
      .openapi({ description: 'Undated tasks that would fit; empty when the setting is off' }),
  })
  .openapi('PlanPreview');

const MAX_BLOCK_MS = 24 * 3_600_000;
export const PlanConfirmInput = z
  .object({
    calendarId: z.uuid(),
    blocks: z
      .array(
        z
          .object({ taskId: z.uuid(), start: When, end: When })
          .refine((v) => v.end > v.start, { message: 'end must be after start', path: ['end'] })
          .refine((v) => v.end.getTime() - v.start.getTime() <= MAX_BLOCK_MS, {
            message: 'a time block is at most 24 hours',
            path: ['end'],
          }),
      )
      .min(1)
      .max(PLAN_MAX_TASKS),
    estimates: z
      .record(z.uuid(), Estimate)
      .optional()
      .openapi({ description: 'Estimates to save on the tasks (minutes, or null)' }),
    hours: PlanningHours.optional().openapi({ description: 'Saved as your planning hours ("Remember")' }),
    idempotencyKey: z.uuid().openapi({ description: 'A retry with the same key returns the first result' }),
  })
  .openapi('PlanConfirmInput');

export const PlanConfirmed = z
  .object({ blocks: z.array(z.object({ taskId: z.uuid(), eventId: z.uuid(), start: Instant, end: Instant })) })
  .openapi('PlanConfirmed');

export const PlanClash = z
  .object({
    error: z.string(),
    clashes: z.array(z.uuid()).openapi({ description: 'Tasks whose block now overlaps busy time or another block' }),
  })
  .openapi('PlanClash');
