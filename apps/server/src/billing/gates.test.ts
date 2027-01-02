// Every gate, with billing on: a free account is refused with the feature's name, and the same
// account gets through once it has a plan. CalDAV app passwords stay free.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PlanLimitError } from '@homa/core';
import { repo, schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createKey } from '@/api-keys/api-keys-service';
import { createBookingType, updateBookingType } from '@/booking/booking-types-service';
import { publicType } from '@/booking/bookings-service';
import { BookingTypeInput } from '@/booking/schemas';
import { deleteEvent } from '@/calendar/events-service';
import { loadConfig } from '@/config';
import { listConnections, syncNow } from '@/connections/connections-service';
import { createApp } from '@/http';
import { confirmPlan, previewPlan } from '@/plan/plan-service';
import { createPoll, suggest, updatePoll } from '@/polls/polls-service';
import { PollInput, SuggestInput } from '@/polls/schemas';
import { notifySettingsFrom } from '@/reminders';
import { deliveriesFor } from '@/reminders/channels';
import { createRoutine, listRoutines, replaceRuns, updateRoutine } from '@/routines/routines-service';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { setBilling } from './gate';

const ORIGIN = 'http://localhost:3000';
type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('plan gates', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof testAuth>;
  let n = 0;

  const req = async (method: string, path: string, headers: Record<string, string>, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = res.headers.get('content-type')?.includes('json');
    return { status: res.status, headers: res.headers, body: (json && text ? JSON.parse(text) : {}) as Json };
  };

  /** A new free account with its default calendar. */
  const account = async () => {
    const email = `gate-${++n}@example.com`;
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name: 'x' }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const calendars = await req('GET', '/api/calendars', { cookie });
    const [user] = await t.db.select().from(schema.users).where(eq(schema.users.email, email));
    const id = user?.id ?? '';
    await t.db.update(schema.users).set({ homeTz: 'Europe/London' }).where(eq(schema.users.id, id));
    return { id, cookie, calendarId: String((calendars.body as unknown as Json[])[0]?.id) };
  };
  const pay = (userId: string) =>
    repo.upsertSubscription(t.db, {
      userId,
      source: 'grant',
      externalId: userId,
      tier: 'pro',
      status: 'active',
      occurredAt: new Date(),
    });
  /** The plan lapses. */
  const lapse = (userId: string) => repo.endSubscription(t.db, 'grant', userId, new Date(Date.now() + 1000));
  /** The feature a call was refused for, or null when the plan let it through. */
  const refused = (run: () => Promise<unknown>) =>
    run().then(
      () => null,
      (err) => {
        if (err instanceof PlanLimitError) return err.feature;
        throw err;
      },
    );
  /** Refused while free, allowed with a plan. */
  const gated = async (userId: string, feature: string, run: () => Promise<unknown>) => {
    expect(await refused(run)).toBe(feature as never);
    await pay(userId);
    expect(await refused(run)).toBeNull();
  };

  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  const poll = (over: Json = {}) =>
    PollInput.parse({
      title: 'Dinner',
      durationMinutes: 60,
      tz: 'Europe/London',
      slots: [`${day(5)}T18:00:00Z`],
      people: [{ email: 'guest@example.com', name: 'Guest' }],
      ...over,
    });
  let slug = 0;
  const booking = (calendarId: string, over: Json = {}) =>
    BookingTypeInput.parse({
      title: 'Call',
      slug: `call-${++slug}`,
      durationMinutes: 30,
      calendarId,
      tz: 'Europe/London',
      ...over,
    });
  const routine = (userId: string, calendarId: string) =>
    createRoutine(t.db, userId, { title: 'Gym', durationMinutes: 60, perWeek: 1, calendarId });
  const connect = (userId: string, provider: 'caldav' | 'ics') =>
    repo.insertConnection(t.db, {
      id: crypto.randomUUID(),
      ownerUserId: userId,
      provider,
      credentials: 'x',
      label: 'x',
    });
  const caldav = { serverUrl: 'http://127.0.0.1:9', username: 'a', password: 'b' };

  test('after a downgrade, the newest account stops syncing and takes no writes', async () => {
    const me = await account();
    await pay(me.id);
    const rows = [];
    // One at a time: created_at decides which ones the plan keeps.
    for (let i = 0; i < 3; i++) rows.push(await connect(me.id, 'caldav'));
    const third = rows[2]?.id ?? '';
    const calendar = await repo.insertCalendar(t.db, me.id, {
      name: 'Work',
      color: '#000000',
      connectionId: third,
      readOnly: false,
    });
    const event = {
      calendarId: calendar.id,
      summary: 'x',
      start: `${day(3)}T10:00:00Z`,
      end: `${day(3)}T11:00:00Z`,
      allDay: false,
      tz: 'Europe/London',
    };
    const add = (calendarId: string) => req('POST', '/api/events', { cookie: me.cookie }, { ...event, calendarId });
    const native = await add(me.calendarId);
    expect(native.status).toBe(201);
    expect((await add(calendar.id)).status).toBe(201);

    const due = async () =>
      (await repo.listDueConnections(t.db, new Date(Date.now() + 60_000), 1000, 2)).map((c) => c.id);
    // Made while paid, cleaned up after.
    const task = await add(calendar.id);
    await lapse(me.id);
    const drop = () => deleteEvent(t.db, me.id, String(task.body.id), 'all', undefined, true);
    expect(await refused(() => deleteEvent(t.db, me.id, String(task.body.id))).catch((e) => e.name)).toBe(
      'ReadOnlyError',
    );
    await drop();
    expect(await due()).toContain(rows[0]?.id as string);
    expect(await due()).not.toContain(third);
    expect((await listConnections(t.db, me.id)).map((c) => c.paused)).toEqual([false, false, true]);
    expect(await refused(() => syncNow(t.db, { key: Buffer.alloc(32, 1) } as never, me.id, third))).toBe('connections');
    expect((await add(calendar.id)).status).toBe(403);
    const moved = await req(
      'PATCH',
      `/api/events/${native.body.id}`,
      { cookie: me.cookie },
      { calendarId: calendar.id },
    );
    expect(moved.status).toBe(403);
    expect(await refused(() => routine(me.id, calendar.id)).catch((e) => e.name)).toBe('ReadOnlyError');
    const chore = await req(
      'POST',
      '/api/tasks',
      { cookie: me.cookie },
      { title: 'Chore', estimateMinutes: 30, tz: 'Europe/London' },
    );
    const slot = new Date(Date.now() + 2 * 86_400_000);
    const plan = () =>
      confirmPlan(t.db, me.id, {
        calendarId: calendar.id,
        blocks: [{ taskId: String(chore.body.id), start: slot, end: new Date(slot.getTime() + 1_800_000) }],
        idempotencyKey: crypto.randomUUID(),
      });
    expect(await refused(plan).catch((e) => e.name)).toBe('ReadOnlyError');

    await pay(me.id);
    await repo.upsertSubscription(t.db, {
      userId: me.id,
      source: 'grant',
      externalId: me.id,
      tier: 'pro',
      status: 'active',
      occurredAt: new Date(Date.now() + 5000),
    });
    expect(await due()).toContain(third);
    expect((await add(calendar.id)).status).toBe(201);
  });

  test('after a downgrade, the newest routine places nothing and the newest booking page is gone', async () => {
    const me = await account();
    await pay(me.id);
    await createBookingType(t.db, me.id, booking(me.calendarId));
    const second = await createBookingType(t.db, me.id, booking(me.calendarId));
    const routines = [];
    for (let i = 0; i < 4; i++) routines.push(await routine(me.id, me.calendarId));
    const last = routines[3]?.id ?? '';
    // A routine within the limit, but writing into an account that gets paused.
    const accounts = [];
    for (let i = 0; i < 3; i++) accounts.push(await connect(me.id, 'caldav'));
    const calendar = await repo.insertCalendar(t.db, me.id, {
      name: 'Work',
      connectionId: accounts[2]?.id ?? '',
      readOnly: false,
    });
    const first = routines[0]?.id ?? '';
    await updateRoutine(t.db, me.id, first, { calendarId: calendar.id });
    await repo.setUsernameIfUnset(t.db, me.id, `gate${n}`);
    const username = (await repo.findUsername(t.db, me.id)) ?? '';
    expect((await publicType(t.db, username, second.slug)).type.id).toBe(second.id);

    await lapse(me.id);
    expect((await listRoutines(t.db, me.id)).map((r) => r.overLimit)).toEqual([false, false, false, true]);
    expect((await replaceRuns(t.db, me.id, last)).nextRun).toBeNull();
    // Its old sessions are tidied away and none are placed.
    expect((await replaceRuns(t.db, me.id, first)).nextRun).toBeNull();
    await expect(publicType(t.db, username, second.slug)).rejects.toThrow();
    const types = await req('GET', '/api/booking-types', { cookie: me.cookie });
    expect((types.body as unknown as Json[]).map((b) => b.overLimit)).toEqual([false, true]);
  });

  test('after a downgrade, only email channels are delivered', async () => {
    const me = await account();
    await pay(me.id);
    const add = (body: Json) => req('POST', '/api/notification-channels', { cookie: me.cookie }, body);
    await repo.insertChannel(t.db, { ownerUserId: me.id, kind: 'email', name: 'e' });
    await add({ kind: 'webhook', name: 'h', url: 'https://example.com/hook' });
    const note = { id: crypto.randomUUID(), ownerUserId: me.id, eventId: null, taskId: null, pollId: null };
    const count = async () => (await deliveriesFor(t.db, [note])).length;
    expect(await count()).toBe(2);
    await lapse(me.id);
    expect(await count()).toBe(1);
  });

  beforeAll(async () => {
    t = await freshDb();
    auth = testAuth(t.db);
    app = createApp({
      db: t.db,
      auth,
      secret: 'x'.repeat(32),
      notify: notifySettingsFrom(
        loadConfig({
          DATABASE_URL: t.url,
          BETTER_AUTH_SECRET: 'x'.repeat(32),
          HOMA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
        }),
      ),
      sync: { key: Buffer.alloc(32, 1), policy: { allowPrivate: true }, intervalMinutes: 30 } as never,
    });
    setBilling(true);
  });
  afterAll(async () => {
    setBilling(false);
    await t?.drop();
  });

  test('a third connected account (subscriptions don’t count), answered as 402', async () => {
    const me = await account();
    await connect(me.id, 'ics');
    await connect(me.id, 'caldav');
    await connect(me.id, 'caldav');
    const res = await req('POST', '/api/connections/caldav', { cookie: me.cookie }, caldav);
    expect(res.status).toBe(402);
    expect(res.body).toMatchObject({ code: 'plan_required', feature: 'connections' });
    await pay(me.id);
    expect((await req('POST', '/api/connections/caldav', { cookie: me.cookie }, caldav)).status).not.toBe(402);
  });

  test('a fourth open poll', async () => {
    const me = await account();
    for (let i = 0; i < 3; i++) await createPoll(t.db, me.id, poll());
    await gated(me.id, 'openPolls', () => createPoll(t.db, me.id, poll()));
  });

  test('a painted poll, holds and suggested times', async () => {
    const modes = await account();
    const window = { from: day(2), to: day(9) };
    const painted = poll({ mode: 'window', window, day: { from: 540, to: 1020 }, slots: [] });
    await gated(modes.id, 'pollModes', () => createPoll(t.db, modes.id, painted));

    const holds = await account();
    await gated(holds.id, 'pollAssist', () => createPoll(t.db, holds.id, poll({ holds: true })));

    const edit = await account();
    const made = await createPoll(t.db, edit.id, poll());
    await gated(edit.id, 'pollAssist', () => updatePoll(t.db, edit.id, made.poll.id, { holds: true }));

    const find = await account();
    const query = SuggestInput.parse({
      from: `${day(2)}T00:00:00Z`,
      to: `${day(5)}T00:00:00Z`,
      durationMinutes: 60,
      tz: 'Europe/London',
      people: [],
    });
    await gated(find.id, 'pollAssist', () => suggest(t.db, find.id, query));
  });

  test('a second booking page, and approval', async () => {
    const me = await account();
    await createBookingType(t.db, me.id, booking(me.calendarId));
    await gated(me.id, 'bookingTypes', () => createBookingType(t.db, me.id, booking(me.calendarId)));

    const other = await account();
    const asks = booking(other.calendarId, { requiresApproval: true });
    expect(await refused(() => createBookingType(t.db, other.id, asks))).toBe('bookingApproval');
    const plain = await createBookingType(t.db, other.id, booking(other.calendarId));
    await gated(other.id, 'bookingApproval', () =>
      updateBookingType(t.db, other.id, plain.id, { requiresApproval: true }),
    );
  });

  test('a fourth routine, and resuming one when full', async () => {
    const me = await account();
    const first = await routine(me.id, me.calendarId);
    await updateRoutine(t.db, me.id, first.id, { paused: true });
    for (let i = 0; i < 3; i++) await routine(me.id, me.calendarId);
    expect(await refused(() => updateRoutine(t.db, me.id, first.id, { paused: false }))).toBe('routines');
    await gated(me.id, 'routines', () => routine(me.id, me.calendarId));
  });

  test('planning past seven days', async () => {
    const me = await account();
    const preview = (to: number) =>
      previewPlan(t.db, me.id, { tz: 'Europe/London', range: { from: day(1), to: day(to) }, replanBlocked: false });
    expect(await refused(() => preview(6))).toBeNull();
    const confirm = (ahead: number) =>
      confirmPlan(t.db, me.id, {
        calendarId: me.calendarId,
        blocks: [
          {
            taskId: crypto.randomUUID(),
            start: new Date(Date.now() + ahead * 86_400_000),
            end: new Date(Date.now() + ahead * 86_400_000 + 3_600_000),
          },
        ],
        idempotencyKey: crypto.randomUUID(),
      });
    // A block on the last day preview accepts gets past the gate (to "no such task").
    expect(
      await refused(() => confirm(6.9).catch((e) => (e instanceof PlanLimitError ? Promise.reject(e) : null))),
    ).toBeNull();
    expect(await refused(() => confirm(8))).toBe('planDays');
    await gated(me.id, 'planDays', () => preview(10));
  });

  test('ntfy, Gotify and webhook channels; email stays free', async () => {
    const me = await account();
    const add = (body: Json) => req('POST', '/api/notification-channels', { cookie: me.cookie }, body);
    const hook = { kind: 'webhook', name: 'h', url: 'https://example.com/hook' };
    const res = await add(hook);
    expect(res.status).toBe(402);
    expect(res.body.feature).toBe('channels');
    expect((await add({ kind: 'email', name: 'e' })).status).not.toBe(402);
    await pay(me.id);
    expect((await add(hook)).status).not.toBe(402);
  });

  test('API keys: making and using them is paid, CalDAV app passwords are free', async () => {
    const me = await account();
    const make = (scopes: string[]) =>
      req('POST', '/api/api-keys', { cookie: me.cookie }, { name: 'k', scopes, expiresInDays: null });
    const refusedKey = await make(['read']);
    expect(refusedKey.status).toBe(402);
    expect(refusedKey.body.feature).toBe('apiKeys');
    const dav = await make(['dav']);
    expect(dav.status).toBe(201);
    const basic = Buffer.from(`gate-${n}@example.com:${dav.body.key}`).toString('base64');
    const propfind = await app.request('/dav/', {
      method: 'PROPFIND',
      headers: { authorization: `Basic ${basic}`, depth: '0' },
    });
    expect(propfind.status).toBe(207);

    // A key made while paid stops working on /api and MCP once the plan ends.
    const old = await createKey(auth, me.id, { name: 'old', scopes: ['read'], expiresInDays: null });
    const bearer = { authorization: `Bearer ${old.key}` };
    const api = await req('GET', '/api/calendars', bearer);
    expect(api.status).toBe(402);
    expect((await req('POST', '/mcp', bearer, {})).status).toBe(402);
    await pay(me.id);
    expect((await req('GET', '/api/calendars', bearer)).status).toBe(200);
  });
});
