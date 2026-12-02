import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('trip and window polls', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bobId = '';

  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie: ada },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Json };
  };
  const signUp = async (email: string): Promise<{ cookie: string; id: string }> => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ email, password: 'correct horse battery', name: email.split('@')[0] }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const me = await app.request('/api/auth/get-session', { headers: { cookie } });
    return { cookie, id: ((await me.json()) as { user: { id: string } }).user.id };
  };

  const tripRules = { minNights: 2, maxNights: 3, startDays: null, weekend: false };
  const trip = (extra: Json = {}): Json => ({
    title: 'Summer trip',
    durationMinutes: 60,
    tz: 'Europe/London',
    mode: 'trip',
    window: { from: '2031-08-01', to: '2031-08-10' },
    trip: tripRules,
    slots: [],
    people: [{ userId: bobId, required: false }],
    ...extra,
  });
  const win = (extra: Json = {}): Json =>
    trip({ mode: 'window', trip: null, day: { from: 420, to: 1380 }, durationMinutes: 90, ...extra });
  const invalid = async (body: Json, message?: string) => {
    const res = await call('POST', '/polls', body);
    expect(res.status).toBe(400);
    if (message) expect(JSON.stringify(res.body)).toContain(message);
  };

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db) });
    ada = (await signUp('ada@example.com')).cookie;
    bobId = (await signUp('bob@example.com')).id;
  });
  afterEach(async () => {
    await t.db.delete(schema.polls);
  });
  afterAll(() => t.drop());

  test('a trip poll is stored with its window and rules', async () => {
    const res = await call('POST', '/polls', trip());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      mode: 'trip',
      window: { from: '2031-08-01', to: '2031-08-10' },
      trip: tripRules,
      day: null,
      slots: [],
      durationMinutes: 1440,
    });
    const back = await call('GET', `/polls/${res.body.id}`);
    expect(back.body).toMatchObject({ mode: 'trip', trip: tripRules });
  });

  test('a trip or window poll has no times', async () => {
    await invalid(trip({ slots: ['2031-08-02T10:00:00Z'] }), 'A trip or window poll has no times');
  });

  test('the window is limited: 92 days for a trip, 31 for a window poll', async () => {
    await invalid(trip({ window: { from: '2031-08-01', to: '2031-11-10' } }));
    await invalid(win({ window: { from: '2031-08-01', to: '2031-09-05' } }));
  });

  test('a trip needs its rules and a window poll its daily hours', async () => {
    await invalid(trip({ trip: null }));
    await invalid(win({ day: null }));
  });

  test('a window poll’s daily hours must fit its length', async () => {
    await invalid(win({ day: { from: 600, to: 660 } }));
  });

  test('holds are for polls with set times', async () => {
    await invalid(trip({ holds: true }), 'Holds are for polls with set times');
  });

  test('the kind of poll can change in a draft but not once sent', async () => {
    const p = await call('POST', '/polls', trip());
    const draft = await call('PATCH', `/polls/${p.body.id}`, {
      mode: 'window',
      trip: null,
      day: { from: 420, to: 1380 },
      durationMinutes: 90,
    });
    expect(draft.status).toBe(200);
    expect(draft.body).toMatchObject({ mode: 'window', trip: null, day: { from: 420, to: 1380 }, durationMinutes: 90 });
    const sent = await call('POST', `/polls/${p.body.id}/open`);
    expect(sent.status).toBe(200);
    const changed = await call('PATCH', `/polls/${p.body.id}`, { mode: 'trip', trip: tripRules, day: null });
    expect(changed.status).toBe(400);
    expect(JSON.stringify(changed.body)).toContain('The kind of poll can’t change once it’s sent');
    expect((await call('PATCH', `/polls/${p.body.id}`, { title: 'Renamed' })).status).toBe(200);
  });

  test('a trip poll can be sent without times', async () => {
    const p = await call('POST', '/polls', trip());
    const sent = await call('POST', `/polls/${p.body.id}/open`);
    expect(sent.status).toBe(200);
    expect(sent.body.status).toBe('open');
  });
});
