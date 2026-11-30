// Poll guests from the organizer's side: inviting by email, personal and share links, and the
// emails guests get. Runs on a throwaway database.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { repo, schema } from '@homa/db';
import { createApp } from '@/http';
import type { Mail, NotifySettings } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { guestLinks } from './guest-links';

type Json = Record<string, unknown>;
type Participant = { id: string; userId: string | null; guest: boolean; name: string; email: string | null };
type Poll = { id: string; status: string; slots: { id: string }[]; participants: Participant[] };

const ORIGIN = 'http://localhost:3000';
const SECRET = 'x'.repeat(32);

describe.skipIf(!testDatabaseUrl)('poll guests', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  const mails: Mail[] = [];
  const links = guestLinks(SECRET);
  const users: Record<'ada' | 'bob' | 'eve', { cookie: string; id: string; calendarId: string }> = {
    ada: { cookie: '', id: '', calendarId: '' },
    bob: { cookie: '', id: '', calendarId: '' },
    eve: { cookie: '', id: '', calendarId: '' },
  };

  const call = async (method: string, path: string, body?: unknown, as = users.ada.cookie) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json };
  };
  const signUp = async (email: string): Promise<string> => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name: email.split('@')[0] }),
    });
    return res.headers.get('set-cookie')?.split(';')[0] ?? '';
  };
  const create = async (people: Json[], extra: Json = {}): Promise<Poll> => {
    const res = await call('POST', '/polls', {
      title: 'Book club',
      durationMinutes: 90,
      tz: 'Europe/London',
      slots: ['2027-12-03T19:00:00Z', '2027-12-04T18:00:00Z'],
      people,
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body as unknown as Poll;
  };
  const open = async (p: Poll): Promise<Poll> => {
    const res = await call('POST', `/polls/${p.id}/open`);
    expect(res.status).toBe(200);
    return res.body as unknown as Poll;
  };
  const guest = (p: Poll, name: string): Participant => {
    const g = p.participants.find((x) => x.name === name);
    if (!g) throw new Error(`no ${name} in the poll`);
    return g;
  };
  const tokenIn = (m: Mail | undefined): string => m?.text.match(/\/p\/(\S+)/)?.[1] ?? '';

  beforeAll(async () => {
    t = await freshDb();
    const notify: NotifySettings = {
      key: undefined,
      allowPrivate: false,
      appUrl: ORIGIN,
      sendMail: async (m: Mail): Promise<void> => {
        mails.push(m);
      },
    };
    app = createApp({ db: t.db, auth: testAuth(t.db), notify, secret: SECRET });
    for (const name of ['ada', 'bob', 'eve'] as const) {
      users[name].cookie = await signUp(`${name}@example.com`);
      const me = await app.request('/api/auth/get-session', { headers: { cookie: users[name].cookie } });
      users[name].id = ((await me.json()) as { user: { id: string } }).user.id;
      const cals = await call('GET', '/calendars', undefined, users[name].cookie);
      users[name].calendarId = String((cals.body as unknown as Json[])[0]?.id);
    }
  });
  afterEach(async () => {
    mails.length = 0;
    await t.db.delete(schema.polls);
    await t.db.delete(schema.events);
    await t.db.delete(schema.notifications);
  });
  afterAll(() => t.drop());

  test('an email becomes a guest, seen by email only by the organizer; a member’s email adds the member', async () => {
    const p = await create([{ email: 'Sam@Example.com' }, { email: 'BOB@example.com' }]);
    const sam = guest(p, 'sam');
    expect([sam.guest, sam.userId, sam.email]).toEqual([true, null, 'sam@example.com']);
    const bob = p.participants.find((x) => x.userId === users.bob.id);
    expect(bob?.guest).toBe(false);
    expect(p.participants).toHaveLength(3);
    await open(p);
    const seen = (await call('GET', `/polls/${p.id}`, undefined, users.bob.cookie)).body as unknown as Poll;
    expect(guest(seen, 'sam').email).toBeNull();
  });

  test('opening mails each guest one invite with their personal link', async () => {
    const p = await create([{ email: 'sam@example.com' }, { userId: users.bob.id }]);
    expect(mails).toHaveLength(0);
    await open(p);
    expect(mails.map((m) => [m.to, m.subject])).toEqual([['sam@example.com', 'ada asks: when can you do Book club?']]);
    const token = tokenIn(mails[0]);
    expect(links.check('guest', token, 1)).toBe(true);
    expect(links.read('guest', token)?.id).toBe(guest(p, 'sam').id);
  });

  test('adding a guest to an open poll mails only the new one', async () => {
    const p = await open(await create([{ email: 'sam@example.com' }]));
    const sam = guest(p, 'sam');
    mails.length = 0;
    const res = await call('PATCH', `/polls/${p.id}`, { people: [{ guestId: sam.id }, { email: 'kim@example.com' }] });
    expect(res.status).toBe(200);
    expect(mails.map((m) => m.to)).toEqual(['kim@example.com']);
  });

  test('a share-link guest kept by guestId keeps their answers; one left out is removed', async () => {
    const p = await open(await create([{ userId: users.bob.id }]));
    const [kept, dropped] = await Promise.all([
      repo.insertGuest(t.db, { pollId: p.id, guestName: 'Kai', guestEmail: null }),
      repo.insertGuest(t.db, { pollId: p.id, guestName: 'Lou', guestEmail: null }),
    ]);
    const slot = p.slots[0]?.id ?? '';
    await repo.replaceAnswers(t.db, kept.id, { ranked: [slot], cannot: [], holds: false }, new Date());
    const res = await call('PATCH', `/polls/${p.id}`, {
      people: [{ userId: users.bob.id }, { guestId: kept.id, required: true }],
    });
    expect(res.status).toBe(200);
    const after = res.body as unknown as Poll & { answers: { participantId: string; ranked: string[] }[] };
    expect(after.participants.map((x) => x.id)).toContain(kept.id);
    expect(after.participants.map((x) => x.id)).not.toContain(dropped.id);
    expect(after.answers.find((a) => a.participantId === kept.id)?.ranked).toEqual([slot]);
    // A guest id from elsewhere is refused.
    expect((await call('PATCH', `/polls/${p.id}`, { people: [{ guestId: dropped.id }] })).status).toBe(400);
  });

  test('a guest whose email gets an account becomes that member, answers kept', async () => {
    const p = await open(await create([{ email: 'tess@example.com' }]));
    const slot = p.slots[0]?.id ?? '';
    const tess = guest(p, 'tess');
    await repo.replaceAnswers(t.db, tess.id, { ranked: [slot], cannot: [], holds: false }, new Date());
    await signUp('tess@example.com');
    const res = await call('PATCH', `/polls/${p.id}`, { people: [{ email: 'tess@example.com' }] });
    expect(res.status).toBe(200);
    const after = res.body as unknown as Poll & { answers: { participantId: string; ranked: string[] }[] };
    const rows = after.participants.filter((x) => x.name === 'tess');
    expect(rows.map((x) => [x.id, x.guest, x.userId === null])).toEqual([[tess.id, false, false]]);
    expect(after.answers.find((a) => a.participantId === tess.id)?.ranked).toEqual([slot]);
  });

  test('a guest’s link can be copied again, and replaced', async () => {
    const p = await open(await create([{ email: 'sam@example.com' }]));
    const path = `/polls/${p.id}/participants/${guest(p, 'sam').id}/link`;
    const first = await call('GET', path);
    expect(first.status).toBe(200);
    expect((await call('GET', path)).body.url).toBe(first.body.url);
    expect(String(first.body.url)).toBe(`${ORIGIN}/p/${tokenIn(mails[0])}`);
    mails.length = 0;
    const fresh = await call('POST', path);
    expect(fresh.status).toBe(200);
    expect(fresh.body.url).not.toBe(first.body.url);
    const token = String(fresh.body.url).split('/p/')[1] ?? '';
    expect(links.check('guest', token, 2)).toBe(true);
    expect(tokenIn(mails[0])).toBe(token);
    // A member isn't a guest: no link.
    const bob = await create([{ userId: users.bob.id }]);
    const member = bob.participants.find((x) => x.userId === users.bob.id)?.id;
    expect((await call('GET', `/polls/${bob.id}/participants/${member}/link`)).status).toBe(404);
  });

  test('the share link turns on, is copied, turns off, and comes back new', async () => {
    const p = await create([{ userId: users.bob.id }]);
    const on = await call('POST', `/polls/${p.id}/share-link`);
    expect(on.status).toBe(200);
    expect(String(on.body.url)).toStartWith(`${ORIGIN}/p/join/`);
    expect((await call('GET', `/polls/${p.id}/share-link`)).body.url).toBe(on.body.url);
    expect((await call('DELETE', `/polls/${p.id}/share-link`)).status).toBe(204);
    expect((await call('GET', `/polls/${p.id}/share-link`)).status).toBe(404);
    const again = await call('POST', `/polls/${p.id}/share-link`);
    const token = String(again.body.url).split('/p/join/')[1] ?? '';
    expect(links.check('join', token, 2)).toBe(true);
  });

  test('only the organizer gets links: a participant 403, a stranger 404', async () => {
    const p = await open(await create([{ userId: users.bob.id }, { email: 'sam@example.com' }]));
    const linkPath = `/polls/${p.id}/participants/${guest(p, 'sam').id}/link`;
    for (const [method, path] of [
      ['GET', linkPath],
      ['POST', linkPath],
      ['GET', `/polls/${p.id}/share-link`],
      ['POST', `/polls/${p.id}/share-link`],
      ['DELETE', `/polls/${p.id}/share-link`],
    ] as const) {
      expect((await call(method, path, undefined, users.bob.cookie)).status).toBe(403);
      expect((await call(method, path, undefined, users.eve.cookie)).status).toBe(404);
    }
  });

  test('cancelling mails guests', async () => {
    const p = await open(await create([{ email: 'sam@example.com' }]));
    mails.length = 0;
    expect((await call('DELETE', `/polls/${p.id}`)).status).toBe(204);
    expect(mails.map((m) => [m.to, m.subject])).toEqual([['sam@example.com', 'Book club was cancelled']]);
  });

  test('finalizing mails guests, with the .ics only for those who ranked the time', async () => {
    const p = await open(await create([{ email: 'sam@example.com' }, { email: 'kim@example.com' }]));
    const [fri, sat] = p.slots.map((s) => s.id) as [string, string];
    await repo.replaceAnswers(t.db, guest(p, 'sam').id, { ranked: [fri], cannot: [], holds: false }, new Date());
    await repo.replaceAnswers(t.db, guest(p, 'kim').id, { ranked: [sat], cannot: [fri], holds: false }, new Date());
    mails.length = 0;
    const res = await call('POST', `/polls/${p.id}/finalize`, { slotId: fri, calendarId: users.ada.calendarId });
    expect(res.status).toBe(200);
    expect(mails.map((m) => m.to).sort()).toEqual(['kim@example.com', 'sam@example.com']);
    for (const m of mails) expect(m.subject).toStartWith('Book club is set: ');
    const sam = mails.find((m) => m.to === 'sam@example.com');
    expect(sam?.attachments?.map((a) => a.filename)).toEqual(['invite.ics']);
    expect(sam?.attachments?.[0]?.content).toContain(`UID:poll-${p.id}@homa`);
    expect(mails.find((m) => m.to === 'kim@example.com')?.attachments).toBeUndefined();
  });

  test('removing guests below the quorum is refused', async () => {
    const p = await create([{ email: 'sam@example.com' }, { email: 'kim@example.com' }], { quorum: 3 });
    const res = await call('PATCH', `/polls/${p.id}`, { people: [{ guestId: guest(p, 'sam').id }] });
    expect(res.status).toBe(400);
    expect((await call('PATCH', `/polls/${p.id}`, { people: [{ email: 'kim@example.com' }] })).status).toBe(400);
  });
});
