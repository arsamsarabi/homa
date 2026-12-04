// The DavStore for one signed-in person (9d): their native calendars, served through the events
// service, so access rules, routine sessions and poll events behave as in the app. An ETag is the
// object's change number in the change log (written by triggers, see migration 0034); the log also
// keeps the object's URL name when a client chose one that isn't the UID.
import { ForbiddenError, type IcsEvent, NotFoundError, parseIcs, serializeEvent, ValidationError } from '@homa/core';
import {
  checkPreconditions,
  type DavChange,
  type DavCollection,
  type DavEtag,
  type DavObject,
  type DavStore,
  type Preconditions,
  type TimeRange,
} from '@homa/dav';
import { type Db, type Executor, repo } from '@homa/db';
import { deleteEvent, putIcsEvent } from '@/calendar/events-service';
import { claimName, etagOf } from './etag';
import { TASKS_COLLECTION, taskObjects } from './tasks';

/** The one event in a PUT body. */
export function oneEvent(ics: string, floatingTz: string): IcsEvent {
  const parsed = parseIcs(ics, { floatingTz });
  if (parsed.events.length === 0) {
    if (parsed.skipped) throw new ValidationError(parsed.warnings[0] ?? 'The event could not be read');
    throw new ForbiddenError('This calendar holds events only');
  }
  if (parsed.events.length > 1) throw new ValidationError('One event (with its overrides) per object');
  return parsed.events[0] as IcsEvent;
}

async function serializeEvents(db: Executor, c: DavCollection, uids: readonly string[]): Promise<DavObject[]> {
  const [rows, etags] = await Promise.all([
    repo.listEventsByUid(db, c.id, uids),
    repo.davEtags(db, { calendarId: c.id }, uids),
  ]);
  const ids = rows.map((e) => e.id);
  const [overrides, alarms] = await Promise.all([repo.listOverrides(db, ids), repo.listEventReminders(db, ids)]);
  const byEvent = Map.groupBy(overrides, (o) => o.eventId);
  return rows.flatMap((e): DavObject[] => {
    const known = etags.get(e.uid);
    if (!known) return [];
    // DTSTAMP is the last change, so the same version always serialises the same.
    const ics = serializeEvent(e, byEvent.get(e.id) ?? [], e.updatedAt, alarms.get(e.id) ?? []);
    return [{ name: known.name, etag: etagOf(known.seq) ?? '', ics }];
  });
}

/** The objects of an event calendar. */
function eventObjects(db: Db, userId: string): Omit<DavStore, 'user' | 'collections'> {
  const scope = (c: DavCollection): repo.DavScope => ({ calendarId: c.id });
  return {
    async list(c: DavCollection, range: TimeRange | null): Promise<DavEtag[]> {
      const etags = await repo.davEtags(db, scope(c));
      const uids = range ? await repo.davEventUidsInRange(db, c.id, range.start, range.end) : [...etags.keys()];
      return uids.flatMap((uid): DavEtag[] => {
        const known = etags.get(uid);
        return known ? [{ name: known.name, etag: etagOf(known.seq) ?? '' }] : [];
      });
    },

    get: async (c: DavCollection, names: readonly string[]): Promise<DavObject[]> =>
      serializeEvents(db, c, [...(await repo.davUidsByName(db, scope(c), names)).values()]),

    changes: (c: DavCollection, since: number): Promise<DavChange[]> => repo.davChangesSince(db, scope(c), since),

    async put(
      c: DavCollection,
      name: string,
      ics: string,
      pre: Preconditions,
    ): Promise<{ etag: string; created: boolean }> {
      const floatingTz = (await repo.findSettings(db, userId))?.homeTz ?? 'UTC';
      const event = oneEvent(ics, floatingTz);
      const created = await putIcsEvent(db, userId, c.id, event, (tx) => claimName(tx, scope(c), name, event.uid, pre));
      const etag = etagOf((await repo.davEtags(db, scope(c), [event.uid])).get(event.uid)?.seq);
      if (!etag) throw new NotFoundError();
      return { etag, created };
    },

    async remove(c: DavCollection, name: string, pre: Preconditions): Promise<void> {
      await db.transaction(async (tx) => {
        const at = await repo.lockDavObject(tx, scope(c), name);
        const [e] = at ? await repo.listEventsByUid(tx, c.id, [at.uid]) : [];
        if (!at || !e) throw new NotFoundError();
        checkPreconditions(etagOf(at.seq), pre);
        await deleteEvent(tx, userId, e.id);
      });
    },
  };
}

/** Everything served to `user`: native calendars, and the Tasks list when it's turned on. */
export function davStore(db: Db, user: repo.DavLogin): DavStore {
  const events = eventObjects(db, user.id);
  const tasks = taskObjects(db, user.id);
  const of = (c: DavCollection): Omit<DavStore, 'user' | 'collections'> => (c.component === 'VTODO' ? tasks : events);
  return {
    user: { id: user.id, name: user.name, email: user.email },
    async collections(): Promise<DavCollection[]> {
      const calendars = (await repo.listDavCalendars(db, user.id)).map(
        (c): DavCollection => ({ ...c, component: 'VEVENT' }),
      );
      if (!user.davTasks) return calendars;
      const ctag = await repo.davTasksCtag(db, user.id);
      return [
        ...calendars,
        { id: TASKS_COLLECTION, name: 'Tasks', color: null, readOnly: false, component: 'VTODO', ctag },
      ];
    },
    list: (c: DavCollection, range: TimeRange | null): Promise<DavEtag[]> => of(c).list(c, range),
    get: (c: DavCollection, names: readonly string[]): Promise<DavObject[]> => of(c).get(c, names),
    changes: (c: DavCollection, since: number): Promise<DavChange[]> => of(c).changes(c, since),
    put: (
      c: DavCollection,
      name: string,
      ics: string,
      pre: Preconditions,
    ): Promise<{ etag: string; created: boolean }> => of(c).put(c, name, ics, pre),
    remove: (c: DavCollection, name: string, pre: Preconditions): Promise<void> => of(c).remove(c, name, pre),
  };
}
