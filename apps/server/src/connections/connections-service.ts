// Connected calendars for one user: subscribe to an ICS feed (by URL or from the holiday catalog),
// list, sync now, remove. Renaming and recoloring use the calendar routes.

import { NotFoundError, PlanLimitError, ValidationError } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { EMPTY_CURSOR, encryptCredentials, findHolidayFeed, icsAdapter, parseFeedUrl, SyncError } from '@homa/sync';
import { pausedConnectionIds } from '@/billing';
import { applyPull } from './apply-pull';
import { failureMessage, requireKey, syncConnection } from './sync-service';
import type { SyncSettings } from './sync-settings';

export type ConnectionView = {
  connection: repo.ConnectionRow;
  calendars: repo.CalendarRow[];
  /** Over the plan's allowance: not synced, and its calendars are read-only. */
  paused: boolean;
};

export type SubscribeInput = ({ url: string } | { holidayId: string }) & { name?: string; color?: string };

export async function listConnections(db: Db, userId: string): Promise<ConnectionView[]> {
  const connections = await repo.listConnections(db, userId);
  const calendars = await repo.listConnectionCalendars(
    db,
    connections.map((c) => c.id),
  );
  const paused = await pausedConnectionIds(db, userId);
  return connections.map((connection) => ({
    connection,
    paused: paused.has(connection.id),
    calendars: calendars.filter((c) => c.connectionId === connection.id),
  }));
}

export async function view(db: Db, userId: string, id: string): Promise<ConnectionView> {
  const connection = await repo.findOwnedConnection(db, userId, id);
  if (!connection) throw new NotFoundError();
  return {
    connection,
    calendars: await repo.listConnectionCalendars(db, [id]),
    paused: (await pausedConnectionIds(db, userId)).has(id),
  };
}

/** Turns a refused or unreadable feed into a 400 with the reason. */
const asValidation = (err: unknown): never => {
  if (err instanceof SyncError || err instanceof ValidationError)
    throw new ValidationError(`Couldn't subscribe: ${failureMessage(err)}`);
  throw err;
};

/**
 * Subscribes to a feed: fetches and parses it first (so a bad URL is a 400, not a broken
 * connection), then creates the connection, its read-only calendar and the events in one transaction.
 */
export async function subscribe(
  db: Db,
  settings: SyncSettings,
  userId: string,
  input: SubscribeInput,
): Promise<ConnectionView> {
  const key = requireKey(settings);
  let address: string;
  let fallbackName: string | undefined;
  if ('holidayId' in input) {
    const feed = findHolidayFeed(input.holidayId);
    if (!feed) throw new ValidationError('Unknown holiday calendar');
    address = feed.url;
    fallbackName = feed.names.en;
  } else address = input.url;

  const url = (() => {
    try {
      return parseFeedUrl(address).href;
    } catch (err) {
      return asValidation(err);
    }
  })();
  const floatingTz = (await repo.findSettings(db, userId))?.homeTz ?? 'UTC';
  const pulled = await icsAdapter({ url }, { floatingTz, policy: settings.policy })
    .pullChanges({ remoteId: null, name: null, readOnly: true }, EMPTY_CURSOR)
    .catch(asValidation);
  const feedName = pulled.kind === 'snapshot' ? pulled.name : null;

  const id = crypto.randomUUID();
  await db.transaction(async (tx) => {
    await repo.insertConnection(tx, {
      id,
      ownerUserId: userId,
      provider: 'ics',
      credentials: encryptCredentials(key, id, { url }),
    });
    const calendar = await repo.insertCalendar(tx, userId, {
      name: input.name ?? feedName ?? fallbackName ?? new URL(url).hostname,
      ...(input.color && { color: input.color }),
      connectionId: id,
      readOnly: true,
    });
    await applyPull(tx, calendar, pulled);
    await repo.finishSync(tx, id, { status: 'ok', lastError: null, lastSyncedAt: new Date() });
  });
  return view(db, userId, id);
}

/** Syncs the user's connection now and returns it with the outcome (status and last error). */
export async function syncNow(db: Db, settings: SyncSettings, userId: string, id: string): Promise<ConnectionView> {
  const { paused } = await view(db, userId, id); // 404 unless it's the user's
  if (paused) throw new PlanLimitError('connections');
  requireKey(settings);
  await syncConnection(db, settings, id);
  return view(db, userId, id);
}

/** Removes the connection with its calendars and their events. */
export async function deleteConnection(db: Db, userId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await repo.deleteConnection(tx, userId, id))) throw new NotFoundError();
    // Routine runs whose events went with its calendars count as skipped (8a).
    await repo.skipOrphanRuns(tx, userId);
  });
}

export async function dismissNotice(db: Db, userId: string, id: string): Promise<void> {
  if (!(await repo.clearConnectionNotice(db, userId, id))) throw new NotFoundError();
}
