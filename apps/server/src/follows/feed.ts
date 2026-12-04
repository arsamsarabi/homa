// The private ICS feed for a followed person (7g). The token in the URL is the credential: 32
// random bytes, of which only a SHA-256 hash is stored. Every fetch resolves the follower's access
// to the followee's calendars again, so a lowered level shows on the next fetch (after the cache).
import { createHash, randomBytes } from 'node:crypto';
import { type FeedEvent, NotFoundError, serializeFeed } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { accessibleCalendars } from '@/calendar';
import { listOccurrences } from '@/calendar/occurrences-service';

const DAY_MS = 86_400_000;
const CACHE_MS = 5 * 60_000;
const MAX_CACHED = 1_000;
const BUSY: Record<'en' | 'fa', string> = { en: 'Busy', fa: 'مشغول' };

export const hashFeedToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** A new feed token and the hash to store for it. */
export function newFeedToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashFeedToken(token) };
}

// shortcut: per-process cache, bumped by any write through the API (see createApp), so sharing
// changes show at once but events changed by a sync job can lag up to 5 minutes; move to a
// per-owner version in Postgres if Homa runs more than one API process.
let version = 0;
const cache = new Map<string, { version: number; until: number; ics: string }>();

/** Drops every cached feed: called after any write that could change what a feed shows. */
export function feedsChanged(): void {
  version += 1;
}

/**
 * The feed behind a token hash, as an iCalendar body; unknown hashes are a NotFoundError. Ignores
 * the follower's hidden-calendar prefs: hiding is about Homa's views, the feed is the whole follow.
 */
export async function feedIcs(
  db: Db,
  hash: string,
  now = new Date(),
  beforeStore?: () => Promise<void> | void, // test hook: runs between building and caching
): Promise<string> {
  const hit = cache.get(hash);
  if (hit && hit.version === version && hit.until > now.getTime()) return hit.ics;

  const built = version; // a change during the build must not cache this (older) feed as current
  const follow = await repo.findFollowByFeedHash(db, hash);
  if (!follow) throw new NotFoundError();
  const { followerId, followee } = follow;
  const ids = (await accessibleCalendars(db, followerId))
    .filter((c) => c.owner.id === followee.id && c.access !== 'owner')
    .map((c) => c.calendar.id);
  const from = new Date(now.getTime() - 30 * DAY_MS);
  const to = new Date(now.getTime() + 180 * DAY_MS);
  const occurrences = ids.length ? await listOccurrences(db, followerId, from, to, ids) : [];
  const language = (await repo.findRecipient(db, followerId))?.language === 'fa' ? 'fa' : 'en';

  const events = occurrences.map((o): FeedEvent => {
    const busy = o.access === 'freebusy';
    return {
      uid: o.event.rrule ? `${o.event.id}-${o.recurrenceId.getTime()}@homa` : `${o.event.id}@homa`,
      summary: busy ? BUSY[language] : o.summary,
      location: busy ? null : o.location,
      start: o.start,
      end: o.end,
      allDay: o.event.allDay,
      private: busy,
    };
  });
  const ics = serializeFeed(`${followee.name} (Homa)`, events, now);

  await beforeStore?.();
  if (built !== version) return ics;
  if (cache.size >= MAX_CACHED)
    for (const [k, v] of cache) if (v.version !== version || v.until <= now.getTime()) cache.delete(k);
  if (cache.size < MAX_CACHED) cache.set(hash, { version: built, until: now.getTime() + CACHE_MS, ics });
  return ics;
}
