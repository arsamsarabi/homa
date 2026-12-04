// API keys (9b) on a throwaway database: made, listed and revoked with a session only; Bearer
// keys reach /api within their scopes, never the account, admin or key routes; revoked, expired,
// banned and dav-only keys are turned away; last used is recorded and the secret never listed.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { createKey } from './api-keys-service';

const ORIGIN = 'http://localhost:3000';
type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('API keys (9b)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof testAuth>;
  let ada = { cookie: '', id: '' };
  let bob = { cookie: '', id: '' };

  const req = async (method: string, path: string, headers: Record<string, string>, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = res.headers.get('content-type')?.includes('json');
    return { status: res.status, text, body: (json && text ? JSON.parse(text) : null) as Json };
  };
  const withKey = (key: string) => ({ authorization: `Bearer ${key}` });
  const signUp = async (email: string) => {
    const raw = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name: 'x' }),
    });
    const c = raw.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = await req('GET', '/api/auth/get-session', { cookie: c });
    return { cookie: c, id: String((session.body.user as Json).id) };
  };
  const makeKey = async (scopes: string[], cookie = ada.cookie, name = 'Script') => {
    const res = await req('POST', '/api/api-keys', { cookie }, { name, scopes, expiresInDays: null });
    expect(res.status).toBe(201);
    return res.body as { id: string; key: string };
  };

  beforeAll(async () => {
    t = await freshDb();
    auth = testAuth(t.db);
    app = createApp({ db: t.db, auth });
    ada = await signUp('ada-keys@example.com');
    bob = await signUp('bob-keys@example.com');
  });
  afterAll(async () => {
    await t?.drop();
  });

  test('a key is shown once on create; the list has no secret', async () => {
    const made = await req(
      'POST',
      '/api/api-keys',
      { cookie: ada.cookie },
      { name: 'Laptop', scopes: ['read'], expiresInDays: 30 },
    );
    expect(made.status).toBe(201);
    const key = String(made.body.key);
    expect(key.startsWith('homa_')).toBe(true);
    expect(made.body.scopes).toEqual(['read']);
    expect(made.body.expiresAt).toBeString();

    const list = await req('GET', '/api/api-keys', { cookie: ada.cookie });
    expect(list.status).toBe(200);
    expect(list.text).not.toContain(key);
    const row = (list.body.keys as Json[]).find((k) => k.id === made.body.id);
    expect(row).toMatchObject({ name: 'Laptop', scopes: ['read'], lastUsedAt: null });
    expect(String(row?.start)).toBe(key.slice(0, 10));
    expect(row && 'key' in row).toBe(false);
    // Only Ada's keys.
    const bobs = await req('GET', '/api/api-keys', { cookie: bob.cookie });
    expect(bobs.body.keys).toEqual([]);
  });

  test('creating needs a session, a name and at least one scope', async () => {
    expect((await req('POST', '/api/api-keys', {}, { name: 'x', scopes: ['read'], expiresInDays: null })).status).toBe(
      401,
    );
    expect(
      (await req('POST', '/api/api-keys', { cookie: ada.cookie }, { name: '', scopes: ['read'], expiresInDays: null }))
        .status,
    ).toBe(400);
    expect(
      (await req('POST', '/api/api-keys', { cookie: ada.cookie }, { name: 'x', scopes: [], expiresInDays: null }))
        .status,
    ).toBe(400);
  });

  test('the plugin’s own endpoints are switched off', async () => {
    const res = await req('POST', '/api/auth/api-key/create', { cookie: ada.cookie }, { name: 'sneaky' });
    expect(res.status).toBe(404);
  });

  test('a read key can GET but not write', async () => {
    const { key } = await makeKey(['read']);
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(200);
    expect((await req('HEAD', '/api/calendars', withKey(key))).status).toBe(200);
    const write = await req('POST', '/api/tasks', withKey(key), { title: 'From a script', tz: 'UTC' });
    expect(write.status).toBe(403);
    expect(write.body.error).toBeString();
  });

  test('a write key can write, as its own user', async () => {
    const { key } = await makeKey(['write']);
    const made = await req('POST', '/api/tasks', withKey(key), { title: 'From a script', tz: 'UTC' });
    expect(made.status).toBe(201);
    const tasks = await req('GET', '/api/tasks', { cookie: ada.cookie });
    expect(JSON.stringify(tasks.body)).toContain('From a script');
    const bobsTasks = await req('GET', '/api/tasks', { cookie: bob.cookie });
    expect(JSON.stringify(bobsTasks.body)).not.toContain('From a script');
  });

  test('no key reaches account, admin or key management routes', async () => {
    const { key } = await makeKey(['read', 'write']);
    for (const [method, path] of [
      ['GET', '/api/api-keys'],
      ['POST', '/api/api-keys'],
      ['DELETE', '/api/api-keys/x'],
      ['GET', '/api/auth/get-session'],
      ['GET', '/api/auth/list-sessions'],
      ['GET', '/api/auth/passkey/list-user-passkeys'],
      ['GET', '/api/admin/instance'],
      ['PATCH', '/api/admin/instance'],
    ] as const) {
      const res = await req(method, path, withKey(key), method === 'GET' ? undefined : {});
      expect({ path, method, status: res.status }).toEqual({ path, method, status: 403 });
    }
  });

  test('a dav-only key gets 403 on /api', async () => {
    const { key } = await createKey(auth, ada.id, { name: 'Phone', scopes: ['dav'], expiresInDays: null });
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(403);
  });

  test('unknown, revoked and expired keys get 401', async () => {
    expect((await req('GET', '/api/calendars', withKey('homa_nope'))).status).toBe(401);

    const revoked = await makeKey(['read']);
    expect((await req('DELETE', `/api/api-keys/${revoked.id}`, { cookie: ada.cookie })).status).toBe(204);
    expect((await req('GET', '/api/calendars', withKey(revoked.key))).status).toBe(401);
    // Someone else's key, or one already gone, is not found.
    const adas = await makeKey(['read']);
    expect((await req('DELETE', `/api/api-keys/${adas.id}`, { cookie: bob.cookie })).status).toBe(404);
    expect((await req('DELETE', `/api/api-keys/${revoked.id}`, { cookie: ada.cookie })).status).toBe(404);

    const expired = await makeKey(['read']);
    await t.db
      .update(schema.apikeys)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.apikeys.id, expired.id));
    expect((await req('GET', '/api/calendars', withKey(expired.key))).status).toBe(401);
  });

  test("a banned person's keys stop working", async () => {
    const carl = await signUp('carl-keys@example.com');
    const { key } = await makeKey(['read'], carl.cookie);
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(200);
    await t.db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, carl.id));
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(401);
  });

  test('last used is recorded', async () => {
    const { id, key } = await makeKey(['read']);
    await req('GET', '/api/calendars', withKey(key));
    const list = await req('GET', '/api/api-keys', { cookie: ada.cookie });
    const row = (list.body.keys as Json[]).find((k) => k.id === id);
    expect(row?.lastUsedAt).toBeString();
  });

  test('each key has its own rate limit', async () => {
    const { id, key } = await makeKey(['read']);
    await t.db.update(schema.apikeys).set({ rateLimitMax: 1 }).where(eq(schema.apikeys.id, id));
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(200);
    expect((await req('GET', '/api/calendars', withKey(key))).status).toBe(429);
    const other = await makeKey(['read']);
    expect((await req('GET', '/api/calendars', withKey(other.key))).status).toBe(200);
  });

  test('session cookies keep working', async () => {
    expect((await req('GET', '/api/calendars', { cookie: ada.cookie })).status).toBe(200);
    expect((await req('POST', '/api/tasks', { cookie: ada.cookie }, { title: 'By hand', tz: 'UTC' })).status).toBe(201);
  });
});
