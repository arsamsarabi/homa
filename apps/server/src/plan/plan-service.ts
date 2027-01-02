// The planning wizard (8b): preview proposes blocks for open tasks in the user's free time;
// confirm writes them as 5b time blocks in the user's own calendars, all or nothing, once per
// idempotency key.
// See docs/design/phase-8b-plan-wizard.md ("Which tasks", "API").

import { createHash } from 'node:crypto';
import {
  byUrgency,
  DEFAULT_PLANNING_HOURS,
  freeByDay,
  type Interval,
  NotFoundError,
  PlanLimitError,
  type PlanningHours,
  type PlanTask,
  planTasks,
  suggestUndated,
  ValidationError,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import type { z } from '@hono/zod-openapi';
import { limitsFor } from '@/billing';
import { getAvailability } from '@/calendar/availability-service';
import { scheduleTask } from '@/tasks/tasks-service';
import { PLAN_MAX_DAYS, PLAN_MAX_TASKS, type PlanConfirmed, type PlanPreview } from './schemas';

export type PreviewInput = {
  range: { from: string; to: string };
  hours?: PlanningHours;
  tz: string;
  taskIds?: string[];
  replanBlocked: boolean;
};
export type ConfirmInput = {
  calendarId: string;
  blocks: { taskId: string; start: Date; end: Date }[];
  estimates?: Record<string, number | null>;
  hours?: PlanningHours;
  idempotencyKey: string;
};
type Confirmed = z.infer<typeof PlanConfirmed>;

const startOfDay = (d: Temporal.PlainDate, tz: string): Date =>
  new Date(d.toZonedDateTime({ timeZone: tz }).epochMilliseconds);

/** The task's due instant: its date and time in its zone, or the end of a date-only due. */
export function dueOf(t: Pick<repo.TaskRow, 'dueDate' | 'dueTime' | 'tz'>): Date | null {
  if (!t.dueDate) return null;
  const day = Temporal.PlainDate.from(t.dueDate);
  if (!t.dueTime) return startOfDay(day.add({ days: 1 }), t.tz);
  return new Date(
    day.toPlainDateTime(Temporal.PlainTime.from(t.dueTime)).toZonedDateTime(t.tz, { disambiguation: 'compatible' })
      .epochMilliseconds,
  );
}

/** Open tasks in the Tasks list's order, grouped by project: the Inbox first, then projects by name. */
async function openTasks(db: Executor, userId: string): Promise<repo.TaskWithTags[]> {
  const [open, projects] = await Promise.all([repo.listOpenTasks(db, userId), repo.listProjects(db, userId)]);
  const rank = new Map(projects.map((p, i) => [p.id, i + 1]));
  const r = (t: repo.TaskRow): number => (t.projectId ? (rank.get(t.projectId) ?? 0) : 0);
  return open
    .map((t, i) => ({ t, i }))
    .sort((a, b) => r(a.t) - r(b.t) || a.i - b.i)
    .map((x) => x.t);
}

const overlaps = (a: Interval, b: Interval): boolean => a.start < b.end && b.start < a.end;

/** Ids of the calendars the user owns: plan blocks are only made or moved there. */
async function ownCalendarIds(db: Executor, userId: string): Promise<Set<string>> {
  return new Set((await repo.listCalendars(db, userId)).map((c) => c.id));
}

/** Confirm blocks may start at most this long ago (a slow click) and end at most this far ahead. */
const CONFIRM_PAST_MS = 5 * 60_000;
const CONFIRM_AHEAD_MS = 32 * 24 * 3_600_000;

/**
 * The preview: every task that can be planned (open, and without a block unless re-planning),
 * the user's busy time in the range, and `planTasks`' proposal for the ticked ones. A repeating
 * task is planned for its current due (its next occurrence).
 */
/** `day` must be within the plan's planning window, which counts from today. */
async function requirePlanDays(
  db: Executor,
  userId: string,
  today: Temporal.PlainDate,
  day: Temporal.PlainDate,
): Promise<void> {
  const max = (await limitsFor(db, userId)).planDays;
  if (max !== null && today.until(day).days >= max) throw new PlanLimitError('planDays');
}

export async function previewPlan(
  db: Db,
  userId: string,
  input: PreviewInput,
  now: Date = new Date(),
): Promise<z.infer<typeof PlanPreview>> {
  const { tz } = input;
  const range = { from: Temporal.PlainDate.from(input.range.from), to: Temporal.PlainDate.from(input.range.to) };
  const today = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(tz).toPlainDate();
  if (Temporal.PlainDate.compare(range.from, range.to) > 0)
    throw new ValidationError('The range ends before it starts');
  if (range.from.until(range.to).days + 1 > PLAN_MAX_DAYS)
    throw new ValidationError(`Plan at most ${PLAN_MAX_DAYS} days at a time`);
  if (Temporal.PlainDate.compare(range.from, today) < 0) throw new ValidationError('The range starts in the past');
  await requirePlanDays(db, userId, today, range.to);
  const rangeStart = startOfDay(range.from, tz);
  const rangeEnd = startOfDay(range.to.add({ days: 1 }), tz);

  const settings = await repo.findSettings(db, userId);
  const hours = input.hours ?? settings?.planningHours ?? DEFAULT_PLANNING_HOURS;

  const open = await openTasks(db, userId);
  const own = await ownCalendarIds(db, userId);
  // A blocked task is re-planned only when its block is in one of your own calendars.
  const list = open.filter(
    (t) => !t.scheduledEventId || (input.replanBlocked && t.blockCalendarId !== null && own.has(t.blockCalendarId)),
  );
  const plan = list.map(
    (t, order): PlanTask => ({
      id: t.id,
      estimateMinutes: t.estimateMinutes,
      due: dueOf(t),
      priority: t.priority,
      order,
    }),
  );
  let ticked: Set<string>;
  if (input.taskIds) {
    const openIds = new Set(open.map((t) => t.id));
    const listed = new Set(list.map((t) => t.id));
    for (const id of input.taskIds) {
      if (!openIds.has(id)) throw new NotFoundError();
      if (!listed.has(id)) throw new ValidationError('That task already has a block');
    }
    ticked = new Set(input.taskIds);
  } else {
    // The most urgent first, so a cut at the limit drops the least urgent.
    ticked = new Set(
      byUrgency(
        plan.filter((p) => p.due && p.due <= rangeEnd),
        now,
      )
        .slice(0, PLAN_MAX_TASKS)
        .map((p) => p.id),
    );
  }

  // The blocks being moved don't count as busy.
  const moving = new Set(list.flatMap((t) => (ticked.has(t.id) && t.scheduledEventId ? [t.scheduledEventId] : [])));
  const [me] = (
    await getAvailability(db, userId, { from: rangeStart, to: rangeEnd, userIds: [userId], exceptEventIds: moving })
  ).people;
  const busy = me?.busy ?? [];

  const result = planTasks({ tasks: plan.filter((p) => ticked.has(p.id)), busy, hours, range, tz, now });
  const freeMinutes = freeByDay(busy, [], hours, range, tz, now).reduce((s, d) => s + d.freeMinutes, 0);
  const blocked = new Set(list.flatMap((t) => (t.scheduledEventId ? [t.id] : [])));
  const suggestions =
    settings?.planSuggestUndated === false
      ? []
      : suggestUndated(
          freeByDay(busy, result.blocks, hours, range, tz, now),
          plan.filter((p) => !ticked.has(p.id) && !blocked.has(p.id)),
        );

  const iso = (i: Interval): { start: string; end: string } => ({
    start: i.start.toISOString(),
    end: i.end.toISOString(),
  });
  return {
    tasks: list.map((t, i) => {
      const due = plan[i]?.due ?? null;
      return {
        id: t.id,
        title: t.title,
        due: due?.toISOString() ?? null,
        estimateMinutes: t.estimateMinutes,
        priority: t.priority,
        projectId: t.projectId,
        blocked: t.blockStart && t.blockEnd ? iso({ start: t.blockStart, end: t.blockEnd }) : null,
        overdue: due !== null && due < now,
        ticked: ticked.has(t.id),
      };
    }),
    busy: busy.map(iso),
    proposal: result.blocks.map((b) => ({ taskId: b.taskId, ...iso(b), late: b.late })),
    unplaced: result.unplaced,
    freeMinutes,
    suggestions: suggestions.map((s) => ({ day: s.day.toString(), freeMinutes: s.freeMinutes, taskIds: s.taskIds })),
  };
}

/** A hash of everything a confirm writes, so a reused key with another plan can be told apart. */
export function confirmHash(input: ConfirmInput): string {
  const body = {
    calendarId: input.calendarId,
    blocks: input.blocks.map((b) => [b.taskId, b.start.toISOString(), b.end.toISOString()]),
    estimates: Object.entries(input.estimates ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    hours: input.hours ? [input.hours.from, input.hours.to, input.hours.days] : null,
  };
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

/**
 * Writes the plan: each block through the 5b block path (made, or moved for a blocked task), the
 * estimates, and the hours if given, in one transaction. Blocks go only in, and move only within,
 * the user's own calendars. Re-checks busy time first (without the moved tasks' own blocks) and
 * returns the clashing tasks instead of writing anything. A repeat with the same key and body
 * returns the first result, and with another body `changed`; a per-user lock makes two confirms
 * wait in turn.
 */
export function confirmPlan(
  db: Db,
  userId: string,
  input: ConfirmInput,
  now: Date = new Date(),
): Promise<{ ok: Confirmed } | { clashes: string[] } | { changed: true }> {
  const hash = confirmHash(input);
  return db.transaction(async (tx) => {
    await repo.lockUserPlan(tx, userId);
    const prior = await repo.findPlanConfirmation(tx, userId, input.idempotencyKey);
    if (prior && prior.bodyHash !== hash) return { changed: true as const };
    // Stored by this function below, so it has the confirmed shape.
    if (prior) return { ok: prior.result as Confirmed };

    const ids = input.blocks.map((b) => b.taskId);
    if (new Set(ids).size !== ids.length) throw new ValidationError('Each task can have one block');
    const earliest = now.getTime() - CONFIRM_PAST_MS;
    const latest = now.getTime() + CONFIRM_AHEAD_MS;
    if (input.blocks.some((b) => b.start.getTime() < earliest || b.end.getTime() > latest))
      throw new ValidationError('Blocks must be from now to 32 days ahead');
    // No zone here, so compare instants: nothing preview accepts is refused (the hour covers a DST day).
    const maxDays = (await limitsFor(tx, userId)).planDays;
    if (
      maxDays !== null &&
      input.blocks.some((b) => b.start.getTime() >= now.getTime() + (maxDays * 24 + 1) * 3_600_000)
    )
      throw new PlanLimitError('planDays');
    const own = await ownCalendarIds(tx, userId);
    if (!own.has(input.calendarId)) throw new ValidationError('Pick one of your own calendars');
    const open = new Map((await repo.listOpenTasks(tx, userId)).map((t) => [t.id, t]));
    for (const id of [...ids, ...Object.keys(input.estimates ?? {})]) if (!open.has(id)) throw new NotFoundError();
    for (const id of ids) {
      const cal = open.get(id)?.blockCalendarId;
      if (cal && !own.has(cal)) throw new ValidationError("A task's block is in someone else's calendar");
    }

    const moving = new Set(ids.flatMap((id) => open.get(id)?.scheduledEventId ?? []));
    const from = new Date(Math.min(...input.blocks.map((b) => b.start.getTime())));
    const to = new Date(Math.max(...input.blocks.map((b) => b.end.getTime())));
    const [me] = (await getAvailability(tx, userId, { from, to, userIds: [userId], exceptEventIds: moving })).people;
    const busy = me?.busy ?? [];
    const clashes = input.blocks
      .filter((b) => busy.some((x) => overlaps(x, b)) || input.blocks.some((o) => o !== b && overlaps(o, b)))
      .map((b) => b.taskId);
    if (clashes.length) return { clashes };

    const blocks: Confirmed['blocks'] = [];
    for (const b of input.blocks) {
      const t = await scheduleTask(tx, userId, b.taskId, { calendarId: input.calendarId, start: b.start, end: b.end });
      if (!t.scheduledEventId) throw new Error('a scheduled task has no block');
      blocks.push({
        taskId: b.taskId,
        eventId: t.scheduledEventId,
        start: b.start.toISOString(),
        end: b.end.toISOString(),
      });
    }
    for (const [id, estimateMinutes] of Object.entries(input.estimates ?? {}))
      await repo.updateOwnedTask(tx, userId, id, { estimateMinutes });
    if (input.hours) await repo.updateSettings(tx, userId, { planningHours: input.hours });

    const ok: Confirmed = { blocks };
    await repo.insertPlanConfirmation(tx, userId, input.idempotencyKey, hash, ok);
    return { ok };
  });
}

/** The daily purge: confirmations older than a day can't be retried any more. */
export async function purgePlanConfirmations(db: Db, now: Date = new Date()): Promise<{ confirmations: number }> {
  return { confirmations: await repo.deletePlanConfirmations(db, new Date(now.getTime() - 24 * 3_600_000)) };
}
