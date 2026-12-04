// CalDAV (9d) on a throwaway database: Basic auth with a `dav` key, the native calendars served
// (never shared or synced ones), sync-collection deltas after REST writes, ETag preconditions,
// read-only calendars, routine sessions, and a round trip with Homa's own CalDAV client.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { caldavAdapter, DEFAULT_FETCH_POLICY, EMPTY_CURSOR } from '@homa/sync';
import { and, eq, inArray } from 'drizzle-orm';
import { createKey } from '@/api-keys';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { DAV_FAILURE_LIMIT, DAV_IP_FAILURE_LIMIT } from './routes';

const ORIGIN = 'http://localhost:3000';
type Json = Record<string, unknown>;

const ics = (uid: string, extra = '', start = '20261210T090000Z', end = '20261210T100000Z') =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Test//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    'DTSTAMP:20261201T000000Z',
    `DTSTART:${start}`,
    `DTEND:${end}`,
    'SUMMARY:From a calendar app',
    ...(extra ? [extra] : []),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');

const SYNC = (token: string) =>
  `<d:sync-collection xmlns:d="DAV:"><d:sync-token>${token}</d:sync-token><d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>`;
const tokenIn = (xml: string) => /<d:sync-token>([^<]+)</.exec(xml)?.[1] ?? '';

describe.skipIf(!testDatabaseUrl)('CalDAV (9d)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof testAuth>;
  let ada = { cookie: '', id: '', calendarId: '', key: '' };
  let ipN = 0;

  const signUp = async (email: string) => {
    const raw = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name: 'Ada' }),
    });
    const cookie = raw.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = (await (await app.request('/api/auth/get-session', { headers: { cookie } })).json()) as Json;
    const id = String((session.user as Json).id);
    const cals = (await (await app.request('/api/calendars', { headers: { cookie } })).json()) as Json[];
    return { cookie, id, calendarId: String(cals[0]?.id) };
  };
  const api = async (method: string, path: string, body?: unknown, cookie = ada.cookie) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Json };
  };
  const basic = (login: string, password: string) => `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}`;
  /** A DAV request; each gets its own client address unless one is given. */
  const dav = (
    method: string,
    path: string,
    opts: { body?: string; headers?: Record<string, string>; login?: string; key?: string | null; ip?: string } = {},
  ) =>
    app.request(path, {
      method,
      body: opts.body,
      headers: {
        'x-forwarded-for': opts.ip ?? `10.0.0.${++ipN % 250}`,
        ...(opts.key === null
          ? {}
          : { authorization: basic(opts.login ?? 'ada-dav@example.com', opts.key ?? ada.key) }),
        ...opts.headers,
      },
    });
  const cal = () => `/dav/calendars/${ada.id}/${ada.calendarId}/`;

  beforeAll(async () => {
    t = await freshDb();
    auth = testAuth(t.db);
    app = createApp({ db: t.db, auth, trustedProxy: true });
    ada = { ...(await signUp('ada-dav@example.com')), key: '' };
    ada.key = (await createKey(auth, ada.id, { name: 'Phone', scopes: ['dav'], expiresInDays: null })).key;
  });
  afterAll(async () => {
    await t?.drop();
  });

  describe('auth', () => {
    test('no credentials: 401 with a Basic challenge; OPTIONS and the well-known redirect are open', async () => {
      const res = await dav('PROPFIND', '/dav/', { key: null });
      expect(res.status).toBe(401);
      expect(res.headers.get('www-authenticate')).toContain('Basic realm="Homa"');
      expect((await dav('OPTIONS', '/dav/', { key: null })).headers.get('dav')).toContain('calendar-access');
      const wk = await dav('PROPFIND', '/.well-known/caldav', { key: null });
      expect(wk.status).toBe(301);
      expect(wk.headers.get('location')).toBe('/dav/');
    });

    test('email in any case or the username, with a dav key', async () => {
      expect((await dav('PROPFIND', '/dav/', { login: 'ADA-DAV@Example.com', headers: { depth: '0' } })).status).toBe(
        207,
      );
      const [u] = await t.db
        .select({ username: schema.users.username })
        .from(schema.users)
        .where(eq(schema.users.id, ada.id));
      expect((await dav('PROPFIND', '/dav/', { login: String(u?.username), headers: { depth: '0' } })).status).toBe(
        207,
      );
    });

    test('read and write keys, revoked keys, wrong people and banned people get 401', async () => {
      const write = await createKey(auth, ada.id, { name: 'Script', scopes: ['read', 'write'], expiresInDays: null });
      expect((await dav('PROPFIND', '/dav/', { key: write.key })).status).toBe(401);
      expect((await dav('PROPFIND', '/dav/', { key: 'homa_nonsense' })).status).toBe(401);

      const bob = await signUp('bob-dav@example.com');
      const bobKey = await createKey(auth, bob.id, { name: 'Phone', scopes: ['dav'], expiresInDays: null });
      // Bob's key with Ada's email.
      expect((await dav('PROPFIND', '/dav/', { key: bobKey.key })).status).toBe(401);

      const revoked = await createKey(auth, ada.id, { name: 'Old', scopes: ['dav'], expiresInDays: null });
      expect((await dav('PROPFIND', '/dav/', { key: revoked.key, headers: { depth: '0' } })).status).toBe(207);
      await api('DELETE', `/api-keys/${revoked.id}`);
      expect((await dav('PROPFIND', '/dav/', { key: revoked.key })).status).toBe(401);

      await t.db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, bob.id));
      expect((await dav('PROPFIND', '/dav/', { login: 'bob-dav@example.com', key: bobKey.key })).status).toBe(401);
    });

    test('too many failures for one login from one address: 429 for it, even with the right key', async () => {
      for (let i = 0; i < DAV_FAILURE_LIMIT; i++)
        expect((await dav('PROPFIND', '/dav/', { key: 'homa_wrong', ip: '192.0.2.9' })).status).toBe(401);
      expect((await dav('PROPFIND', '/dav/', { ip: '192.0.2.9' })).status).toBe(429);
      // The same login in another case is the same login.
      expect((await dav('PROPFIND', '/dav/', { ip: '192.0.2.9', login: ' ADA-dav@example.com' })).status).toBe(429);
      expect((await dav('PROPFIND', '/dav/', { ip: '192.0.2.10', headers: { depth: '0' } })).status).toBe(207);
      // Someone else behind the same address still gets in with their own key.
      const dee = await signUp('dee-dav@example.com');
      const deeKey = await createKey(auth, dee.id, { name: 'Phone', scopes: ['dav'], expiresInDays: null });
      const other = { ip: '192.0.2.9', login: 'dee-dav@example.com', key: deeKey.key, headers: { depth: '0' } };
      expect((await dav('PROPFIND', '/dav/', other)).status).toBe(207);
    });

    test('too many failures from one address across logins: 429 for every login there', async () => {
      const ip = '192.0.2.77';
      for (let i = 0; i < DAV_IP_FAILURE_LIMIT; i++)
        expect(
          (await dav('PROPFIND', '/dav/', { ip, login: `nobody-${i}@example.com`, key: 'homa_wrong' })).status,
        ).toBe(401);
      expect((await dav('PROPFIND', '/dav/', { ip, headers: { depth: '0' } })).status).toBe(429);
    });
  });

  describe('calendars', () => {
    test('only own native calendars are listed; others are 404', async () => {
      const bob = await signUp('carol-dav@example.com');
      await t.db
        .insert(schema.calendarGrants)
        .values({ calendarId: bob.calendarId, granteeUserId: ada.id, level: 'edit' });
      const [conn] = await t.db
        .insert(schema.connections)
        .values({ ownerUserId: ada.id, provider: 'ics', credentials: 'x' })
        .returning();
      const [synced] = await t.db
        .insert(schema.calendars)
        .values({ ownerUserId: ada.id, name: 'Feed', connectionId: conn?.id, readOnly: true })
        .returning();
      const res = await dav('PROPFIND', `/dav/calendars/${ada.id}/`, { headers: { depth: '1' } });
      const body = await res.text();
      expect(res.status).toBe(207);
      expect(body).toContain(ada.calendarId);
      expect(body).not.toContain(bob.calendarId);
      expect(body).not.toContain(String(synced?.id));
      expect(body).not.toContain('/tasks/');
      expect((await dav('PROPFIND', `/dav/calendars/${ada.id}/${bob.calendarId}/`)).status).toBe(404);
      expect((await dav('PROPFIND', `/dav/calendars/${bob.id}/`)).status).toBe(404);
    });

    test('a read-only native calendar is served read-only: writes are 403', async () => {
      const [ro] = await t.db
        .insert(schema.calendars)
        .values({ ownerUserId: ada.id, name: 'Locked', readOnly: true })
        .returning();
      const path = `/dav/calendars/${ada.id}/${ro?.id}/`;
      const props = await (await dav('PROPFIND', path, { headers: { depth: '0' } })).text();
      expect(props).toContain('<d:read/>');
      expect(props).not.toContain('<d:write/>');
      expect((await dav('PUT', `${path}x.ics`, { body: ics('x') })).status).toBe(403);
    });
  });

  describe('events', () => {
    test('sync-collection: REST create, update and delete show in the delta', async () => {
      const first = await (await dav('REPORT', cal(), { body: SYNC('') })).text();
      const token = tokenIn(first);
      expect(token).toMatch(/^http:\/\/homa\.app\/ns\/sync\/\d+$/);

      const made = await api('POST', '/events', {
        calendarId: ada.calendarId,
        summary: 'Standup',
        start: '2026-12-10T09:00:00Z',
        end: '2026-12-10T09:15:00Z',
        tz: 'Europe/London',
      });
      expect(made.status).toBe(201);
      const uid = String(made.body.uid);
      const href = `${cal()}${encodeURIComponent(uid)}.ics`;
      const d1 = await (await dav('REPORT', cal(), { body: SYNC(token) })).text();
      expect(d1).toContain(`<d:href>${href}</d:href><d:propstat>`);

      const got = await dav('GET', href);
      expect(got.status).toBe(200);
      const text = await got.text();
      expect(text).toContain('SUMMARY:Standup');
      expect(text).toContain('TZID=Europe/London');
      const etag = got.headers.get('etag');

      await api('PATCH', `/events/${made.body.id}`, { summary: 'Daily standup' });
      const d2 = await (await dav('REPORT', cal(), { body: SYNC(tokenIn(d1)) })).text();
      expect(d2).toContain(href);
      const after = await dav('GET', href);
      expect(after.headers.get('etag')).not.toBe(etag);

      await api('DELETE', `/events/${made.body.id}`);
      const d3 = await (await dav('REPORT', cal(), { body: SYNC(tokenIn(d2)) })).text();
      expect(d3).toContain(`<d:href>${href}</d:href><d:status>HTTP/1.1 404 Not Found</d:status>`);
      // Nothing since.
      expect(await (await dav('REPORT', cal(), { body: SYNC(tokenIn(d3)) })).text()).not.toContain('.ics');
      expect((await dav('REPORT', cal(), { body: SYNC('http://homa.app/ns/sync/99999999') })).status).toBe(403);
    });

    test('PUT creates and replaces through the event service; If-Match and If-None-Match give 412', async () => {
      const path = `${cal()}app-1.ics`;
      const made = await dav('PUT', path, { body: ics('app-1'), headers: { 'if-none-match': '*' } });
      expect(made.status).toBe(201);
      const etag = made.headers.get('etag') ?? '';
      const list = await api('GET', '/occurrences?from=2026-12-10T00:00:00Z&to=2026-12-11T00:00:00Z');
      expect(JSON.stringify(list.body)).toContain('From a calendar app');

      expect((await dav('PUT', path, { body: ics('app-1'), headers: { 'if-none-match': '*' } })).status).toBe(412);
      expect((await dav('PUT', path, { body: ics('app-1'), headers: { 'if-match': '"1"' } })).status).toBe(412);
      const moved = await dav('PUT', path, {
        body: ics('app-1', 'RRULE:FREQ=WEEKLY;COUNT=3', '20261210T110000Z', '20261210T120000Z'),
        headers: { 'if-match': etag },
      });
      expect(moved.status).toBe(204);
      expect(moved.headers.get('etag')).not.toBe(etag);
      expect(await (await dav('GET', path)).text()).toContain('RRULE:FREQ=WEEKLY;COUNT=3');

      // The UID is already in the calendar under another name (no-uid-conflict).
      expect((await dav('PUT', `${cal()}other.ics`, { body: ics('app-1') })).status).toBe(403);
      expect((await dav('PUT', `${cal()}bad.ics`, { body: 'nonsense' })).status).toBe(400);

      expect((await dav('DELETE', path, { headers: { 'if-match': etag } })).status).toBe(412);
      expect((await dav('DELETE', path, { headers: { 'if-match': moved.headers.get('etag') ?? '' } })).status).toBe(
        204,
      );
      expect((await dav('GET', path)).status).toBe(404);
    });

    test('an object named other than its UID keeps its name for GET, PUT, DELETE, reports and sync', async () => {
      const token = tokenIn(await (await dav('REPORT', cal(), { body: SYNC('') })).text());
      const path = `${cal()}foo.ics`;
      const made = await dav('PUT', path, { body: ics('named-uid'), headers: { 'if-none-match': '*' } });
      expect(made.status).toBe(201);
      expect((await dav('GET', `${cal()}named-uid.ics`)).status).toBe(404);
      const got = await dav('GET', path);
      expect(await got.text()).toContain('UID:named-uid');
      expect(got.headers.get('etag')).toBe(made.headers.get('etag'));

      const listing = await (await dav('PROPFIND', cal(), { headers: { depth: '1' } })).text();
      expect(listing).toContain(`<d:href>${path}</d:href>`);
      expect(listing).not.toContain('named-uid.ics');
      const multiget = `<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><d:href>${path}</d:href></c:calendar-multiget>`;
      const mg = await (await dav('REPORT', cal(), { body: multiget })).text();
      expect(mg).toContain(`<d:href>${path}</d:href><d:propstat>`);
      expect(mg).toContain('UID:named-uid');
      const delta = await (await dav('REPORT', cal(), { body: SYNC(token) })).text();
      expect(delta).toContain(`<d:href>${path}</d:href><d:propstat>`);

      // A change from the app keeps the name.
      const [row] = await t.db.select().from(schema.events).where(eq(schema.events.uid, 'named-uid'));
      await api('PATCH', `/events/${row?.id}`, { summary: 'Renamed in Homa' });
      expect(await (await dav('GET', path)).text()).toContain('SUMMARY:Renamed in Homa');

      const replaced = await dav('PUT', path, {
        body: ics('named-uid', 'LOCATION:Room 2'),
        headers: { 'if-match': (await dav('GET', path)).headers.get('etag') ?? '' },
      });
      expect(replaced.status).toBe(204);
      expect((await dav('PUT', path, { body: ics('someone-else') })).status).toBe(400);
      expect((await dav('PUT', `${cal()}bar.ics`, { body: ics('named-uid') })).status).toBe(403);

      expect((await dav('DELETE', path, { headers: { 'if-match': replaced.headers.get('etag') ?? '' } })).status).toBe(
        204,
      );
      expect((await dav('GET', path)).status).toBe(404);
      const gone = await (await dav('REPORT', cal(), { body: SYNC(tokenIn(delta)) })).text();
      expect(gone).toContain(`<d:href>${path}</d:href><d:status>HTTP/1.1 404 Not Found</d:status>`);
      // The name is free again for another UID, and the old tombstone doesn't show twice.
      expect((await dav('PUT', path, { body: ics('second-uid') })).status).toBe(201);
      const again = await (await dav('REPORT', cal(), { body: SYNC(tokenIn(delta)) })).text();
      expect(again.split(`<d:href>${path}</d:href>`)).toHaveLength(2);
    });

    test('two PUTs with If-None-Match: * for one new object at once: one 201, one 412', async () => {
      const path = `${cal()}race.ics`;
      const put = () => dav('PUT', path, { body: ics('race'), headers: { 'if-none-match': '*' } });
      const statuses = (await Promise.all([put(), put()])).map((r) => r.status).sort();
      expect(statuses).toEqual([201, 412]);
    });

    test('a second write to a calendar waits for the first to commit, so change numbers commit in order', async () => {
      const mk = async (summary: string) =>
        String(
          (
            await api('POST', '/events', {
              calendarId: ada.calendarId,
              summary,
              start: '2026-12-20T09:00:00Z',
              end: '2026-12-20T10:00:00Z',
              tz: 'UTC',
            })
          ).body.id,
        );
      const [first, second] = [await mk('First'), await mk('Second')];
      const order: string[] = [];
      let release = (): void => {};
      const held = new Promise<void>((r) => {
        release = r;
      });
      let wrote = (): void => {};
      const firstWrote = new Promise<void>((r) => {
        wrote = r;
      });
      const a = t.db.transaction(async (tx) => {
        await tx.update(schema.events).set({ summary: 'First, changed' }).where(eq(schema.events.id, first));
        wrote();
        await held;
        order.push('first commits');
      });
      await firstWrote;
      const b = t.db.transaction(async (tx) => {
        await tx.update(schema.events).set({ summary: 'Second, changed' }).where(eq(schema.events.id, second));
        order.push('second wrote');
      });
      await Bun.sleep(300);
      expect(order).toEqual([]);
      release();
      await Promise.all([a, b]);
      expect(order).toEqual(['first commits', 'second wrote']);
      const seqs = await t.db
        .select({ uid: schema.events.uid, id: schema.events.id, seq: schema.davChanges.seq })
        .from(schema.events)
        .innerJoin(
          schema.davChanges,
          and(eq(schema.davChanges.calendarId, schema.events.calendarId), eq(schema.davChanges.uid, schema.events.uid)),
        )
        .where(inArray(schema.events.id, [first, second]));
      const seqOf = (id: string) => Number(seqs.find((r) => r.id === id)?.seq);
      expect(seqOf(first)).toBeLessThan(seqOf(second));
    });

    test('calendar-query time range finds the event; overrides come with their series', async () => {
      const path = `${cal()}series.ics`;
      const body = ics('series', 'RRULE:FREQ=DAILY;COUNT=5').replace(
        'END:VCALENDAR',
        'BEGIN:VEVENT\r\nUID:series\r\nDTSTAMP:20261201T000000Z\r\nRECURRENCE-ID:20261211T090000Z\r\nDTSTART:20261211T130000Z\r\nDTEND:20261211T140000Z\r\nSUMMARY:Moved\r\nEND:VEVENT\r\nEND:VCALENDAR',
      );
      expect((await dav('PUT', path, { body })).status).toBe(201);
      const query = (start: string, end: string) =>
        `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${start}" end="${end}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
      const hit = await (await dav('REPORT', cal(), { body: query('20261213T000000Z', '20261214T000000Z') })).text();
      expect(hit).toContain('series.ics');
      expect(hit).toContain('RECURRENCE-ID');
      const miss = await (await dav('REPORT', cal(), { body: query('20270301T000000Z', '20270302T000000Z') })).text();
      expect(miss).not.toContain('series.ics');
    });

    test('a PUT that adds a repeat rule to a routine session is 403', async () => {
      const [routine] = await t.db
        .insert(schema.routines)
        .values({
          userId: ada.id,
          title: 'Run',
          durationMinutes: 30,
          perWeek: 2,
          tz: 'UTC',
          calendarId: ada.calendarId,
        })
        .returning();
      const path = `${cal()}session.ics`;
      expect((await dav('PUT', path, { body: ics('session') })).status).toBe(201);
      await t.db.update(schema.events).set({ routineId: routine?.id }).where(eq(schema.events.uid, 'session'));
      expect((await dav('PUT', path, { body: ics('session', 'RRULE:FREQ=DAILY') })).status).toBe(403);
      // Moving it is fine.
      expect(
        (await dav('PUT', path, { body: ics('session', '', '20261212T090000Z', '20261212T093000Z') })).status,
      ).toBe(204);
    });

    test("Homa's CalDAV client round trip: discover, list, pull, delta, push and delete", async () => {
      const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => app.fetch(req) });
      try {
        const adapter = caldavAdapter(
          { serverUrl: `http://127.0.0.1:${server.port}/`, username: 'ada-dav@example.com', password: ada.key },
          { floatingTz: 'UTC', policy: { ...DEFAULT_FETCH_POLICY, allowPrivate: true } },
        );
        expect(await adapter.discover()).toBe(`http://127.0.0.1:${server.port}/dav/calendars/${ada.id}/`);
        const cals = await adapter.listCalendars();
        const mine = cals.find((c) => c.remoteId?.includes(ada.calendarId));
        if (!mine) throw new Error('calendar not listed');
        expect(mine.readOnly).toBe(false);

        const first = await adapter.pullChanges(mine, EMPTY_CURSOR);
        if (first.kind !== 'delta') throw new Error(`expected a delta, got ${first.kind}`);
        const known = new Map(first.changed.map((r) => [r.href, r.etag]));
        expect(first.cursor.syncToken).toMatch(/sync\/\d+$/);

        const made = await api('POST', '/events', {
          calendarId: ada.calendarId,
          summary: 'From the web',
          start: '2026-12-15T09:00:00Z',
          end: '2026-12-15T10:00:00Z',
          tz: 'UTC',
        });
        const second = await adapter.pullChanges(mine, first.cursor, known);
        if (second.kind !== 'delta') throw new Error(`expected a delta, got ${second.kind}`);
        expect(second.changed.map((r) => r.events[0]?.summary)).toEqual(['From the web']);
        expect(second.deleted).toEqual([]);

        const href = adapter.newHref(mine.remoteId ?? '', 'client-1');
        const pushed = await adapter.pushChange({ kind: 'put', href, ics: ics('client-1'), etag: null });
        expect(pushed.etag).toMatch(/^"\d+"$/);
        const third = await adapter.pullChanges(mine, second.cursor, known);
        if (third.kind !== 'delta') throw new Error(`expected a delta, got ${third.kind}`);
        expect(third.changed.map((r) => r.href)).toEqual([href]);

        await adapter.pushChange({ kind: 'delete', href, etag: pushed.etag ?? '' });
        await api('DELETE', `/events/${made.body.id}`);
        const fourth = await adapter.pullChanges(mine, third.cursor, known);
        if (fourth.kind !== 'delta') throw new Error(`expected a delta, got ${fourth.kind}`);
        expect(fourth.deleted).toHaveLength(2);
      } finally {
        server.stop(true);
      }
    });

    test('deleting the account removes its change log (triggers survive the cascade)', async () => {
      const zed = await signUp('zed-dav@example.com');
      await api(
        'POST',
        '/events',
        {
          calendarId: zed.calendarId,
          summary: 'x',
          start: '2026-12-15T09:00:00Z',
          end: '2026-12-15T10:00:00Z',
          tz: 'UTC',
        },
        zed.cookie,
      );
      await api('POST', '/tasks', { title: 'x', tz: 'UTC' }, zed.cookie);
      await t.db.delete(schema.users).where(eq(schema.users.id, zed.id));
      expect(await t.db.$count(schema.davChanges, eq(schema.davChanges.calendarId, zed.calendarId))).toBe(0);
      expect(await t.db.$count(schema.davTaskChanges, eq(schema.davTaskChanges.userId, zed.id))).toBe(0);
    });
  });

  describe('tasks', () => {
    const tasks = () => `/dav/calendars/${ada.id}/tasks/`;
    const vtodo = (uid: string, lines: string[]) =>
      ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', `UID:${uid}`, ...lines, 'END:VTODO', 'END:VCALENDAR', ''].join(
        '\r\n',
      );
    const taskList = async () => (await api('GET', '/tasks')).body as unknown as Json[];

    test('off by default: no Tasks collection', async () => {
      const home = await (await dav('PROPFIND', `/dav/calendars/${ada.id}/`, { headers: { depth: '1' } })).text();
      expect(home).not.toContain('/tasks/');
      expect((await dav('PROPFIND', tasks(), { headers: { depth: '0' } })).status).toBe(404);
      expect((await dav('PUT', `${tasks()}t.ics`, { body: vtodo('t', ['SUMMARY:x']) })).status).toBe(404);
    });

    test('turned on in settings: VTODOs map both ways and go through the tasks service', async () => {
      const on = await api('PATCH', '/settings', { davTasks: true });
      expect(on.status).toBe(200);
      expect(on.body.davTasks).toBe(true);
      const props = await (
        await dav('PROPFIND', tasks(), {
          headers: { depth: '0' },
          body: '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:supported-calendar-component-set/></d:prop></d:propfind>',
        })
      ).text();
      expect(props).toContain('<c:comp name="VTODO"/>');

      const project = await api('POST', '/projects', { name: 'Home' });
      const parent = await api('POST', '/tasks', { title: 'Trip', tz: 'UTC' });
      const made = await api('POST', '/tasks', {
        title: 'Book train',
        tz: 'Europe/London',
        notes: 'Return',
        priority: 3,
        dueDate: '2026-12-05',
        dueTime: '17:30',
        parentId: parent.body.id,
        tags: ['travel'],
      });
      expect(made.status).toBe(201);
      const got = await (await dav('GET', `${tasks()}${encodeURIComponent(String(made.body.uid))}.ics`)).text();
      expect(got).toContain('SUMMARY:Book train');
      expect(got).toContain('DUE;TZID=Europe/London:20261205T173000');
      expect(got).toContain('PRIORITY:1');
      expect(got).toContain(`RELATED-TO:${parent.body.uid}`);
      expect(got).toContain('CATEGORIES:travel');

      const token = tokenIn(await (await dav('REPORT', tasks(), { body: SYNC('') })).text());
      // A new task from the client, in a project, done at once.
      const put = await dav('PUT', `${tasks()}rem-1.ics`, {
        body: vtodo('rem-1', [
          'SUMMARY:Water plants',
          'PRIORITY:9',
          'CATEGORIES:Home,green',
          'DUE;VALUE=DATE:20261206',
        ]),
        headers: { 'if-none-match': '*' },
      });
      expect(put.status).toBe(201);
      const row = (await taskList()).find((x) => x.uid === 'rem-1');
      expect(row).toMatchObject({
        title: 'Water plants',
        priority: 1,
        projectId: project.body.id,
        tags: ['green'],
        dueDate: '2026-12-06',
      });
      // Ticked in the app; no CATEGORIES in the body keeps project and tags.
      const done = await dav('PUT', `${tasks()}rem-1.ics`, {
        body: vtodo('rem-1', ['SUMMARY:Water plants', 'STATUS:COMPLETED', 'COMPLETED:20261203T100000Z']),
        headers: { 'if-match': put.headers.get('etag') ?? '' },
      });
      expect(done.status).toBe(204);
      const completed = ((await api('GET', '/tasks?completed=true')).body as unknown as Json[]).find(
        (x) => x.uid === 'rem-1',
      );
      expect(completed).toMatchObject({ projectId: project.body.id, tags: ['green'] });
      expect(completed?.completedAt).toBeString();

      const delta = await (await dav('REPORT', tasks(), { body: SYNC(token) })).text();
      expect(delta).toContain('rem-1.ics');
      // A name that isn't the UID is kept; the name now holds that UID.
      expect((await dav('PUT', `${tasks()}x.ics`, { body: vtodo('y', ['SUMMARY:x']) })).status).toBe(201);
      expect(await (await dav('GET', `${tasks()}x.ics`)).text()).toContain('UID:y');
      expect((await dav('PUT', `${tasks()}x.ics`, { body: vtodo('z', ['SUMMARY:x']) })).status).toBe(400);
      expect((await dav('PUT', `${tasks()}rem-1.ics`, { body: ics('rem-1') })).status).toBe(400);

      expect((await dav('DELETE', `${tasks()}rem-1.ics`)).status).toBe(204);
      expect((await api('GET', '/tasks?completed=true')).body).not.toContainEqual(
        expect.objectContaining({ uid: 'rem-1' }),
      );
      const gone = await (await dav('REPORT', tasks(), { body: SYNC(tokenIn(delta)) })).text();
      expect(gone).toMatch(/rem-1\.ics<\/d:href><d:status>HTTP\/1.1 404/);
    });
  });
});
