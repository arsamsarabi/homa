import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { POLL_LIMITS } from '@homa/core';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createApp } from '@/http';
import type { Mail, NotifySettings } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;

describe.skipIf(!testDatabaseUrl)('trip and window polls', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let ada = '';
  let bobId = '';
  let bob = '';
  let bobCal = '';
  let adaCal = '';
  let cyId = '';
  let cy = '';
  const mails: Mail[] = [];

  const call = async (method: string, path: string, body?: unknown, as = ada) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie: as },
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
    const notify: NotifySettings = {
      key: undefined,
      allowPrivate: false,
      appUrl: 'http://localhost:3000',
      sendMail: async (m: Mail): Promise<void> => {
        mails.push(m);
      },
    };
    app = createApp({ db: t.db, auth: testAuth(t.db), notify, secret: 'x'.repeat(32), trustedProxy: true });
    ada = (await signUp('ada@example.com')).cookie;
    const b = await signUp('bob@example.com');
    bobId = b.id;
    bob = b.cookie;
    bobCal = String(((await call('GET', '/calendars', undefined, bob)).body as unknown as Json[])[0]?.id);
    adaCal = String(((await call('GET', '/calendars')).body as unknown as Json[])[0]?.id);
    const c = await signUp('cy@example.com');
    cyId = c.id;
    cy = c.cookie;
  });
  afterEach(async () => {
    await t.db.delete(schema.polls);
    await t.db.delete(schema.events);
    mails.length = 0;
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
    await invalid(
      trip({ slots: ['2031-08-02T10:00:00Z', '2031-08-03T10:00:00Z'] }),
      'A trip or window poll has no times',
    );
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

  const opened = async (body: Json): Promise<Json> => {
    const p = await call('POST', '/polls', body);
    const o = await call('POST', `/polls/${p.body.id}/open`);
    expect(o.status).toBe(200);
    return p.body;
  };
  // Midnight London on 1, 2 and 3 August 2031.
  const aug = ['2031-07-31T23:00:00Z', '2031-08-01T23:00:00Z', '2031-08-02T23:00:00Z'];
  const free = (at: string[]) => ({ marks: at.map((a) => ({ at: a, level: 'free' })) });
  const marksOf = (p: Json, id: string) =>
    (p.marks as { participantId: string; levels: string }[]).find((m) => m.participantId === id)?.levels ?? '';

  test('marks are saved and a second save replaces them', async () => {
    const p = await opened(trip());
    const first = await call('PUT', `/polls/${p.id}/marks`, free(aug), bob);
    expect(first.status).toBe(200);
    const me = (first.body.me as { participantId: string }).participantId;
    expect(marksOf(first.body, me)).toBe(`fff${'-'.repeat(7)}`);
    const second = await call('PUT', `/polls/${p.id}/marks`, { marks: [{ at: aug[0], level: 'maybe' }] }, bob);
    expect(marksOf(second.body, me)).toBe(`m${'-'.repeat(9)}`);
  });

  test('marks off the poll’s cells are dropped', async () => {
    const t1 = await opened(trip());
    const out = await call('PUT', `/polls/${t1.id}/marks`, free([aug[0] as string, '2031-09-01T23:00:00Z']), bob);
    expect(marksOf(out.body, (out.body.me as { participantId: string }).participantId)).toBe(`f${'-'.repeat(9)}`);
    const w = await opened(win());
    // 18:00 London is a cell; 18:15 and 05:00 (before the daily hours) are not.
    const ok = '2031-08-02T17:00:00Z';
    const res = await call(
      'PUT',
      `/polls/${w.id}/marks`,
      free([ok, '2031-08-02T17:15:00Z', '2031-08-02T04:00:00Z']),
      bob,
    );
    const levels = marksOf(res.body, (res.body.me as { participantId: string }).participantId);
    expect([levels.length, levels.replaceAll('-', '')]).toEqual([320, 'f']);
    const slotPoll = await call('POST', '/polls', {
      ...trip(),
      mode: 'slots',
      trip: null,
      window: null,
      slots: ['2031-08-02T10:00:00Z', '2031-08-03T10:00:00Z'],
    });
    expect((slotPoll.body.marks as { levels: string }[]).every((m) => m.levels === '')).toBe(true);
  });

  test('too many marks is a validation error', async () => {
    const p = await opened(trip());
    const marks = Array.from({ length: POLL_LIMITS.marks + 1 }, () => ({ at: aug[0], level: 'free' }));
    expect((await call('PUT', `/polls/${p.id}/marks`, { marks }, bob)).status).toBe(400);
  });

  test('marks need an open painted poll; a painted poll takes no ranked answer', async () => {
    const d = await call('POST', '/polls', trip());
    expect((await call('PUT', `/polls/${d.body.id}/marks`, free(aug), bob)).status).toBe(404);
    expect((await call('POST', `/polls/${d.body.id}/open`)).status).toBe(200);
    const answer = await call('PUT', `/polls/${d.body.id}/answers`, { ranked: [], cannot: [] }, bob);
    expect(JSON.stringify(answer.body)).toContain('This poll is painted, not ranked');
    expect((await call('POST', `/polls/${d.body.id}/close`)).status).toBe(200);
    const closed = await call('PUT', `/polls/${d.body.id}/marks`, free(aug), bob);
    expect(JSON.stringify(closed.body)).toContain('Answers are closed');
    const slots = await opened({
      ...trip(),
      mode: 'slots',
      trip: null,
      window: null,
      slots: ['2031-08-02T10:00:00Z', '2031-08-03T10:00:00Z'],
    });
    const s = await call('PUT', `/polls/${slots.id}/marks`, free(aug), bob);
    expect(JSON.stringify(s.body)).toContain('This poll asks about set times');
  });

  test('the candidates are ranked and results stay empty', async () => {
    const p = await opened(trip());
    await call('PUT', `/polls/${p.id}/marks`, free(aug), ada);
    const res = await call('PUT', `/polls/${p.id}/marks`, free(aug), bob);
    const cands = res.body.candidates as { start: string; end: string; nights: number; eligible: boolean }[];
    expect(cands[0]).toMatchObject({
      start: '2031-07-31T23:00:00.000Z',
      end: '2031-08-03T23:00:00.000Z',
      nights: 2,
      eligible: true,
    });
    expect(res.body.results).toEqual([]);
  });

  test('a guest’s marks count in the candidates', async () => {
    const p = await opened(trip({ people: [{ email: 'sam@example.com' }] }));
    const token = mails.find((m) => m.to === 'sam@example.com')?.text.match(/\/p\/(\S+)/)?.[1] ?? '';
    const res = await app.request(`/api/guest/polls/${token}/marks`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.1.1.1' },
      body: JSON.stringify(free(aug)),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { candidates: { free: string[] }[]; me: { participantId: string } };
    expect(body.candidates.some((c) => c.free.includes(body.me.participantId))).toBe(true);
    expect(p.id).toBeTruthy();
  });

  test('prefill: window poll half-hours and trip poll days', async () => {
    const event = (start: string, end: string) =>
      call('POST', '/events', { calendarId: bobCal, summary: 'Busy', start, end, tz: 'Europe/London' }, bob);
    await event('2031-08-02T17:00:00Z', '2031-08-02T18:00:00Z');
    const w = await opened(win());
    const wp = await call('GET', `/polls/${w.id}/prefill`, undefined, bob);
    expect(wp.body).toEqual({ cannot: [], cells: ['2031-08-02T17:00:00.000Z', '2031-08-02T17:30:00.000Z'] });
    await t.db.delete(schema.events);
    await event('2031-08-03T09:00:00Z', '2031-08-03T14:00:00Z');
    await event('2031-08-05T09:00:00Z', '2031-08-05T12:00:00Z');
    const tr = await opened(trip());
    const tp = await call('GET', `/polls/${tr.id}/prefill`, undefined, bob);
    expect(tp.body.cells).toEqual(['2031-08-02T23:00:00.000Z']);
  });

  const eventsOf = async (userId: string) => {
    const rows = await t.db.select().from(schema.pollEvents).where(eq(schema.pollEvents.userId, userId));
    return Promise.all(
      rows.map(async (r) => (await t.db.select().from(schema.events).where(eq(schema.events.id, r.eventId)))[0]),
    );
  };
  const withCy = () => [
    { userId: bobId, required: false },
    { userId: cyId, required: false },
  ];
  const finalizeBody = (extra: Json) => ({ calendarId: adaCal, ...extra });
  const aug1 = '2031-07-31T23:00:00Z';

  test('finalizing a trip makes an all-day event and copies for free and maybe people', async () => {
    const p = await opened(trip({ people: withCy() }));
    await call('PUT', `/polls/${p.id}/marks`, free(aug), ada);
    await call('PUT', `/polls/${p.id}/marks`, free(aug), bob);
    await call('PUT', `/polls/${p.id}/marks`, { marks: aug.map((at) => ({ at, level: 'cannot' })) }, cy);
    const res = await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'finalized',
      finalStart: '2031-08-01T00:00:00.000Z',
      finalEnd: '2031-08-04T00:00:00.000Z',
    });
    const own = (await eventsOf(((await call('GET', `/polls/${p.id}`)).body.organizer as { id: string }).id))[0];
    expect(own).toMatchObject({ allDay: true, tz: 'UTC' });
    expect(own?.startAt.toISOString()).toBe('2031-08-01T00:00:00.000Z');
    expect(own?.endAt.toISOString()).toBe('2031-08-04T00:00:00.000Z');
    expect(await eventsOf(bobId)).toHaveLength(1);
    expect(await eventsOf(cyId)).toHaveLength(0);
  });

  test('finalizing a window poll makes a timed event; maybe people get a copy', async () => {
    const p = await opened(win({ people: withCy() }));
    const cells = ['2031-08-02T17:00:00Z', '2031-08-02T17:30:00Z', '2031-08-02T18:00:00Z'];
    await call('PUT', `/polls/${p.id}/marks`, free(cells), ada);
    await call('PUT', `/polls/${p.id}/marks`, free(cells), bob);
    await call('PUT', `/polls/${p.id}/marks`, { marks: cells.map((at) => ({ at, level: 'maybe' })) }, cy);
    const res = await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: cells[0] }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ finalStart: '2031-08-02T17:00:00.000Z', finalEnd: '2031-08-02T18:30:00.000Z' });
    const mine = (await eventsOf(bobId))[0];
    expect([mine?.allDay, mine?.endAt.toISOString()]).toEqual([false, '2031-08-02T18:30:00.000Z']);
    expect(await eventsOf(cyId)).toHaveLength(1);
  });

  test('a time that is not a ranked candidate is refused', async () => {
    const p = await opened(trip());
    const odd = await call(
      'POST',
      `/polls/${p.id}/finalize`,
      finalizeBody({ start: '2031-08-01T10:00:00Z', nights: 2 }),
    );
    expect([odd.status, JSON.stringify(odd.body)]).toEqual([
      400,
      expect.stringContaining('Pick one of the suggested times'),
    ]);
    const nights = await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 9 }));
    expect(JSON.stringify(nights.body)).toContain('Pick one of the suggested times');
    expect((await call('GET', `/polls/${p.id}`)).body.status).toBe('open');
  });

  test('a slot poll still finalizes with a slot and records its times', async () => {
    const p = await opened({
      ...trip(),
      mode: 'slots',
      trip: null,
      window: null,
      slots: ['2031-08-02T10:00:00Z', '2031-08-03T10:00:00Z'],
    });
    const slot = (p.slots as { id: string }[])[0]?.id;
    const res = await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ slotId: slot }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ finalStart: '2031-08-02T10:00:00.000Z', finalEnd: '2031-08-02T11:00:00.000Z' });
  });

  const guestOf = (email: string) => mails.find((m) => m.to === email);
  const asGuest = (token: string, path: string, body?: unknown) =>
    app.request(`/api/guest/polls/${token}${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.2.2.2' },
      body: body ? JSON.stringify(body) : undefined,
    });

  test('a guest who was free gets the all-day .ics by mail and from their link', async () => {
    const p = await opened(trip({ people: [{ email: 'sam@example.com' }] }));
    const token = guestOf('sam@example.com')?.text.match(/\/p\/(\S+)/)?.[1] ?? '';
    await asGuest(token, '/marks', free(aug));
    mails.length = 0;
    expect((await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }))).status).toBe(200);
    const sent = JSON.stringify(guestOf('sam@example.com'));
    expect(sent).toContain('DTSTART;VALUE=DATE:20310801');
    const ics = await asGuest(token, '/event.ics');
    expect(ics.status).toBe(200);
    expect(await ics.text()).toContain('DTSTART;VALUE=DATE:20310801');
  });

  test('a guest who painted free and registers after finalize gets the copy', async () => {
    const p = await opened(trip({ people: [{ email: 'lou@example.com' }] }));
    const token = guestOf('lou@example.com')?.text.match(/\/p\/(\S+)/)?.[1] ?? '';
    await asGuest(token, '/marks', free(aug));
    expect((await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }))).status).toBe(200);
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', 'x-homa-invite': token },
      body: JSON.stringify({ email: 'lou@example.com', password: 'correct horse battery', name: 'Lou' }),
    });
    expect(res.status).toBe(200);
    const lou = (await t.db.select().from(schema.users).where(eq(schema.users.email, 'lou@example.com')))[0];
    const copies = await eventsOf(lou?.id ?? '');
    expect(copies).toHaveLength(1);
    expect(copies[0]?.allDay).toBe(true);
  });

  test('past polls show the final start of a trip poll', async () => {
    const p = await opened(trip());
    await call('PUT', `/polls/${p.id}/marks`, free(aug), ada);
    await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }));
    const list = (await call('GET', '/polls?view=past')).body as unknown as Json[];
    expect(list[0]).toMatchObject({ finalStart: '2031-08-01T00:00:00.000Z' });
  });

  test('a trip poll can’t be sent when no trip fits', async () => {
    const p = await call('POST', '/polls', trip({ window: { from: '2031-08-01', to: '2031-08-02' } }));
    const sent = await call('POST', `/polls/${p.body.id}/open`);
    expect([sent.status, JSON.stringify(sent.body)]).toEqual([
      400,
      expect.stringContaining('No trip fits these days and rules'),
    ]);
  });

  test('the time zone of a sent painted poll can’t change, but the same one is fine', async () => {
    const p = await opened(trip());
    const moved = await call('PATCH', `/polls/${p.id}`, { tz: 'America/Los_Angeles' });
    expect([moved.status, JSON.stringify(moved.body)]).toEqual([
      400,
      expect.stringContaining('The days and rules can’t change once the poll is sent'),
    ]);
    expect((await call('PATCH', `/polls/${p.id}`, { tz: 'Europe/London' })).status).toBe(200);
    const draft = await call('POST', '/polls', trip());
    expect((await call('PATCH', `/polls/${draft.body.id}`, { tz: 'America/Los_Angeles' })).status).toBe(200);
  });

  test('a draft leaving trip mode without a length gets 60 minutes', async () => {
    const p = await call('POST', '/polls', trip());
    const res = await call('PATCH', `/polls/${p.body.id}`, {
      mode: 'slots',
      trip: null,
      window: null,
      slots: ['2031-08-02T10:00:00Z', '2031-08-03T10:00:00Z'],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mode: 'slots', durationMinutes: 60 });
  });

  test('a sent trip poll takes an edit that carries a length', async () => {
    const p = await opened(trip());
    const res = await call('PATCH', `/polls/${p.id}`, { title: 'Renamed', durationMinutes: 60 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'Renamed', durationMinutes: 1440 });
  });

  test('the finalized notice and guest email show the trip’s days, not a time', async () => {
    const p = await opened(trip({ people: [{ userId: bobId, required: false }, { email: 'sam@example.com' }] }));
    const token = guestOf('sam@example.com')?.text.match(/\/p\/(\S+)/)?.[1] ?? '';
    await asGuest(token, '/marks', free(aug));
    await call('PUT', `/polls/${p.id}/marks`, free(aug), ada);
    mails.length = 0;
    expect((await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }))).status).toBe(200);
    const range = /Fri,? 1 Aug – Sun,? 3 Aug/;
    const notice = (await t.db.select().from(schema.notifications).where(eq(schema.notifications.ownerUserId, bobId)))
      .map((n) => n.title)
      .find((x) => x.includes('is set'));
    expect(notice).toMatch(range);
    expect(notice).not.toMatch(/\d\d:\d\d/);
    expect(guestOf('sam@example.com')?.text).toMatch(range);
  });

  test('the past list shows the mode and final end', async () => {
    const p = await opened(trip());
    await call('PUT', `/polls/${p.id}/marks`, free(aug), ada);
    await call('POST', `/polls/${p.id}/finalize`, finalizeBody({ start: aug1, nights: 2 }));
    const list = (await call('GET', '/polls?view=past')).body as unknown as Json[];
    expect(list[0]).toMatchObject({ mode: 'trip', finalEnd: '2031-08-04T00:00:00.000Z' });
  });
});
