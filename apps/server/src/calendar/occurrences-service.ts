// Reading a time range: cached occurrences plus on-the-fly expansion outside the cached window.
// Includes calendars shared at freebusy+; freebusy rows are stripped in the response mapper.
import { type AccessLevel, type ResolvedOccurrence, resolveOccurrences } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { accessibleCalendars } from './access';

/** An occurrence, and the task it is a time block for, if any. */
export type OccurrenceView = ResolvedOccurrence<repo.EventRow> & {
  task?: { id: string; done: boolean };
  /** Effective access on this occurrence's calendar for the viewer. */
  access: Exclude<AccessLevel, 'none'>;
  /** Who added the event in Homa, when known. */
  createdBy?: { id: string; name: string };
  /** The poll that set this event's time and place, which then can't change. */
  pollId?: string;
  /** The routine run this event holds, for the routine's owner only (8a). */
  routineRun?: { id: string; routineId: string; status: repo.RunStatus };
  /** How the session went. Visible at details access; stripped at free/busy. */
  completionNote?: string | null;
};

/** Every accessible occurrence overlapping [from, to), sorted by start. */
export async function listOccurrences(
  db: Db,
  userId: string,
  from: Date,
  to: Date,
  calendarIds?: readonly string[],
): Promise<OccurrenceView[]> {
  const access = await accessibleCalendars(db, userId, calendarIds);
  const ids = access.map((a) => a.calendar.id);
  if (!ids.length) return [];
  const byAccess = new Map(access.map((a) => [a.calendar.id, a.access]));

  const cached = await repo.listCachedOccurrencesForCalendars(db, ids, from, to);
  const late = await repo.listEventsPastCacheForCalendars(db, ids, from, to);
  const eventIds = [...new Set([...cached.map((c) => c.eventId), ...late.map((e) => e.id)])];
  if (!eventIds.length) return [];
  // One after another: `db` may be a transaction, whose one pg client can't run two queries at once.
  const events = await repo.listEventsByIds(db, eventIds);
  const overrides = await repo.listOverrides(db, eventIds);
  const blocks = await repo.tasksByBlock(db, eventIds);
  const polls = await repo.pollIdsByEvent(db, eventIds);
  const runs = await repo.runsByEvent(db, userId, eventIds);
  const notes = await repo.completionNotesByEvent(db, eventIds);
  const creatorIds = [...new Set(events.flatMap((e) => (e.createdByUserId ? [e.createdByUserId] : [])))];
  const names = await repo.userNames(db, creatorIds);
  const creatorOf = (e: repo.EventRow): OccurrenceView['createdBy'] => {
    const id = e.createdByUserId;
    return id ? { id, name: names.get(id) ?? '' } : undefined;
  };
  return resolveOccurrences({ cached, late, events, overrides, from, to }).map((o) => {
    const level = byAccess.get(o.event.calendarId) ?? 'none';
    if (level === 'none') {
      // Shouldn't happen: we only queried accessible calendars.
      return { ...o, access: 'freebusy' as const, task: undefined };
    }
    // Task blocks are owner-only (path rules table).
    const task = level === 'owner' ? blocks.get(o.event.id) : undefined;
    return {
      ...o,
      access: level,
      task,
      createdBy: creatorOf(o.event),
      pollId: polls.get(o.event.id),
      routineRun: runs.get(o.event.id),
      completionNote: notes.has(o.event.id) ? (notes.get(o.event.id) ?? null) : null,
    };
  });
}
