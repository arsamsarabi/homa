// Routine rows to API responses (dates as ISO strings).
import { isMissed } from '@homa/core';
import type { repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import type { RoutineView } from './routines-service';
import type { Routine, RoutineRun } from './schemas';

export const runOut = (r: repo.RunRow, now: Date = new Date()): z.infer<typeof RoutineRun> => ({
  id: r.id,
  routineId: r.routineId,
  eventId: r.eventId,
  start: r.startsAt.toISOString(),
  end: r.endsAt.toISOString(),
  status: r.status,
  missed: isMissed({ start: r.startsAt, end: r.endsAt, status: r.status }, now),
  checkedAt: r.checkedAt?.toISOString() ?? null,
  completionNote: r.completionNote,
});

export const routineOut = (r: RoutineView, now: Date = new Date()): z.infer<typeof Routine> => ({
  id: r.id,
  title: r.title,
  color: r.color,
  notes: r.notes,
  durationMinutes: r.durationMinutes,
  perWeek: r.perWeek,
  days: r.days,
  timeOfDay: r.timeOfDay,
  windowFrom: r.windowFrom,
  windowTo: r.windowTo,
  calendarId: r.calendarId,
  reminderMinutes: r.reminderMinutes,
  participants: r.participants,
  nudge: r.nudge,
  tz: r.tz,
  pausedAt: r.pausedAt?.toISOString() ?? null,
  archivedAt: r.archivedAt?.toISOString() ?? null,
  stats: r.stats,
  nextRun: r.nextRun ? runOut(r.nextRun, now) : null,
  unplacedThisWeek: r.unplacedThisWeek,
  overLimit: r.overLimit,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
