import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('follows and followers (7g)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bob = '';
  let carol = '';
  let adaId = '';
  let bobId = '';
  let carolId = '';
  let adaCalendar = '';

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

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db) });
    const a = await signUp('ada-follows@example.com', 'Ada');
    const b = await signUp('bob-follows@example.com', 'Bob');
    const c = await signUp('carol-follows@example.com', 'Carol');
    [ada, bob, carol] = [a.cookie, b.cookie, c.cookie];
    [adaId, bobId, carolId] = [a.id, b.id, c.id];
    adaCalendar = String((await call('GET', '/calendars', ada)).body[0]?.id);
  });
  beforeEach(async () => {
    await t.db.delete(schema.follows);
    await t.db.delete(schema.personGrants);
    await t.db.delete(schema.calendarGrants);
  });
  afterAll(() => t.drop());

  test('following needs freebusy on one of their calendars; otherwise 404, as for nobody', async () => {
    expect((await call('PUT', `/follows/${adaId}`, bob)).status).toBe(404);
    expect((await call('PUT', '/follows/nobody-here', bob)).status).toBe(404);
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    const put = await call('PUT', `/follows/${adaId}`, bob);
    expect(put.status).toBe(200);
    expect<unknown>(put.body).toMatchObject({ person: { id: adaId, name: 'Ada' }, hasFeed: false });
    // A calendar grant of none on her only calendar beats the person level: no longer followable.
    await call('PUT', `/calendars/${adaCalendar}/grants`, ada, {
      defaultAccess: null,
      grants: [{ userId: bobId, level: 'none' }],
    });
    expect((await call('PUT', `/follows/${adaId}`, bob)).status).toBe(404);
  });

  test('following yourself is a 400', async () => {
    expect((await call('PUT', `/follows/${bobId}`, bob)).status).toBe(400);
  });

  test('following twice is idempotent', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'read' });
    const first = await call('PUT', `/follows/${adaId}`, bob);
    const second = await call('PUT', `/follows/${adaId}`, bob);
    expect(second.status).toBe(200);
    expect(second.body.createdAt).toBe(first.body.createdAt);
    expect((await call('GET', '/follows', bob)).body).toHaveLength(1);
  });

  test('GET /follows and /followers list both sides with the effective level', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    await call('PUT', `/person-grants/${carolId}`, ada, { level: 'freebusy' });
    // A calendar grant beats the per-person level, and the highest across her calendars counts.
    const second = String((await call('POST', '/calendars', ada, { name: 'Second' })).body.id);
    await call('PUT', `/calendars/${second}/grants`, ada, {
      defaultAccess: null,
      grants: [{ userId: carolId, level: 'edit' }],
    });
    await call('PUT', `/follows/${adaId}`, bob);
    await call('PUT', `/follows/${adaId}`, carol);

    const mine = await call('GET', '/follows', bob);
    expect(mine.status).toBe(200);
    expect<unknown>(mine.body).toEqual([
      { person: { id: adaId, name: 'Ada' }, hasFeed: false, createdAt: expect.any(String) },
    ]);
    const followers = await call('GET', '/followers', ada);
    expect<unknown>(followers.body).toEqual([
      { person: { id: bobId, name: 'Bob' }, level: 'freebusy', createdAt: expect.any(String) },
      { person: { id: carolId, name: 'Carol' }, level: 'edit', createdAt: expect.any(String) },
    ]);
    // A follower Ada no longer shares with shows at none.
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'none' });
    expect((await call('GET', '/followers', ada)).body[0]).toMatchObject({ person: { id: bobId }, level: 'none' });
    expect<unknown>((await call('GET', '/followers', bob)).body).toEqual([]);
    await call('DELETE', `/calendars/${second}`, ada);
  });

  test('unfollow and remove a follower', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    await call('PUT', `/follows/${adaId}`, bob);
    expect((await call('DELETE', `/follows/${adaId}`, bob)).status).toBe(204);
    expect<unknown>((await call('GET', '/follows', bob)).body).toEqual([]);
    expect((await call('DELETE', `/follows/${adaId}`, bob)).status).toBe(404);

    await call('PUT', `/follows/${adaId}`, bob);
    expect((await call('DELETE', `/followers/${bobId}`, ada)).status).toBe(204);
    expect<unknown>((await call('GET', '/follows', bob)).body).toEqual([]);
    expect((await call('DELETE', `/followers/${bobId}`, ada)).status).toBe(404);
  });

  test('GET /calendars marks the owners you follow', async () => {
    await call('PUT', `/person-grants/${bobId}`, ada, { level: 'freebusy' });
    const owner = async () =>
      (await call('GET', '/calendars', bob)).body.find((c) => c.id === adaCalendar)?.owner as Json | undefined;
    expect(await owner()).toEqual({ id: adaId, name: 'Ada', followed: false });
    await call('PUT', `/follows/${adaId}`, bob);
    expect(await owner()).toEqual({ id: adaId, name: 'Ada', followed: true });
    // Own calendars are never followed.
    expect((await call('GET', '/calendars', bob)).body[0]?.owner).toEqual({ id: bobId, name: 'Bob', followed: false });
  });

  test('deleting either account removes the follow', async () => {
    const d = await signUp('dan-follows@example.com', 'Dan');
    const e = await signUp('eve-follows@example.com', 'Eve');
    await call('PUT', `/person-grants/${d.id}`, ada, { level: 'freebusy' });
    await call('PUT', `/person-grants/${bobId}`, e.cookie, { level: 'freebusy' });
    await call('PUT', `/follows/${adaId}`, d.cookie);
    await call('PUT', `/follows/${e.id}`, bob);
    expect(await t.db.$count(schema.follows)).toBe(2);
    await t.db.delete(schema.users).where(eq(schema.users.id, d.id));
    await t.db.delete(schema.users).where(eq(schema.users.id, e.id));
    expect(await t.db.$count(schema.follows)).toBe(0);
  });

  test('needs a session', async () => {
    expect((await call('GET', '/follows', '')).status).toBe(401);
    expect((await call('GET', '/followers', '')).status).toBe(401);
  });
});
