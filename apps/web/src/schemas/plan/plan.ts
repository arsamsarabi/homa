// Runtime schemas for the planning wizard's API answers (8b).
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });
const interval = z.object({ start: instant, end: instant });

export const PlanCandidateSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The due instant; a date-only due is the end of that day. */
  due: instant.nullable(),
  estimateMinutes: z.number().int().nullable(),
  priority: z.number().int(),
  projectId: z.string().nullable(),
  /** The block it has now (only listed when re-planning). */
  blocked: interval.nullable(),
  overdue: z.boolean(),
  ticked: z.boolean(),
});
export type PlanCandidate = z.infer<typeof PlanCandidateSchema>;

export const PlanPreviewSchema = z.object({
  /** In planTasks' order. */
  tasks: z.array(PlanCandidateSchema),
  busy: z.array(interval),
  proposal: z.array(z.object({ taskId: z.string(), start: instant, end: instant, late: z.boolean() })),
  unplaced: z.array(z.object({ taskId: z.string(), reason: z.enum(['no-time-before-due', 'no-time-in-range']) })),
  freeMinutes: z.number().int(),
  suggestions: z.array(z.object({ day: z.iso.date(), freeMinutes: z.number().int(), taskIds: z.array(z.string()) })),
});
export type PlanPreview = z.infer<typeof PlanPreviewSchema>;
export type UnplacedReason = PlanPreview['unplaced'][number]['reason'];

export const PlanConfirmedSchema = z.object({
  blocks: z.array(z.object({ taskId: z.string(), eventId: z.string(), start: instant, end: instant })),
});
export type PlanConfirmed = z.infer<typeof PlanConfirmedSchema>;

export const PlanClashSchema = z.object({ error: z.string(), clashes: z.array(z.string()) });
