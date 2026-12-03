// The planning wizard's API (8b) on a throwaway database: candidates, busy time, the proposal,
// suggestions, and an all-or-nothing, idempotent confirm.
import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createEvent } from '@/calendar/events-service';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { previewPlan, purgePlanConfirmations } from './plan-service';

type Json = Record<string, unknown>;

// A Monday morning in London; planning hours default to 09:00–18:00, Monday to Friday.
const NOW = new Date('2030-01-07T08:00:00Z');
const TZ = 'Europe/London';
const WEEK = { from: '2030-01-07', to: '2030-01-11' };

describe.skipIf(!testDatabaseUrl)('plan (8b)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bob = '';
  let adaId = '';
  let adaCalendar = '';
  let bobCalendar = '';

  const call = async (method: string, path: string, body?: unknown, as = ada) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json & Json[] };
  };
  const signUp = async (email: string) => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ email, password: 'correct horse battery', name: 'x' }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = await app.request('/api/auth/get-session', {
      headers: { origin: 'http://localhost:3000', cookie },
    });
    return { cookie, id: ((await session.json()) as { user: { id: string } }).user.id };
  };
  const task = async (body: Json, as = ada): Promise<string> => {
    const res = await call('POST', '/tasks', { tz: TZ, ...body }, as);
    expect(res.status).toBe(201);
    return String(res.body.id);
  };
  const busy = (start: string, end: string) =>
    createEvent(t.db, adaId, {
      calendarId: adaCalendar,
      summary: 'Busy',
      description: null,
      location: null,
      start: new Date(start),
      end: new Date(end),
      allDay: false,
      tz: TZ,
      rrule: null,
    });
  const preview = (over: Partial<Parameters<typeof previewPlan>[2]> = {}) =>
    previewPlan(t.db, adaId, { range: WEEK, tz: TZ, replanBlocked: false, ...over }, NOW);
  const confirm = (body: Json, as = ada) =>
    call('POST', '/plan/confirm', { calendarId: adaCalendar, idempotencyKey: crypto.randomUUID(), ...body }, as);
  const taskRow = async (id: string) => (await t.db.select().from(schema.tasks).where(eq(schema.tasks.id, id)))[0];
  const eventCount = () => t.db.$count(schema.events, eq(schema.events.ownerUserId, adaId));

  beforeAll(async () => {
    // Confirm only takes blocks from now to 32 days ahead, and the HTTP route uses the clock.
    setSystemTime(NOW);
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db) });
    const a = await signUp('ada-plan@example.com');
    const b = await signUp('bob-plan@example.com');
    [ada, bob, adaId] = [a.cookie, b.cookie, a.id];
    adaCalendar = String((await call('GET', '/calendars')).body[0]?.id);
    bobCalendar = String((await call('GET', '/calendars', undefined, bob)).body[0]?.id);
  });
  beforeEach(async () => {
    await t.db.delete(schema.tasks);
    await t.db.delete(schema.projects);
    await t.db.delete(schema.events);
    await t.db.delete(schema.planConfirmations);
    await t.db
      .update(schema.users)
      .set({ planningHours: null, planSuggestUndated: true })
      .where(eq(schema.users.id, adaId));
  });
  afterAll(async () => {
    setSystemTime();
    await t.drop();
  });

  test('preview ticks tasks due in the range, plans around busy time and suggests undated ones', async () => {
    const due = await task({ title: 'Report', dueDate: '2030-01-08', estimateMinutes: 60, priority: 2 });
    const later = await task({ title: 'Later', dueDate: '2030-02-01' });
    const undated = await task({ title: 'Someday', priority: 3 });
    await busy('2030-01-07T09:00:00Z', '2030-01-07T12:00:00Z');

    const p = await preview();
    expect(p.tasks.map((x) => [x.id, x.ticked])).toEqual(
      expect.arrayContaining([
        [due, true],
        [later, false],
        [undated, false],
      ]),
    );
    // A date-only due is the end of that day in the task's zone.
    expect(p.tasks.find((x) => x.id === due)).toMatchObject({ due: '2030-01-09T00:00:00.000Z', overdue: false });
    expect(p.busy).toEqual([{ start: '2030-01-07T09:00:00.000Z', end: '2030-01-07T12:00:00.000Z' }]);
    expect(p.proposal).toEqual([
      { taskId: due, start: '2030-01-07T12:00:00.000Z', end: '2030-01-07T13:00:00.000Z', late: false },
    ]);
    expect(p.unplaced).toEqual([]);
    expect(p.freeMinutes).toBe(5 * 9 * 60 - 180);
    expect(p.suggestions[0]).toMatchObject({ day: '2030-01-07', taskIds: [undated] });

    await t.db.update(schema.users).set({ planSuggestUndated: false }).where(eq(schema.users.id, adaId));
    expect((await preview()).suggestions).toEqual([]);
  });

  test('preview plans the tasks asked for, overdue first, with the hours given', async () => {
    const overdue = await task({ title: 'Old', dueDate: '2030-01-01', dueTime: '10:00' });
    const undated = await task({ title: 'Someday' });
    const p = await preview({ taskIds: [undated, overdue], hours: { from: 14 * 60, to: 15 * 60, days: 0b10 } });
    expect(p.tasks.find((x) => x.id === overdue)).toMatchObject({ overdue: true, ticked: true });
    expect(p.proposal.map((b) => [b.taskId, b.start, b.late])).toEqual([
      [overdue, '2030-01-07T14:00:00.000Z', true],
      // No room for the 10-minute gap before 15:00, so it goes without one.
      [undated, '2030-01-07T14:30:00.000Z', false],
    ]);
  });

  test('blocked tasks are left out unless re-planned, and then their own block is not busy', async () => {
    const id = await task({ title: 'Blocked', dueDate: '2030-01-07' });
    await call('PUT', `/tasks/${id}/block`, {
      calendarId: adaCalendar,
      start: '2030-01-07T09:00:00Z',
      end: '2030-01-07T09:30:00Z',
    });
    expect((await preview()).tasks).toEqual([]);
    expect((await preview({ taskIds: [id] }).catch((e: Error) => e.message)) as string).toBe(
      'That task already has a block',
    );

    const p = await preview({ replanBlocked: true });
    expect(p.tasks[0]).toMatchObject({
      id,
      ticked: true,
      blocked: { start: '2030-01-07T09:00:00.000Z', end: '2030-01-07T09:30:00.000Z' },
    });
    expect(p.busy).toEqual([]);
    expect(p.proposal[0]).toMatchObject({ taskId: id, start: '2030-01-07T09:00:00.000Z' });
  });

  test('preview checks the range and task ownership', async () => {
    const theirs = await task({ title: 'Theirs' }, bob);
    const body = { range: WEEK, tz: TZ, replanBlocked: false };
    expect((await call('POST', '/plan/preview', { ...body, taskIds: [theirs] })).status).toBe(404);
    expect(
      (await call('POST', '/plan/preview', { ...body, range: { from: '2030-01-01', to: '2030-02-01' } })).status,
    ).toBe(400);
    expect(
      (await call('POST', '/plan/preview', { ...body, range: { from: '2020-01-01', to: '2020-01-02' } })).status,
    ).toBe(400);
    expect((await call('POST', '/plan/preview', { ...body, tz: 'Mars/Base' })).status).toBe(400);
    expect((await call('POST', '/plan/preview', body)).status).toBe(200);
  });

  test('confirm makes the blocks, saves estimates and hours, and replays a retry', async () => {
    const a = await task({ title: 'A' });
    const b = await task({ title: 'B' });
    const hours = { from: 480, to: 1020, days: 0b0111110 };
    const body = {
      idempotencyKey: crypto.randomUUID(),
      blocks: [
        { taskId: a, start: '2030-01-07T09:00:00Z', end: '2030-01-07T10:00:00Z' },
        { taskId: b, start: '2030-01-07T10:00:00Z', end: '2030-01-07T10:30:00Z' },
      ],
      estimates: { [a]: 60, [b]: null },
      hours,
    };
    const first = await confirm(body);
    expect(first.status).toBe(200);
    const blocks = first.body.blocks as Json[];
    expect(blocks.map((x) => [x.taskId, x.start])).toEqual([
      [a, '2030-01-07T09:00:00.000Z'],
      [b, '2030-01-07T10:00:00.000Z'],
    ]);
    expect((await taskRow(a))?.scheduledEventId).toBe(String(blocks[0]?.eventId));
    expect((await taskRow(a))?.estimateMinutes).toBe(60);
    expect((await call('GET', '/settings')).body.planningHours).toEqual(hours);

    const again = await confirm(body);
    expect(again).toEqual(first);
    expect(await eventCount()).toBe(2);

    await purgePlanConfirmations(t.db, new Date(Date.now() + 2 * 24 * 3_600_000));
    expect(await t.db.$count(schema.planConfirmations, eq(schema.planConfirmations.userId, adaId))).toBe(0);
  });

  test('confirm answers 409 with the clashing tasks and writes nothing', async () => {
    const a = await task({ title: 'A' });
    const b = await task({ title: 'B' });
    const c = await task({ title: 'C' });
    await busy('2030-01-07T09:00:00Z', '2030-01-07T10:00:00Z');
    const res = await confirm({
      blocks: [
        { taskId: a, start: '2030-01-07T09:30:00Z', end: '2030-01-07T10:30:00Z' },
        { taskId: b, start: '2030-01-07T11:00:00Z', end: '2030-01-07T12:00:00Z' },
        { taskId: c, start: '2030-01-07T11:30:00Z', end: '2030-01-07T12:30:00Z' },
      ],
      estimates: { [a]: 90 },
    });
    expect(res.status).toBe(409);
    expect(res.body.clashes).toEqual([a, b, c]);
    expect(await eventCount()).toBe(1);
    expect((await taskRow(a))?.estimateMinutes).toBeNull();
    expect(await t.db.$count(schema.planConfirmations, eq(schema.planConfirmations.userId, adaId))).toBe(0);
  });

  test("re-planning moves a task's block, which may overlap its old one", async () => {
    const id = await task({ title: 'Blocked' });
    const old = await call('PUT', `/tasks/${id}/block`, {
      calendarId: adaCalendar,
      start: '2030-01-07T09:00:00Z',
      end: '2030-01-07T10:00:00Z',
    });
    const res = await confirm({ blocks: [{ taskId: id, start: '2030-01-07T09:30:00Z', end: '2030-01-07T10:30:00Z' }] });
    expect(res.status).toBe(200);
    expect((res.body.blocks as Json[])[0]?.eventId).toBe((old.body.block as Json).eventId);
    expect(await eventCount()).toBe(1);
  });

  test("confirm: another user's task is 404, another user's calendar is a 400, nothing written", async () => {
    const mine = await task({ title: 'Mine' });
    const theirs = await task({ title: 'Theirs' }, bob);
    const block = (taskId: string) => ({ taskId, start: '2030-01-07T09:00:00Z', end: '2030-01-07T10:00:00Z' });
    expect((await confirm({ blocks: [block(theirs)] })).status).toBe(404);
    expect((await confirm({ blocks: [block(mine)], estimates: { [theirs]: 30 } })).status).toBe(404);
    const foreign = await confirm({ blocks: [block(mine)], calendarId: bobCalendar });
    expect(foreign).toMatchObject({ status: 400, body: { error: 'Pick one of your own calendars' } });
    expect((await taskRow(mine))?.scheduledEventId).toBeNull();
    expect(
      (
        await confirm({
          blocks: [block(mine), { ...block(mine), start: '2030-01-07T11:00:00Z', end: '2030-01-07T12:00:00Z' }],
        })
      ).status,
    ).toBe(400);
  });

  test('blocks go only in your own calendars; a block on a shared calendar is not re-planned', async () => {
    await call(
      'PUT',
      `/calendars/${bobCalendar}/grants`,
      { defaultAccess: null, grants: [{ userId: adaId, level: 'edit' }] },
      bob,
    );
    try {
      const block = { start: '2030-01-07T09:00:00Z', end: '2030-01-07T10:00:00Z' };
      const free = await task({ title: 'Free' });
      const shared = await confirm({ calendarId: bobCalendar, blocks: [{ taskId: free, ...block }] });
      expect(shared).toMatchObject({ status: 400, body: { error: 'Pick one of your own calendars' } });

      const theirs = await task({ title: 'On Bob', dueDate: '2030-01-08' });
      expect((await call('PUT', `/tasks/${theirs}/block`, { calendarId: bobCalendar, ...block })).status).toBe(200);
      expect((await preview({ replanBlocked: true })).tasks.map((x) => x.id)).toEqual([free]);
      const moved = await confirm({ blocks: [{ taskId: theirs, ...block }] });
      expect(moved).toMatchObject({ status: 400, body: { error: "A task's block is in someone else's calendar" } });
    } finally {
      await call('PUT', `/calendars/${bobCalendar}/grants`, { defaultAccess: null, grants: [] }, bob);
    }
  });

  test('the same key with another plan is a 422 and writes nothing', async () => {
    const a = await task({ title: 'A' });
    const key = crypto.randomUUID();
    const block = { taskId: a, start: '2030-01-07T09:00:00Z', end: '2030-01-07T10:00:00Z' };
    expect((await confirm({ idempotencyKey: key, blocks: [block] })).status).toBe(200);
    const changed = await confirm({ idempotencyKey: key, blocks: [{ ...block, end: '2030-01-07T09:30:00Z' }] });
    expect(changed).toMatchObject({ status: 422, body: { error: 'This plan changed; try again' } });
    // The same plan, its times written another way, still replays.
    const same = await confirm({ idempotencyKey: key, blocks: [{ ...block, start: '2030-01-07T10:00:00+01:00' }] });
    expect(same.status).toBe(200);
    expect(await eventCount()).toBe(1);
  });

  test('confirm takes blocks from just before now to 32 days ahead', async () => {
    const a = await task({ title: 'A' });
    const at = (start: string, end: string) => confirm({ blocks: [{ taskId: a, start, end }] });
    expect((await at('2030-01-07T07:50:00Z', '2030-01-07T08:30:00Z')).status).toBe(400);
    expect((await at('2030-02-08T09:00:00Z', '2030-02-08T10:00:00Z')).status).toBe(400);
    expect((await at('2030-01-07T07:56:00Z', '2030-01-07T08:30:00Z')).status).toBe(200);
  });

  test('by default the 50 most urgent are ticked, wherever they are in the list', async () => {
    const project = String((await call('POST', '/projects', { name: 'Zed' })).body.id);
    for (let i = 0; i < 50; i++) await task({ title: `Due ${i}`, dueDate: '2030-01-10' });
    const overdue = await task({ title: 'Old', dueDate: '2030-01-01', projectId: project });
    const p = await preview();
    expect(p.tasks.filter((x) => x.ticked)).toHaveLength(50);
    expect(p.tasks.find((x) => x.id === overdue)?.ticked).toBe(true);
  });

  test('suggestions leave out tasks that already have a block', async () => {
    const blocked = await task({ title: 'Blocked' });
    const loose = await task({ title: 'Loose' });
    await call('PUT', `/tasks/${blocked}/block`, {
      calendarId: adaCalendar,
      start: '2030-01-07T09:00:00Z',
      end: '2030-01-07T09:30:00Z',
    });
    const p = await preview({ replanBlocked: true, taskIds: [] });
    expect(p.suggestions.flatMap((x) => x.taskIds)).not.toContain(blocked);
    expect(p.suggestions[0]?.taskIds).toEqual([loose]);
  });

  test('free minutes are whole when busy time ends mid-minute', async () => {
    await busy('2030-01-07T09:00:00Z', '2030-01-07T12:00:30Z');
    expect((await preview()).freeMinutes).toBe(5 * 9 * 60 - 181);
  });
});
