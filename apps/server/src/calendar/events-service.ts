// Events for one user, or for a calendar shared at edit. Each write runs in one transaction: load,
// plan with @homa/core, write the rows, re-expand the cache. Events always stay the calendar owner's.
import {
  applyPlacePatch,
  assertRepeatCalendar,
  assertWritable,
  type EventFields,
  type EventPatch,
  ForbiddenError,
  type IcsEvent,
  isYearlyCalendarRule,
  NotFoundError,
  normalizeReminders,
  opsForChange,
  opsForCreate,
  opsForDelete,
  overrideValues,
  placeCoords,
  planChange,
  planDelete,
  type Scope,
  ValidationError,
} from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import { assertPollPatch, followOrganizer } from '@/polls/poll-events';
import { accessAtLeast, calendarAccess } from './access';
import { requireEditCalendar } from './calendars-service';
import { writeIcsEvents } from './ics-events';
import { reexpand } from './instance-cache';
import { enqueueOps } from './outbox';
import type { EventWithReminders } from './responses';

const newUid = (): string => `${crypto.randomUUID()}@homa`;

/** The event with its reminders' minutes. */
async function withReminders(db: Executor, e: repo.EventRow): Promise<EventWithReminders> {
  const list = (await repo.listEventReminders(db, [e.id])).get(e.id) ?? [];
  return { ...e, reminders: list.map((r) => r.minutes) };
}

/** Replaces the event's reminders, keeping each kept offset's action (email from a sync stays email). */
async function writeReminders(tx: Executor, e: repo.EventRow, minutes: readonly number[]): Promise<void> {
  const before = new Map(((await repo.listEventReminders(tx, [e.id])).get(e.id) ?? []).map((r) => [r.minutes, r]));
  const list = normalizeReminders(minutes).map((m) => ({ minutes: m, action: before.get(m)?.action ?? 'display' }));
  await repo.replaceEventReminders(tx, e.ownerUserId, e.id, list);
}

/** Event the viewer can edit (owner or edit grant); calendar must accept writes. */
async function editableEvent(db: Executor, userId: string, id: string, cleanup = false): Promise<repo.EventRow> {
  const e = await repo.findEvent(db, id);
  if (!e) throw new NotFoundError();
  const access = await calendarAccess(db, userId, e.calendarId);
  if (!access || !accessAtLeast(access.access, 'edit')) throw new NotFoundError();
  // A plan pause never blocks tidying up (a cancelled booking, a deleted task or routine).
  if (!(cleanup && access.paused)) assertWritable(access.calendar);
  return e;
}

/** The columns a patch sets on the event row (times are set from the plan). */
const patchColumns = (p: EventPatch): repo.EventColumns => ({
  ...(p.calendarId !== undefined && { calendarId: p.calendarId }),
  ...(p.summary !== undefined && { summary: p.summary }),
  ...(p.description !== undefined && { description: p.description }),
  ...(p.location !== undefined && { location: p.location }),
  ...(p.locationLat !== undefined && { locationLat: p.locationLat }),
  ...(p.locationLng !== undefined && { locationLng: p.locationLng }),
  ...(p.allDay !== undefined && { allDay: p.allDay }),
  ...(p.tz !== undefined && { tz: p.tz }),
  ...(p.rrule !== undefined && { rrule: p.rrule }),
  ...(p.repeatCalendar !== undefined && { repeatCalendar: p.repeatCalendar }),
  ...(p.travelMinutes !== undefined && { travelMinutes: p.travelMinutes }),
  // All-day events have no travel time.
  ...(p.allDay && { travelMinutes: null }),
});

/** Owner or read+: freebusy and none are 404. Grantees always see reminders: []. */
export async function getEvent(db: Db, userId: string, id: string): Promise<EventWithReminders> {
  const e = await repo.findEvent(db, id);
  if (!e) throw new NotFoundError();
  const access = await calendarAccess(db, userId, e.calendarId);
  if (!access || !accessAtLeast(access.access, 'read')) throw new NotFoundError();
  if (access.access === 'owner') return withReminders(db, e);
  return { ...e, reminders: [] };
}

export function createEvent(
  db: Executor,
  userId: string,
  input: EventFields,
  reminders: readonly number[] = [],
  /** What made the event, for routine runs (8a). */
  origin: Pick<repo.NewEventRow, 'source' | 'routineId'> = {},
): Promise<EventWithReminders> {
  return db.transaction(async (tx) => {
    const calendar = await requireEditCalendar(tx, userId, input.calendarId);
    const ownerId = calendar.ownerUserId;
    const isOwner = ownerId === userId;
    const repeatCalendar = isYearlyCalendarRule(input.rrule) ? (input.repeatCalendar ?? null) : null;
    assertRepeatCalendar(input.rrule, repeatCalendar);
    const row = await repo.insertEvent(tx, {
      ownerUserId: ownerId,
      createdByUserId: userId,
      uid: newUid(),
      calendarId: input.calendarId,
      summary: input.summary,
      description: input.description,
      location: input.location,
      ...placeCoords(input.location, input.locationLat, input.locationLng),
      startAt: input.start,
      endAt: input.end,
      allDay: input.allDay,
      tz: input.tz,
      rrule: input.rrule,
      repeatCalendar,
      travelMinutes: input.allDay ? null : (input.travelMinutes ?? null),
      ...origin,
    });
    // Grantees can't set reminders (decision 14).
    await writeReminders(tx, row, isOwner ? reminders : []);
    await reexpand(tx, row.id);
    await enqueueOps(tx, ownerId, opsForCreate(row));
    if (isOwner) return withReminders(tx, row);
    return { ...row, reminders: [] };
  });
}

/**
 * Applies a patch. For recurring events `scope` picks what changes: one occurrence, this and
 * following (the response is then the new series), or the whole series.
 */
export async function updateEvent(
  db: Executor,
  userId: string,
  id: string,
  patch: EventPatch,
  scope: Scope = 'all',
  recurrenceId?: Date,
): Promise<EventWithReminders> {
  let pollChange: { link: repo.PollEventRow; before: { summary: string; description: string | null } } | undefined;
  const result = db.transaction(async (tx) => {
    const e = await editableEvent(tx, userId, id);
    // A routine session is one time slot the server owns (8a).
    if (e.routineId && patch.rrule) throw new ValidationError("A session can't repeat");
    const link = await assertPollPatch(tx, e, patch);
    if (link) pollChange = { link, before: { summary: e.summary, description: e.description } };
    if (patch.calendarId) {
      const target = await requireEditCalendar(tx, userId, patch.calendarId);
      if (target.ownerUserId !== e.ownerUserId)
        throw new ValidationError("You can't move an event into another owner's calendar");
    }
    if (patch.travelMinutes && (patch.allDay ?? e.allDay))
      throw new ValidationError("All-day events can't have travel time");
    const nextRrule = patch.rrule !== undefined ? patch.rrule : e.rrule;
    let nextCalendar = patch.repeatCalendar !== undefined ? patch.repeatCalendar : (e.repeatCalendar ?? null);
    if (!isYearlyCalendarRule(nextRrule)) nextCalendar = null;
    if (scope !== 'this') assertRepeatCalendar(nextRrule, nextCalendar);
    const placed = applyPlacePatch(e, patch);
    const placedPatch: EventPatch = { ...patch, ...placed };
    const plan = planChange(e, placedPatch, scope, recurrenceId);
    const calendarId = patch.calendarId ?? e.calendarId;
    const ownerId = e.ownerUserId;
    const isOwner = ownerId === userId;

    switch (plan.kind) {
      case 'series': {
        const moved = calendarId !== e.calendarId;
        await repo.updateEventColumns(tx, id, {
          ...patchColumns(placedPatch),
          startAt: plan.start,
          endAt: plan.end,
          exdates: plan.exdates,
          rdates: plan.rdates,
          repeatCalendar: nextCalendar,
          // In another calendar the event is a new remote resource.
          ...(moved && { remoteHref: null, remoteEtag: null }),
        });
        if (e.rrule) await repo.shiftOverrides(tx, id, plan.shiftMs, plan.durationMs);
        await reexpand(tx, id);
        // A routine run follows its event (8a).
        await repo.syncRunTimes(tx, calendarId, id);
        await enqueueOps(tx, ownerId, opsForChange(e, plan, { calendarId }));
        const row = await repo.findEvent(tx, id);
        if (!row) throw new NotFoundError();
        if (isOwner) return withReminders(tx, row);
        return { ...row, reminders: [] };
      }
      case 'occurrence': {
        const existing = await repo.findOverride(tx, id, plan.recurrenceId);
        const current = existing ?? {
          location: e.location,
          locationLat: e.locationLat,
          locationLng: e.locationLng,
        };
        const placedOverride = applyPlacePatch(
          {
            location: current.location,
            locationLat: current.locationLat ?? null,
            locationLng: current.locationLng ?? null,
          },
          patch,
        );
        await repo.upsertOverride(
          tx,
          id,
          plan.recurrenceId,
          overrideValues(e, existing, { ...patch, ...placedOverride }, plan.recurrenceId),
        );
        await reexpand(tx, id);
        await enqueueOps(tx, ownerId, opsForChange(e, plan, { calendarId }));
        if (isOwner) return withReminders(tx, e);
        return { ...e, reminders: [] };
      }
      case 'split': {
        const { id: _id, uid: _uid, createdAt: _c, updatedAt: _u, remoteHref: _h, remoteEtag: _t, ...rest } = e;
        const created = await repo.insertEvent(tx, {
          ...rest,
          ...patchColumns(placedPatch),
          uid: newUid(),
          // Never a routine session: those can't repeat, so can't split.
          routineId: null,
          startAt: plan.start,
          endAt: plan.end,
          rrule: plan.rrule,
          repeatCalendar: nextCalendar,
          exdates: plan.exdates,
          rdates: plan.rdates,
        });
        await repo.shiftOverrides(tx, id, plan.shiftMs, plan.durationMs, {
          from: plan.recurrenceId,
          toEventId: created.id,
        });
        await repo.updateEventColumns(tx, id, {
          rrule: plan.previousRrule,
          exdates: plan.previousExdates,
          rdates: plan.previousRdates,
        });
        await writeReminders(tx, created, (await withReminders(tx, e)).reminders);
        await reexpand(tx, id);
        await reexpand(tx, created.id);
        await enqueueOps(tx, ownerId, opsForChange(e, plan, { calendarId, created }));
        if (isOwner) return withReminders(tx, created);
        return { ...created, reminders: [] };
      }
    }
  });
  const out = await result;
  if (pollChange)
    await followOrganizer(db, pollChange.link, pollChange.before, {
      summary: out.summary,
      description: out.description,
    });
  return out;
}

export async function deleteEvent(
  db: Executor,
  userId: string,
  id: string,
  scope: Scope = 'all',
  recurrenceId?: Date,
  /** Set when the delete follows from removing something else, so a paused calendar allows it. */
  cleanup = false,
): Promise<void> {
  await db.transaction(async (tx) => {
    const e = await editableEvent(tx, userId, id, cleanup);
    const plan = planDelete(e, scope, recurrenceId);
    await enqueueOps(tx, e.ownerUserId, opsForDelete(e, plan));
    switch (plan.kind) {
      case 'event':
        await repo.deleteEvent(tx, id);
        // A routine run whose event is deleted counts as skipped (8a).
        await repo.skipOrphanRuns(tx, e.ownerUserId);
        return;
      case 'occurrence':
        await repo.updateEventColumns(tx, id, { exdates: plan.exdates });
        await repo.deleteOverrides(tx, id, plan.recurrenceId);
        break;
      case 'following':
        await repo.updateEventColumns(tx, id, { rrule: plan.rrule, exdates: plan.exdates, rdates: plan.rdates });
        await repo.deleteOverrides(tx, id, plan.recurrenceId, true);
        break;
    }
    await reexpand(tx, id);
  });
}

/**
 * Replaces the event's reminders. Owner only (decision 14). Works on read-only calendars too: there
 * they stay local (pulls leave them alone); on two-way calendars the event is pushed with them.
 */
export function setEventReminders(
  db: Executor,
  userId: string,
  id: string,
  minutes: readonly number[],
): Promise<EventWithReminders> {
  return db.transaction(async (tx) => {
    const e = await repo.findOwnedEvent(tx, userId, id);
    if (!e) throw new NotFoundError();
    await writeReminders(tx, e, minutes);
    await enqueueOps(tx, userId, opsForCreate(e));
    return withReminders(tx, e);
  });
}

/**
 * Creates or replaces the event with this UID in one of the user's own calendars, from a parsed
 * iCalendar object: the whole series with its overrides and alarms (a CalDAV PUT, 9d). A routine
 * session can't gain a repeat rule, a routine run follows its event's new time, and a poll's
 * event keeps its time and place. Returns whether the event is new.
 */
export async function putIcsEvent(
  db: Db,
  userId: string,
  calendarId: string,
  event: IcsEvent,
  /** Runs first inside the transaction: the caller's ETag preconditions. */
  guard?: (tx: Executor) => Promise<void>,
): Promise<boolean> {
  let pollChange: { link: repo.PollEventRow; before: { summary: string; description: string | null } } | undefined;
  const created = await db.transaction(async (tx) => {
    await guard?.(tx);
    const calendar = await requireEditCalendar(tx, userId, calendarId);
    if (calendar.ownerUserId !== userId) throw new NotFoundError();
    const [e] = await repo.listEventsByUid(tx, calendarId, [event.uid]);
    if (e) {
      if (e.routineId && event.rrule) throw new ForbiddenError("A session can't repeat");
      const { start, end, allDay, tz, rrule, location } = event;
      const link = await assertPollPatch(tx, e, { start, end, allDay, tz, rrule, location });
      if (link) pollChange = { link, before: { summary: e.summary, description: e.description } };
    }
    await writeIcsEvents(tx, userId, calendarId, [event]);
    if (e?.routineId) await repo.syncRunTimes(tx, calendarId, e.id);
    return !e;
  });
  if (pollChange)
    await followOrganizer(db, pollChange.link, pollChange.before, {
      summary: event.summary,
      description: event.description,
    });
  return created;
}
