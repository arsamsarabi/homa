import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq, inArray } from 'drizzle-orm';
import { deleteEvent, updateEvent } from '@/calendar/events-service';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { nudgeLinks } from './links';
import { nudgeEndedRuns } from './nudges';
import { placeDueRoutines, placeRoutine } from './placing';
import * as routines from './routines-service';

type Json = Record<string, unknown>;

// A Monday morning in London (week start Monday): the whole week is ahead.
const NOW = new Date('2030-01-07T08:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SECRET = 'routine-link-test-secret-0123456789abcdef';

describe.skipIf(!testDatabaseUrl)('routines (8a)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bob = '';
  let adaId = '';
  let bobId = '';
  let adaCalendar = '';
  let bobCalendar = '';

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
  const runsOf = (routineId: string) =>
    t.db.select().from(schema.routineRuns).where(eq(schema.routineRuns.routineId, routineId));
  const gym = (over: Partial<routines.RoutineInput> = {}) =>
    routines.createRoutine(
      t.db,
      adaId,
      { title: 'Gym', durationMinutes: 60, perWeek: 3, timeOfDay: 'morning', calendarId: adaCalendar, ...over },
      NOW,
    );

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db), secret: SECRET });
    const a = await signUp('ada-routines@example.com', 'Ada');
    const b = await signUp('bob-routines@example.com', 'Bob');
    [ada, bob, adaId, bobId] = [a.cookie, b.cookie, a.id, b.id];
    for (const id of [adaId, bobId])
      await t.db.update(schema.users).set({ homeTz: 'Europe/London', weekStart: 1 }).where(eq(schema.users.id, id));
    adaCalendar = String((await call('GET', '/calendars', ada)).body[0]?.id);
    bobCalendar = String((await call('GET', '/calendars', bob)).body[0]?.id);
  });
  beforeEach(async () => {
    await t.db.delete(schema.routines);
    await t.db.delete(schema.events);
    await t.db.delete(schema.calendarGrants);
  });
  afterAll(() => t.drop());

  test('create places this week and next as routine events with the reminder', async () => {
    const r = await gym({ reminderMinutes: 10 });
    const runs = await runsOf(r.id);
    expect(runs).toHaveLength(6);
    const events = await t.db.select().from(schema.events).where(eq(schema.events.routineId, r.id));
    expect(events).toHaveLength(6);
    for (const e of events) {
      expect(e).toMatchObject({ source: 'routine', summary: 'Gym', calendarId: adaCalendar, tz: 'Europe/London' });
      const run = runs.find((x) => x.eventId === e.id);
      expect(run?.startsAt).toEqual(e.startAt);
      expect(e.endAt.getTime() - e.startAt.getTime()).toBe(HOUR);
      // Morning in London (UTC in January).
      expect(e.startAt.getUTCHours()).toBeGreaterThanOrEqual(6);
      expect(e.endAt.getUTCHours()).toBeLessThanOrEqual(12);
    }
    const reminders = await t.db
      .select()
      .from(schema.reminders)
      .where(
        inArray(
          schema.reminders.eventId,
          events.map((e) => e.id),
        ),
      );
    expect(reminders.filter((x) => x.minutesBefore === 10)).toHaveLength(6);
    expect(r.unplacedThisWeek).toBe(0);
    expect(r.nextRun?.startsAt.getTime()).toBeGreaterThanOrEqual(NOW.getTime());
  });

  test('placing is idempotent and keeps clear of busy time and other routines', async () => {
    const r = await gym();
    expect(await placeRoutine(t.db, adaId, r.id, NOW)).toBe(0);
    expect(await runsOf(r.id)).toHaveLength(6);
    const other = await gym({ title: 'Read', perWeek: 7, durationMinutes: 300 });
    const mine = await runsOf(r.id);
    for (const x of await runsOf(other.id))
      for (const y of mine) expect(x.startsAt < y.endsAt && y.startsAt < x.endsAt).toBe(false);
  });

  test('pause places nothing; unpause and a higher target top up; nothing is deleted', async () => {
    const r = await gym({ perWeek: 2 });
    await routines.updateRoutine(t.db, adaId, r.id, { paused: true, perWeek: 4 }, NOW);
    expect(await runsOf(r.id)).toHaveLength(4);
    const back = await routines.updateRoutine(t.db, adaId, r.id, { paused: false }, NOW);
    expect(back.pausedAt).toBeNull();
    expect(await runsOf(r.id)).toHaveLength(8);
    await routines.updateRoutine(t.db, adaId, r.id, { perWeek: 1, durationMinutes: 30 }, NOW);
    expect(await runsOf(r.id)).toHaveLength(8);
  });

  test('re-place swaps open future runs and keeps done ones', async () => {
    const r = await gym();
    const [first] = (await runsOf(r.id)).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    if (!first) throw new Error('no run');
    await routines.setRunStatus(t.db, adaId, first.id, 'done', NOW);
    const before = new Set((await runsOf(r.id)).map((x) => x.id));
    await routines.updateRoutine(t.db, adaId, r.id, { timeOfDay: 'evening' }, NOW);
    expect((await runsOf(r.id)).every((x) => before.has(x.id))).toBe(true);
    const after = await routines.replaceRuns(t.db, adaId, r.id, NOW);
    const runs = await runsOf(r.id);
    expect(runs).toHaveLength(6);
    expect(runs.find((x) => x.id === first.id)?.status).toBe('done');
    const fresh = runs.filter((x) => !before.has(x.id));
    expect(fresh).toHaveLength(5);
    for (const x of fresh) expect(x.startsAt.getUTCHours()).toBeGreaterThanOrEqual(17);
    expect(after.stats.thisWeek).toEqual({ done: 1, target: 3 });
    // The old open runs' events are gone.
    expect(await t.db.select().from(schema.events).where(eq(schema.events.routineId, r.id))).toHaveLength(6);
  });

  test('moving a run event moves the run; deleting it skips the run and nothing refills it', async () => {
    const r = await gym();
    const [a, b] = await runsOf(r.id);
    if (!a?.eventId || !b?.eventId) throw new Error('no run');
    const start = new Date(a.startsAt.getTime() + HOUR);
    await updateEvent(t.db, adaId, a.eventId, { start, end: new Date(start.getTime() + HOUR) });
    const [moved] = await t.db.select().from(schema.routineRuns).where(eq(schema.routineRuns.id, a.id));
    expect(moved?.startsAt).toEqual(start);
    await deleteEvent(t.db, adaId, b.eventId);
    const [gone] = await t.db.select().from(schema.routineRuns).where(eq(schema.routineRuns.id, b.id));
    expect(gone).toMatchObject({ status: 'skipped', eventId: null });
    expect(await placeRoutine(t.db, adaId, r.id, NOW)).toBe(0);
    // A skipped run whose event is gone can't be opened again.
    expect(routines.setRunStatus(t.db, adaId, b.id, 'open', NOW)).rejects.toThrow();
  });

  test('deleting a run without refill skips it; with refill another goes in its week', async () => {
    const r = await gym();
    const sorted = (await runsOf(r.id)).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    const [first, second] = sorted;
    const nextWeek = sorted[4];
    if (!first?.eventId || !second || !nextWeek) throw new Error('no run');
    await routines.setRunStatus(t.db, adaId, first.id, 'done', NOW);
    expect(await routines.deleteRun(t.db, adaId, first.id, false, NOW)).toEqual({ placed: false });
    const [kept] = await t.db.select().from(schema.routineRuns).where(eq(schema.routineRuns.id, first.id));
    expect(kept).toMatchObject({ status: 'skipped', eventId: null });
    expect(await t.db.select().from(schema.events).where(eq(schema.events.id, first.eventId))).toHaveLength(0);

    const weekEnd = new Date('2030-01-14T00:00:00Z');
    expect(await routines.deleteRun(t.db, adaId, second.id, true, NOW)).toEqual({ placed: true });
    const runs = await runsOf(r.id);
    expect(runs).toHaveLength(6);
    expect(runs.some((x) => x.id === second.id)).toBe(false);
    expect(runs.filter((x) => x.startsAt < weekEnd)).toHaveLength(3);

    expect(await routines.deleteRun(t.db, adaId, nextWeek.id, true, NOW)).toEqual({ placed: true });
    expect((await runsOf(r.id)).filter((x) => x.startsAt >= weekEnd)).toHaveLength(3);
    expect(await t.db.select().from(schema.events).where(eq(schema.events.routineId, r.id))).toHaveLength(5);
  });

  test('a new calendar takes open future runs with it', async () => {
    const r = await gym();
    const other = (await call('POST', '/calendars', ada, { name: 'Health', color: '#336699' })).body;
    expect(other.id).toBeString();
    await routines.updateRoutine(t.db, adaId, r.id, { calendarId: String(other.id) }, NOW);
    const events = await t.db.select().from(schema.events).where(eq(schema.events.routineId, r.id));
    expect(events.every((e) => e.calendarId === other.id)).toBe(true);
  });

  test('delete removes open future run events; past ones stay as plain events', async () => {
    const r = await gym();
    const later = new Date(NOW.getTime() + 8 * 24 * HOUR);
    const past = (await runsOf(r.id)).filter((x) => x.startsAt < later);
    await routines.deleteRoutine(t.db, adaId, r.id, later);
    const events = await t.db.select().from(schema.events).where(eq(schema.events.ownerUserId, adaId));
    expect(events).toHaveLength(past.length);
    expect(events.every((e) => e.routineId === null)).toBe(true);
    expect(await runsOf(r.id)).toHaveLength(0);
  });

  test('validation: ranges, custom windows, calendar and participants', async () => {
    const base = { title: 'Gym', durationMinutes: 60, perWeek: 2, calendarId: adaCalendar };
    expect((await call('POST', '/routines', ada, { ...base, durationMinutes: 4 })).status).toBe(400);
    expect((await call('POST', '/routines', ada, { ...base, perWeek: 15 })).status).toBe(400);
    expect((await call('POST', '/routines', ada, { ...base, days: 0 })).status).toBe(400);
    expect((await call('POST', '/routines', ada, { ...base, timeOfDay: 'custom' })).status).toBe(400);
    expect(
      (await call('POST', '/routines', ada, { ...base, timeOfDay: 'custom', windowFrom: 600, windowTo: 630 })).status,
    ).toBe(400);
    expect((await call('POST', '/routines', ada, { ...base, calendarId: bobCalendar })).status).toBe(400);
    expect((await call('POST', '/routines', ada, { ...base, participants: ['nobody'] })).status).toBe(400);
    const ok = await call('POST', '/routines', ada, {
      ...base,
      timeOfDay: 'custom',
      windowFrom: 540,
      windowTo: 720,
      participants: [bobId],
    });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ participants: [bobId], windowFrom: 540, nudge: true });
  });

  test("another user can't see or change a routine or its runs", async () => {
    const created = await call('POST', '/routines', ada, {
      title: 'Gym',
      durationMinutes: 60,
      perWeek: 2,
      calendarId: adaCalendar,
    });
    const id = String(created.body.id);
    const runs = await runsOf(id);
    expect<unknown>((await call('GET', '/routines', bob)).body).toEqual([]);
    expect((await call('GET', `/routines/${id}`, bob)).status).toBe(404);
    expect((await call('PATCH', `/routines/${id}`, bob, { perWeek: 3 })).status).toBe(404);
    expect((await call('POST', `/routines/${id}/replace`, bob)).status).toBe(404);
    expect((await call('GET', `/routines/${id}/runs`, bob)).status).toBe(404);
    expect((await call('DELETE', `/routines/${id}`, bob)).status).toBe(404);
    expect((await call('PATCH', `/routine-runs/${runs[0]?.id}`, bob, { status: 'done' })).status).toBe(404);
    expect((await call('DELETE', `/routine-runs/${runs[0]?.id}?refill=true`, bob)).status).toBe(404);
    expect<unknown>((await call('DELETE', `/routine-runs/${runs[1]?.id}`, ada)).body).toEqual({ placed: false });
    // Ada's own run, through the API, counts in stats.
    const done = await call('PATCH', `/routine-runs/${runs[0]?.id}`, ada, { status: 'done' });
    expect(done.body).toMatchObject({ status: 'done', missed: false });
    const list = await call('GET', `/routines/${id}/runs`, ada);
    expect(list.body).toHaveLength(runs.length);
  });

  test('occurrences carry routineRun for the owner only', async () => {
    const r = await gym({ perWeek: 1 });
    const [run] = await runsOf(r.id);
    await call('PUT', `/calendars/${adaCalendar}/grants`, ada, {
      defaultAccess: null,
      grants: [{ userId: bobId, level: 'read' }],
    });
    const q = `/occurrences?from=${NOW.toISOString()}&to=${new Date(NOW.getTime() + 14 * 24 * HOUR).toISOString()}`;
    const mine = (await call('GET', q, ada)).body.find((o) => o.eventId === run?.eventId);
    expect(mine?.routineRun).toEqual({ id: run?.id, routineId: r.id, status: 'open' });
    const theirs = (await call('GET', q, bob)).body.find((o) => o.eventId === run?.eventId);
    expect(theirs).toBeDefined();
    expect(theirs?.routineRun).toBeNull();
  });

  test('a routine keeps its own zone: from the request, else the home zone, else a 400', async () => {
    const base = { title: 'Gym', durationMinutes: 60, perWeek: 1, calendarId: adaCalendar };
    expect((await call('POST', '/routines', ada, { ...base, tz: 'Mars/Olympus' })).status).toBe(400);
    const ny = await gym({ tz: 'America/New_York', perWeek: 2 });
    expect(ny.tz).toBe('America/New_York');
    for (const run of await runsOf(ny.id)) {
      // Mornings in New York: 11:00–17:00 UTC in January.
      expect(run.startsAt.getUTCHours()).toBeGreaterThanOrEqual(11);
      expect(run.endsAt.getUTCHours()).toBeLessThanOrEqual(17);
    }
    const events = await t.db.select().from(schema.events).where(eq(schema.events.routineId, ny.id));
    expect(events.every((e) => e.tz === 'America/New_York')).toBe(true);
    expect((await call('PATCH', `/routines/${ny.id}`, ada, { tz: 'Asia/Tehran' })).body).toMatchObject({
      tz: 'Asia/Tehran',
    });
    expect((await call('POST', '/routines', ada, base)).body).toMatchObject({ tz: 'Europe/London' });
    await t.db.update(schema.users).set({ homeTz: null }).where(eq(schema.users.id, adaId));
    try {
      expect((await call('POST', '/routines', ada, base)).status).toBe(400);
      expect((await call('POST', '/routines', ada, { ...base, tz: 'Asia/Tehran' })).status).toBe(201);
    } finally {
      await t.db.update(schema.users).set({ homeTz: 'Europe/London' }).where(eq(schema.users.id, adaId));
    }
  });

  test("a new title or reminder reaches the open future runs' events, not answered ones", async () => {
    const r = await gym({ reminderMinutes: 10 });
    const [first] = (await runsOf(r.id)).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    if (!first?.eventId) throw new Error('no run');
    await routines.setRunStatus(t.db, adaId, first.id, 'done', NOW);
    await routines.updateRoutine(t.db, adaId, r.id, { title: 'Swim', reminderMinutes: 30 }, NOW);
    const events = await t.db.select().from(schema.events).where(eq(schema.events.routineId, r.id));
    const reminders = await t.db
      .select()
      .from(schema.reminders)
      .where(
        inArray(
          schema.reminders.eventId,
          events.map((e) => e.id),
        ),
      );
    for (const e of events) {
      const mins = reminders.filter((x) => x.eventId === e.id).map((x) => x.minutesBefore);
      if (e.id === first.eventId) {
        expect(e.summary).toBe('Gym');
        expect(mins).toEqual([10]);
      } else {
        expect(e.summary).toBe('Swim');
        expect(mins).toEqual([30]);
      }
    }
    await routines.updateRoutine(t.db, adaId, r.id, { reminderMinutes: null }, NOW);
    const after = await t.db
      .select()
      .from(schema.reminders)
      .where(
        inArray(
          schema.reminders.eventId,
          events.map((e) => e.id),
        ),
      );
    expect(after.map((x) => x.eventId)).toEqual([first.eventId]);
  });

  test('the daily job places from 03:00 in the routine zone, once a day, and adds the next week', async () => {
    const r = await gym();
    const paused = await gym({ title: 'Paused' });
    await routines.updateRoutine(t.db, adaId, paused.id, { paused: true }, NOW);
    // Monday 8:00 London: not placed today yet; idempotent, so nothing new.
    expect(await placeDueRoutines(t.db, NOW)).toEqual({ routines: 1, runs: 0 });
    expect(await placeDueRoutines(t.db, NOW)).toEqual({ routines: 0, runs: 0 });
    // Next Monday 02:30 London is too early; 03:30 places the week after next.
    expect(await placeDueRoutines(t.db, new Date('2030-01-14T02:30:00Z'))).toEqual({ routines: 0, runs: 0 });
    expect(await placeDueRoutines(t.db, new Date('2030-01-14T03:30:00Z'))).toEqual({ routines: 1, runs: 3 });
    const runs = await runsOf(r.id);
    expect(runs).toHaveLength(9);
    expect(runs.filter((x) => x.startsAt >= new Date('2030-01-21T00:00:00Z'))).toHaveLength(3);
    expect(await runsOf(paused.id)).toHaveLength(6);
  });

  test('a nudge goes out once after a run ends, not for answered, paused or long-past runs', async () => {
    const r = await gym();
    const [a, b, c] = (await runsOf(r.id)).sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
    if (!a || !b || !c) throw new Error('no run');
    const after = (run: typeof a) => new Date(run.endsAt.getTime() + 60_000);
    expect(await nudgeEndedRuns(t.db, new Date(a.endsAt.getTime() - 60_000))).toBe(0);
    expect(await nudgeEndedRuns(t.db, after(a))).toBe(1);
    expect(await nudgeEndedRuns(t.db, after(a))).toBe(0);
    const [n] = await t.db.select().from(schema.notifications).where(eq(schema.notifications.routineRunId, a.id));
    expect(n).toMatchObject({ ownerUserId: adaId, eventId: a.eventId, title: 'Did you do Gym?' });
    const [nudged] = await t.db.select().from(schema.routineRuns).where(eq(schema.routineRuns.id, a.id));
    expect(nudged?.nudgedAt).toEqual(after(a));

    await routines.setRunStatus(t.db, adaId, b.id, 'done', NOW);
    expect(await nudgeEndedRuns(t.db, after(b))).toBe(0);
    await routines.updateRoutine(t.db, adaId, r.id, { paused: true }, NOW);
    expect(await nudgeEndedRuns(t.db, after(c))).toBe(0);
    await routines.updateRoutine(t.db, adaId, r.id, { paused: false }, NOW);
    // More than a day after it ended: too late to ask.
    expect(await nudgeEndedRuns(t.db, new Date(c.endsAt.getTime() + DAY + 60_000))).toBe(0);
    await routines.updateRoutine(t.db, adaId, r.id, { nudge: false }, NOW);
    expect(await nudgeEndedRuns(t.db, after(c))).toBe(0);
  });

  test('one-tap links confirm on GET, answer once on POST, and expire', async () => {
    const r = await gym();
    const [a, b] = await runsOf(r.id);
    if (!a || !b) throw new Error('no run');
    const sent = new Date();
    const open = (url: string, method = 'GET', lang = 'en') =>
      app.request(new URL(url).pathname, { method, headers: { 'accept-language': lang } });
    const la = nudgeLinks(SECRET, 'http://localhost:3000', a.id, sent);

    const confirm = await open(la.done);
    expect(confirm.status).toBe(200);
    expect(await confirm.text()).toContain('<form method="post"><button type="submit">Mark Gym done</button>');
    // GET alone changes nothing (mail scanners fetch links).
    expect((await runsOf(r.id)).find((x) => x.id === a.id)?.status).toBe('open');

    const done = await open(la.done, 'POST');
    expect(done.status).toBe(200);
    expect(await done.text()).toContain('<h1>Marked Gym done</h1>');
    expect((await runsOf(r.id)).find((x) => x.id === a.id)?.status).toBe('done');
    expect((await open(la.skip, 'POST')).status).toBe(410);
    expect((await open(la.done)).status).toBe(410);
    expect((await runsOf(r.id)).find((x) => x.id === a.id)?.status).toBe('done');

    // In the instance's language, whatever the browser says.
    await t.db
      .insert(schema.instanceSettings)
      .values({ id: 1, defaultLanguage: 'fa' })
      .onConflictDoUpdate({ target: schema.instanceSettings.id, set: { defaultLanguage: 'fa' } });
    try {
      const lb = nudgeLinks(SECRET, 'http://localhost:3000', b.id, sent);
      const skipped = await open(lb.skip, 'POST');
      expect(await skipped.text()).toContain('Gym رد شد');
      expect((await runsOf(r.id)).find((x) => x.id === b.id)?.status).toBe('skipped');
    } finally {
      await t.db.update(schema.instanceSettings).set({ defaultLanguage: 'en' });
    }

    const [c] = (await runsOf(r.id)).filter((x) => x.status === 'open');
    if (!c) throw new Error('no run');
    const old = nudgeLinks(SECRET, 'http://localhost:3000', c.id, new Date(Date.now() - 8 * DAY));
    expect((await open(old.done, 'POST')).status).toBe(410);
    const forged = nudgeLinks('another-secret-0123456789abcdef-xyz', 'http://localhost:3000', c.id, sent);
    expect((await open(forged.done, 'POST')).status).toBe(404);
    expect((await open(la.done.replace(/done$/, 'maybe'), 'POST')).status).toBe(404);
    expect((await runsOf(r.id)).find((x) => x.id === c.id)?.status).toBe('open');
  });
});
