import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('per-person sharing levels (7g)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bob = '';
  let adaId = '';
  let bobId = '';
  let adaCalendar = '';
  let circleId = '';

  const call = async (method: string, path: string, cookie: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json & Json[] };
  };
  const signUp = async (email: string, name: string) => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ email, password: 'correct horse battery', name }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = await app.request('/api/auth/get-session', {
      headers: { origin: 'http://localhost:3000', cookie },
    });
    const json = (await session.json()) as { user?: { id: string } };
    return { cookie, id: json.user?.id ?? '' };
  };
  /** Bob's access to one of Ada's calendars, or undefined when he can't see it. */
  const bobSees = async (calendarId: string) =>
    (await call('GET', '/calendars', bob)).body.find((c) => c.id === calendarId)?.access;
  const circleGrant = (calendarId: string, level: string) =>
    call('PUT', `/calendars/${calendarId}/grants`, ada, { defaultAccess: null, grants: [{ circleId, level }] });

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db) });
    const a = await signUp('ada-person-grants@example.com', 'Ada');
    const b = await signUp('bob-person-grants@example.com', 'Bob');
    ada = a.cookie;
    bob = b.cookie;
    adaId = a.id;
    bobId = b.id;
    adaCalendar = String((await call('GET', '/calendars', ada)).body[0]?.id);
    circleId = String((await call('POST', '/circles', ada, { name: 'Friends', memberIds: [bobId] })).body.id);
  });
  beforeEach(async () => {
    await t.db.delete(schema.personGrants);
    await t.db.delete(schema.calendarGrants);
  });
  afterAll(() => t.drop());

  test('a person level read beats a circle grant of freebusy', async () => {
    expect((await circleGrant(adaCalendar, 'freebusy')).status).toBe(200);
    expect(await bobSees(adaCalendar)).toBe('freebusy');
    expect((await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' })).status).toBe(200);
    expect(await bobSees(adaCalendar)).toBe('read');
  });

  test('a person level none hides the calendar even with a circle read', async () => {
    await circleGrant(adaCalendar, 'read');
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'none' });
    expect(await bobSees(adaCalendar)).toBeUndefined();
    // The single-calendar path agrees.
    expect((await call('GET', `/calendars/${adaCalendar}/events`, bob)).status).toBe(404);
  });

  test('a calendar grant of freebusy beats a person level of read', async () => {
    await call('PUT', `/calendars/${adaCalendar}/grants`, ada, {
      defaultAccess: null,
      grants: [{ userId: bobId, level: 'freebusy' }],
    });
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' });
    expect(await bobSees(adaCalendar)).toBe('freebusy');
  });

  test('the person level covers a calendar created after it was set', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    const made = await call('POST', '/calendars', ada, { name: 'Later' });
    expect(made.status).toBe(201);
    expect(await bobSees(String(made.body.id))).toBe('freebusy');
  });

  test('GET lists levels with the person; PUT replaces; DELETE removes', async () => {
    expect<unknown>((await call('GET', '/person-grants', ada)).body).toEqual([]);
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    const put = await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' });
    expect<unknown>(put.body).toEqual({ person: { id: bobId, name: 'Bob' }, level: 'read' });
    expect<unknown>((await call('GET', '/person-grants', ada)).body).toEqual([
      { person: { id: bobId, name: 'Bob' }, level: 'read' },
    ]);
    // Bob's own list is his own levels, not Ada's.
    expect<unknown>((await call('GET', '/person-grants', bob)).body).toEqual([]);
    expect((await call('DELETE', `/person-grants/${bobId}`, ada)).status).toBe(204);
    expect<unknown>((await call('GET', '/person-grants', ada)).body).toEqual([]);
    expect((await call('DELETE', `/person-grants/${bobId}`, ada)).status).toBe(404);
  });

  test('edit, an unknown person or yourself is a 400', async () => {
    expect((await call('PUT', `/person-grants/${bobId}`, ada, { level: 'edit' })).status).toBe(400);
    expect((await call('PUT', '/person-grants/nobody-here', ada, { level: 'read' })).status).toBe(400);
    expect((await call('PUT', `/person-grants/${adaId}`, ada, { level: 'read' })).status).toBe(400);
  });

  test('needs a session', async () => {
    expect((await call('GET', '/person-grants', '')).status).toBe(401);
  });
});
