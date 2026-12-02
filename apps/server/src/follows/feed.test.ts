// The private ICS feed for a followed person (7g): making and revoking the link, what each level
// shows, live access, caching and rate limits. Runs on a throwaway database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { feedIcs, feedsChanged, hashFeedToken } from '@/follows/feed';
import { createApp } from '@/http';
import type { NotifySettings } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;
const ORIGIN = 'http://localhost:3000';
const DAY = 86_400_000;
const notify: NotifySettings = { key: undefined, allowPrivate: false, appUrl: 'https://homa.example.com' };

describe.skipIf(!testDatabaseUrl)('follow feeds (7g)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bob = '';
  let adaId = '';
  let bobId = '';
  let adaCalendar = '';

  const call = async (method: string, path: string, cookie: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json & Json[] };
  };
  const signUp = async (email: string, name: string) => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = await app.request('/api/auth/get-session', { headers: { origin: ORIGIN, cookie } });
    const json = (await session.json()) as { user?: { id: string } };
    return { cookie, id: json.user?.id ?? '' };
  };
  const at = (days: number): string => new Date(Math.floor(Date.now() / DAY + days) * DAY).toISOString();
  const event = (summary: string, days: number, extra: Json = {}) =>
    call('POST', '/events', ada, {
      calendarId: adaCalendar,
      summary,
      description: 'private notes',
      location: 'Clinic',
      start: at(days),
      end: new Date(Date.parse(at(days)) + 3_600_000).toISOString(),
      tz: 'UTC',
      ...extra,
    });
  /** Bob follows Ada and makes a feed link; returns the token. */
  const feedToken = async (): Promise<string> => {
    await call('PUT', `/follows/${adaId}`, bob);
    const made = await call('POST', `/follows/${adaId}/feed`, bob);
    expect(made.status).toBe(200);
    const url = String(made.body.url);
    expect(url).toMatch(/^https:\/\/homa\.example\.com\/feeds\/[A-Za-z0-9_-]{43}\.ics$/);
    return url.split('/feeds/')[1]?.replace('.ics', '') ?? '';
  };
  const fetchFeed = (token: string, ip = '10.0.0.1') =>
    app.request(`/feeds/${token}.ics`, { headers: { 'x-forwarded-for': ip } });

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db), notify, trustedProxy: true });
    const a = await signUp('ada-feed@example.com', 'Ada');
    const b = await signUp('bob-feed@example.com', 'Bob');
    [ada, bob, adaId, bobId] = [a.cookie, b.cookie, a.id, b.id];
    adaCalendar = String((await call('GET', '/calendars', ada)).body[0]?.id);
    expect((await event('Dentist', 2)).status).toBe(201);
    expect((await event('Trip', 5, { allDay: true, end: at(7), location: null })).status).toBe(201);
    expect((await event('Long ago', -40)).status).toBe(201);
    expect((await event('Far ahead', 200)).status).toBe(201);
  });
  beforeEach(async () => {
    await t.db.delete(schema.follows);
    await t.db.delete(schema.personGrants);
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
  });
  afterAll(() => t.drop());

  test('a link stores only the hash of its token, and a new one replaces it', async () => {
    const first = await feedToken();
    const hash = (s: string): string => createHash('sha256').update(s).digest('hex');
    const [row] = await t.db.select().from(schema.follows).where(eq(schema.follows.followerId, bobId));
    expect(row?.feedTokenHash).toBe(hash(first));
    expect((await call('GET', '/follows', bob)).body[0]?.hasFeed).toBe(true);

    const second = await feedToken();
    expect(second).not.toBe(first);
    expect((await fetchFeed(first)).status).toBe(404);
    expect((await fetchFeed(second)).status).toBe(200);
  });

  test('at free/busy: "Busy", private, no location or description, within the window', async () => {
    const res = await fetchFeed(await feedToken());
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/calendar');
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    const ics = await res.text();
    expect(ics).toContain('X-WR-CALNAME:Ada (Homa)');
    expect(ics).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/SUMMARY:Busy/g)).toHaveLength(2);
    expect(ics.match(/CLASS:PRIVATE/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:');
    for (const hidden of ['Dentist', 'Trip', 'Clinic', 'DESCRIPTION', 'private notes'])
      expect(ics).not.toContain(hidden);
  });

  test('at read: titles and locations, never descriptions', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' });
    const ics = await (await fetchFeed(await feedToken())).text();
    expect(ics).toContain('SUMMARY:Dentist');
    expect(ics).toContain('LOCATION:Clinic');
    expect(ics).toContain('SUMMARY:Trip');
    expect(ics).not.toContain('CLASS:PRIVATE');
    expect(ics).not.toContain('DESCRIPTION');
    expect(ics).not.toContain('Long ago');
    expect(ics).not.toContain('Far ahead');
  });

  test("Busy is in the follower's language", async () => {
    await call('PATCH', '/admin/instance', ada, { defaultLanguage: 'fa' });
    try {
      expect(await (await fetchFeed(await feedToken())).text()).toContain('SUMMARY:مشغول');
    } finally {
      await call('PATCH', '/admin/instance', ada, { defaultLanguage: 'en' });
    }
  });

  test('access is live: lowering the level to none empties the feed on the next fetch', async () => {
    const token = await feedToken();
    expect(await (await fetchFeed(token)).text()).toContain('BEGIN:VEVENT');
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'none' });
    const res = await fetchFeed(token);
    expect(res.status).toBe(200);
    const ics = await res.text();
    expect(ics).toContain('X-WR-CALNAME:Ada (Homa)');
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  test('dead links are 404: unknown, turned off, unfollowed, follower removed', async () => {
    expect((await fetchFeed('x'.repeat(43))).status).toBe(404);
    expect((await app.request('/feeds/nonsense')).status).toBe(404);

    let token = await feedToken();
    expect((await call('DELETE', `/follows/${adaId}/feed`, bob)).status).toBe(204);
    expect((await fetchFeed(token)).status).toBe(404);
    expect((await call('GET', '/follows', bob)).body[0]?.hasFeed).toBe(false);

    token = await feedToken();
    await call('DELETE', `/follows/${adaId}`, bob);
    expect((await fetchFeed(token)).status).toBe(404);

    token = await feedToken();
    await call('DELETE', `/followers/${bobId}`, ada);
    expect((await fetchFeed(token)).status).toBe(404);
  });

  test('making or removing a link needs the follow', async () => {
    expect((await call('POST', `/follows/${adaId}/feed`, bob)).status).toBe(404);
    expect((await call('DELETE', `/follows/${adaId}/feed`, bob)).status).toBe(404);
    expect((await call('POST', `/follows/${adaId}/feed`, '')).status).toBe(401);
  });

  test('too many fetches from one address, or of one link, get a 429', async () => {
    const token = await feedToken();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await fetchFeed(token, '10.9.9.9')).status);
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
    // The link's own budget is spent too, whichever address asks.
    expect((await fetchFeed(token, '10.9.9.10')).status).toBe(429);
  });

  test('a feed built before a revocation is not cached as current', async () => {
    const token = await feedToken();
    // Revoke between the build and the store, as a concurrent request would.
    await feedIcs(t.db, hashFeedToken(token), new Date(), async () => {
      await call('DELETE', `/followers/${bobId}`, ada);
      feedsChanged();
    });
    expect((await fetchFeed(token)).status).toBe(404);
  });

  test('banned followers and followees get a 404 feed; banned people cannot be followed', async () => {
    const token = await feedToken();
    expect((await fetchFeed(token)).status).toBe(200);
    try {
      await t.db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, adaId));
      feedsChanged();
      expect((await fetchFeed(token)).status).toBe(404);
      expect((await call('PUT', `/follows/${adaId}`, bob)).status).toBe(404);
      await t.db.update(schema.users).set({ banned: false }).where(eq(schema.users.id, adaId));
      await t.db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, bobId));
      feedsChanged();
      expect((await fetchFeed(token)).status).toBe(404);
    } finally {
      await t.db.update(schema.users).set({ banned: false });
      feedsChanged();
    }
    expect((await fetchFeed(token)).status).toBe(200);
  });

  test('UIDs: plain events keep theirs when moved; recurring ones get one per occurrence', async () => {
    const plain = await event('Moves', 3);
    const series = await event('Daily', 4, { rrule: 'FREQ=DAILY;COUNT=2' });
    try {
      await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' });
      const token = await feedToken();
      const uids = (ics: string): string[] => [...ics.matchAll(/UID:(\S+)/g)].map((m) => m[1] ?? '');
      const first = uids(await (await fetchFeed(token)).text());
      expect(first).toContain(`${plain.body.id}@homa`);
      expect(first.filter((u) => u.startsWith(`${series.body.id}-`))).toHaveLength(2);
      await call('PATCH', `/events/${plain.body.id}`, ada, {
        start: at(6),
        end: new Date(Date.parse(at(6)) + 3_600_000).toISOString(),
      });
      feedsChanged();
      expect(uids(await (await fetchFeed(token)).text())).toContain(`${plain.body.id}@homa`);
    } finally {
      await call('DELETE', `/events/${plain.body.id}`, ada);
      await call('DELETE', `/events/${series.body.id}`, ada);
    }
  });
});
