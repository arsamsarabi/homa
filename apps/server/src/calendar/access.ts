// Calendar grant checks for route handlers (phase 6b). One place decides: resolveAccess over
// repo inputs, then every read/write path goes through accessibleCalendars or calendarAccess.

import { type AccessLevel, accessAtLeast, resolveAccess } from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import { pausedConnectionIds } from '@/billing';

/** A calendar the viewer can see at freebusy or higher (own or shared). */
export type AccessibleCalendar = {
  calendar: repo.CalendarRow;
  access: Exclude<AccessLevel, 'none'>;
  owner: { id: string; name: string };
  /** Own calendars use calendars.hidden; shared ones use the viewer's shared_calendar_prefs. */
  hidden: boolean;
  /** The calendar's color, or for a shared one the viewer's own pick when they made one. */
  color: string;
  /** Read-only only because its connection is over the owner's plan. */
  paused?: true;
};

export { accessAtLeast };

/** Effective access for one calendar, or undefined when the id is missing or access is none. */
export async function calendarAccess(
  db: Executor,
  userId: string,
  calendarId: string,
): Promise<AccessibleCalendar | undefined> {
  const input = await repo.findAccessInput(db, userId, calendarId);
  if (!input) return undefined;
  const access = resolveAccess({
    isOwner: input.isOwner,
    personGrant: input.personGrant,
    personLevel: input.personLevel,
    circleGrants: input.circleGrants,
    calendarDefault: input.calendar.defaultAccess,
    ownerPreset: input.ownerPreset,
  });
  if (access === 'none') return undefined;
  let hidden = input.calendar.hidden;
  let color = input.calendar.color;
  if (!input.isOwner) {
    const prefs = await repo.listSharedCalendarPrefs(db, userId);
    const pref = prefs.find((p) => p.calendarId === calendarId);
    hidden = pref?.hidden ?? false;
    color = pref?.color ?? color;
  }
  const { connectionId, ownerUserId } = input.calendar;
  const paused = connectionId !== null && (await pausedConnectionIds(db, ownerUserId)).has(connectionId);
  return {
    calendar: paused ? { ...input.calendar, readOnly: true } : input.calendar,
    ...(paused && { paused }),
    access,
    owner: { id: input.calendar.ownerUserId, name: input.ownerName },
    hidden,
    color,
  };
}

/** Calendars of a connection over its owner's plan take no writes. */
async function readOnlyWhenPaused(db: Db | Executor, list: AccessibleCalendar[]): Promise<AccessibleCalendar[]> {
  const paused = new Set<string>();
  // One after another, for the same reason as below.
  for (const owner of new Set(list.filter((a) => a.calendar.connectionId).map((a) => a.calendar.ownerUserId)))
    for (const id of await pausedConnectionIds(db, owner)) paused.add(id);
  return list.map((a) =>
    a.calendar.connectionId && paused.has(a.calendar.connectionId)
      ? { ...a, paused: true as const, calendar: { ...a.calendar, readOnly: true } }
      : a,
  );
}

/**
 * Own calendars first (oldest first), then shared ones at freebusy+. Optional `calendarIds`
 * filters the result; ids the viewer cannot see are left out.
 */
export async function accessibleCalendars(
  db: Db | Executor,
  userId: string,
  calendarIds?: readonly string[],
): Promise<AccessibleCalendar[]> {
  if (calendarIds && !calendarIds.length) return [];

  // One after another: `db` may be a transaction, whose one pg client can't run two queries at once.
  const owned = await repo.listCalendars(db, userId);
  const sharedInputs = await repo.listSharedAccessInputs(db, userId, calendarIds);
  const prefs = await repo.listSharedCalendarPrefs(db, userId);
  const names = await repo.userNames(db, [userId]);
  const prefsByCalendar = new Map(prefs.map((p) => [p.calendarId, p]));
  const ownName = names.get(userId) ?? '';

  const own = owned
    .filter((c) => !calendarIds || calendarIds.includes(c.id))
    .map(
      (calendar): AccessibleCalendar => ({
        calendar,
        access: 'owner',
        owner: { id: userId, name: ownName },
        hidden: calendar.hidden,
        color: calendar.color,
      }),
    );

  const shared: AccessibleCalendar[] = [];
  for (const input of sharedInputs) {
    const access = resolveAccess({
      isOwner: false,
      personGrant: input.personGrant,
      personLevel: input.personLevel,
      circleGrants: input.circleGrants,
      calendarDefault: input.calendar.defaultAccess,
      ownerPreset: input.ownerPreset,
    });
    if (access === 'none' || !accessAtLeast(access, 'freebusy')) continue;
    const pref = prefsByCalendar.get(input.calendar.id);
    shared.push({
      calendar: input.calendar,
      access,
      owner: { id: input.calendar.ownerUserId, name: input.ownerName },
      hidden: pref?.hidden ?? false,
      color: pref?.color ?? input.calendar.color,
    });
  }

  shared.sort((a, b) => a.calendar.createdAt.getTime() - b.calendar.createdAt.getTime());
  return readOnlyWhenPaused(db, [...own, ...shared]);
}
