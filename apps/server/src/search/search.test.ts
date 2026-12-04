// Search (9a) on a throwaway database: prefix and typo matching, Persian, what each person may
// see (own data in full, shared titles at read or higher, nothing at free/busy), and `when`.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createEvent } from '@/calendar/events-service';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Hit = Record<string, unknown>;
const TZ = 'Europe/London';

describe.skipIf(!testDatabaseUrl)('search (9a)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  const as: Record<'ada' | 'bob' | 'cara', { cookie: string; id: string }> = {
    ada: { cookie: '', id: '' },
    bob: { cookie: '', id: '' },
    cara: { cookie: '', id: '' },
  };
  let adaCalendar = '';

  const call = async (method: string, path: string, cookie: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as { results: Hit[]; error?: string } };
  };
  const find = (q: string, who: keyof typeof as = 'ada', extra = '') =>
    call('GET', `/search?q=${encodeURIComponent(q)}${extra}`, as[who].cookie);
  const titles = async (q: string, who: keyof typeof as = 'ada', extra = ''): Promise<unknown[]> =>
    (await find(q, who, extra)).body.results.map((r) => r.title);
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
  const event = (
    summary: string,
    start: string,
    more: { description?: string; location?: string; rrule?: string } = {},
  ) =>
    createEvent(t.db, as.ada.id, {
      calendarId: adaCalendar,
      summary,
      description: more.description ?? null,
      location: more.location ?? null,
      start: new Date(start),
      end: new Date(new Date(start).getTime() + 3_600_000),
      allDay: false,
      tz: TZ,
      rrule: more.rrule ?? null,
    });

  beforeAll(async () => {
    t = await freshDb();
    app = createApp({ db: t.db, auth: testAuth(t.db) });
    as.ada = await signUp('ada-search@example.com');
    as.bob = await signUp('bob-search@example.com');
    as.cara = await signUp('cara-search@example.com');
    const cals = await app.request('/api/calendars', {
      headers: { origin: 'http://localhost:3000', cookie: as.ada.cookie },
    });
    adaCalendar = String(((await cals.json()) as { id: string }[])[0]?.id);
    // Nobody sees Ada's calendar unless a test grants it.
    await call('PUT', `/calendars/${adaCalendar}/grants`, as.ada.cookie, { defaultAccess: 'none', grants: [] });

    await event('Dentist appointment', '2030-03-04T09:00:00Z', {
      location: 'Harley Street',
      description: 'Bring the referral letter',
    });
    await event('Standup', '2020-01-06T09:00:00Z', { rrule: 'FREQ=WEEKLY' });
    await event('Old reunion', '2021-05-01T18:00:00Z');
    await event('جلسه با دندانپزشک', '2030-03-05T10:00:00Z');
    for (const body of [
      { title: 'Buy dental floss', notes: 'the mint one', dueDate: '2030-03-01' },
      { title: 'Call the plumber', dueDate: '2030-03-02', dueTime: '14:30' },
      { title: 'خرید نان', notes: 'نان سنگک' },
    ]) {
      const res = await call('POST', '/tasks', as.ada.cookie, { tz: TZ, ...body });
      expect(res.status).toBe(201);
    }
    const [gym] = await t.db
      .insert(schema.routines)
      .values({ userId: as.ada.id, title: 'Gym', notes: 'legs and back', durationMinutes: 60, perWeek: 3, tz: TZ })
      .returning();
    await t.db.insert(schema.routineRuns).values({
      routineId: String(gym?.id),
      startsAt: new Date('2030-03-06T07:00:00Z'),
      endsAt: new Date('2030-03-06T08:00:00Z'),
    });
    // A session's event on the calendar, linked to the routine: the routine is the hit, not this.
    const session = await event('Gym', '2030-03-06T07:00:00Z');
    await t.db.update(schema.events).set({ routineId: gym?.id }).where(eq(schema.events.id, session.id));
  });
  afterAll(() => t.drop());

  test('a word matches as a prefix across events, tasks and routines', async () => {
    const { status, body } = await find('dent');
    expect(status).toBe(200);
    expect(body.results.map((r) => r.title).sort()).toEqual(['Buy dental floss', 'Dentist appointment']);
    const dentist = body.results.find((r) => r.type === 'event');
    expect(dentist).toMatchObject({
      calendarId: adaCalendar,
      start: '2030-03-04T09:00:00.000Z',
      when: '2030-03-04T09:00:00.000Z',
      allDay: false,
    });
    expect(String(dentist?.snippet)).toContain('Harley Street');
    expect(await titles('referral')).toEqual(['Dentist appointment']);
    expect(await titles('floss mint')).toEqual(['Buy dental floss']);
  });

  test('a one-letter typo in a title still finds it', async () => {
    expect(await titles('dentst')).toContain('Dentist appointment');
    expect(await titles('plumbr')).toEqual(['Call the plumber']);
  });

  test('Persian titles and notes are found', async () => {
    expect(await titles('دندان')).toEqual(['جلسه با دندانپزشک']);
    expect(await titles('سنگک')).toEqual(['خرید نان']);
  });

  test("when: an event's next occurrence, a task's due, a routine's next session", async () => {
    const standup = (await find('standup')).body.results[0];
    const when = new Date(String(standup?.when));
    expect(when.getTime()).toBeGreaterThan(Date.now() - 3_600_000);
    expect(when.getUTCDay()).toBe(1); // a Monday, like the series
    expect((await find('reunion')).body.results[0]?.when).toBe('2021-05-01T18:00:00.000Z');
    expect((await find('floss')).body.results[0]).toMatchObject({
      type: 'task',
      when: '2030-03-01T00:00:00.000Z',
      allDay: true,
      done: false,
      projectId: null,
    });
    expect((await find('plumber')).body.results[0]).toMatchObject({ when: '2030-03-02T14:30:00.000Z', allDay: false });
    const gym = (await find('gym')).body.results;
    expect(gym).toEqual([expect.objectContaining({ type: 'routine', when: '2030-03-06T07:00:00.000Z' })]);
  });

  test("a task's time block is not a second hit; the task is", async () => {
    const block = await event('Buy dental floss', '2030-03-01T08:00:00Z');
    await t.db
      .update(schema.tasks)
      .set({ scheduledEventId: block.id })
      .where(eq(schema.tasks.title, 'Buy dental floss'));
    expect((await find('floss')).body.results.map((r) => r.type)).toEqual(['task']);
  });

  test('types narrows the result, and limit caps it', async () => {
    expect(await titles('dent', 'ada', '&types=tasks')).toEqual(['Buy dental floss']);
    expect((await find('dent', 'ada', '&limit=1')).body.results).toHaveLength(1);
  });

  test("other people's data is never found without a share", async () => {
    expect(await titles('dent', 'bob')).toEqual([]);
    expect(await titles('gym', 'bob')).toEqual([]);
    expect(await titles('سنگک', 'bob')).toEqual([]);
  });

  test('a calendar shared at read is searched by title only; free/busy not at all', async () => {
    await call('PUT', `/calendars/${adaCalendar}/grants`, as.ada.cookie, {
      defaultAccess: 'none',
      grants: [
        { userId: as.bob.id, level: 'read' },
        { userId: as.cara.id, level: 'freebusy' },
      ],
    });
    const bob = (await find('dentist', 'bob')).body.results;
    expect(bob).toContainEqual(
      expect.objectContaining({ type: 'event', title: 'Dentist appointment', snippet: null, calendarId: adaCalendar }),
    );
    expect(bob.every((r) => r.type === 'event' && r.snippet === null)).toBe(true);
    expect(await titles('referral', 'bob')).toEqual([]);
    expect(await titles('harley', 'bob')).toEqual([]);
    // Ada's tasks and routines stay hers (their notes, here; their time blocks are events on the calendar).
    expect(await titles('mint', 'bob')).toEqual([]);
    expect(await titles('legs', 'bob')).toEqual([]);
    expect(await titles('dentist', 'cara')).toEqual([]);
    await call('PUT', `/calendars/${adaCalendar}/grants`, as.ada.cookie, { defaultAccess: 'none', grants: [] });
  });

  test('query syntax and SQL in the text are only words', async () => {
    for (const q of ["'; drop table events; --", 'dent & | ! :* ( ) <->', '\\', '%_', "o'brien"]) {
      const res = await find(q);
      expect(res.status).toBe(200);
    }
    expect(await titles('dent & !')).toContain('Dentist appointment');
    expect(await t.db.$count(schema.events)).toBeGreaterThan(0);
  });

  test('bad input is a 400; no session is a 401', async () => {
    expect((await find('   ')).status).toBe(400);
    expect((await find('x'.repeat(201))).status).toBe(400);
    expect((await find('dent', 'ada', '&limit=51')).status).toBe(400);
    expect((await find('dent', 'ada', '&types=people')).status).toBe(400);
    expect((await call('GET', '/search?q=dent', '')).status).toBe(401);
  });
});
