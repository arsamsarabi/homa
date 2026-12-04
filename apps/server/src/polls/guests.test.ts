// Poll guests from the organizer's side: inviting by email, personal and share links, and the
// emails guests get. Runs on a throwaway database.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { POLL_LIMITS } from '@homa/core';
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
  let ip = 0;
  /** A guest's request: no cookie, and its own IP unless one is given, so limits don't trip. */
  const asGuest = async (method: string, path: string, body?: unknown, from = `10.0.0.${++ip}`) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': from },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const isJson = res.headers.get('content-type')?.startsWith('application/json');
    return {
      status: res.status,
      type: res.headers.get('content-type') ?? '',
      text,
      body: (isJson ? JSON.parse(text) : {}) as Json,
    };
  };
  /** An open poll with Sam invited by email, and Sam's personal link token. */
  const withSam = async (people: Json[] = []): Promise<{ p: Poll; token: string }> => {
    mails.length = 0;
    const p = await open(await create([{ email: 'sam@example.com' }, ...people]));
    const token = tokenIn(mails.find((m) => m.to === 'sam@example.com'));
    mails.length = 0;
    return { p, token };
  };
  const shareToken = async (p: Poll): Promise<string> =>
    String((await call('POST', `/polls/${p.id}/share-link`)).body.url).split('/p/join/')[1] ?? '';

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
    app = createApp({ db: t.db, auth: testAuth(t.db), notify, secret: SECRET, trustedProxy: true });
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

  test('a guest left out of people stays, answers and all; removeGuests takes one out', async () => {
    const p = await open(await create([{ userId: users.bob.id }]));
    const [kept, unlisted] = await Promise.all([
      repo.insertGuest(t.db, { pollId: p.id, guestName: 'Kai', guestEmail: null }),
      repo.insertGuest(t.db, { pollId: p.id, guestName: 'Lou', guestEmail: null }),
    ]);
    const slot = p.slots[0]?.id ?? '';
    await repo.replaceAnswers(t.db, unlisted.id, { ranked: [slot], cannot: [], holds: false }, new Date());
    // Lou joined by the share link after the organizer's editor loaded, so the PATCH doesn't list them.
    const res = await call('PATCH', `/polls/${p.id}`, {
      people: [{ userId: users.bob.id }, { guestId: kept.id, required: true }],
    });
    expect(res.status).toBe(200);
    const after = res.body as unknown as Poll & { answers: { participantId: string; ranked: string[] }[] };
    expect((after.participants.find((x) => x.id === kept.id) as unknown as { required: boolean }).required).toBe(true);
    expect(after.participants.map((x) => x.id)).toContain(unlisted.id);
    expect(after.answers.find((a) => a.participantId === unlisted.id)?.ranked).toEqual([slot]);

    // A member's participant id in removeGuests is ignored: only guests are removed.
    const bob = after.participants.find((x) => x.userId === users.bob.id)?.id ?? '';
    const ok = await call('PATCH', `/polls/${p.id}`, { removeGuests: [unlisted.id, bob] });
    expect(ok.status).toBe(200);
    const ids = (ok.body as unknown as Poll).participants.map((x) => x.id);
    expect(ids).not.toContain(unlisted.id);
    expect(ids).toEqual(expect.arrayContaining([kept.id, bob]));
    // A guest id that isn't in the poll is refused in people.
    expect((await call('PATCH', `/polls/${p.id}`, { people: [{ guestId: unlisted.id }] })).status).toBe(400);
  });

  test('a guest whose email gets an account stays a guest; the email adds that member beside them', async () => {
    const p = await open(await create([{ email: 'tess@example.com' }]));
    const slot = p.slots[0]?.id ?? '';
    const tess = guest(p, 'tess');
    await repo.replaceAnswers(t.db, tess.id, { ranked: [slot], cannot: [], holds: false }, new Date());
    await signUp('tess@example.com');
    // A guest's email is unverified, so their row and answers are never merged into the account.
    const kept = await call('PATCH', `/polls/${p.id}`, { people: [{ guestId: tess.id }] });
    expect(kept.status).toBe(200);
    expect((kept.body as unknown as Poll).participants.find((x) => x.id === tess.id)?.guest).toBe(true);
    const res = await call('PATCH', `/polls/${p.id}`, { people: [{ email: 'tess@example.com' }] });
    expect(res.status).toBe(200);
    const after = res.body as unknown as Poll & { answers: { participantId: string; ranked: string[] }[] };
    const rows = after.participants.filter((x) => x.name === 'tess');
    expect(rows.map((x) => [x.id === tess.id, x.guest, x.userId === null]).sort()).toEqual([
      [false, false, false],
      [true, true, true],
    ]);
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
    const draft = await create([{ userId: users.bob.id }]);
    const refused = await call('POST', `/polls/${draft.id}/share-link`);
    expect([refused.status, refused.body.error]).toEqual([400, 'Only an open poll can have a share link']);
    const p = await open(draft);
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
    const res = await call('PATCH', `/polls/${p.id}`, { removeGuests: [guest(p, 'kim').id] });
    expect(res.status).toBe(400);
    expect((await call('GET', `/polls/${p.id}`)).body.participants).toHaveLength(3);
  });

  describe('guest routes', () => {
    test('a personal link opens the poll as that guest, with no session', async () => {
      const { p, token } = await withSam([{ userId: users.bob.id }]);
      const res = await asGuest('GET', `/guest/polls/${token}`);
      expect(res.status).toBe(200);
      const g = res.body as Json & Poll & { me: Json; guest: Json; busy: unknown; calendarId: unknown };
      expect(g.id).toBe(p.id);
      expect(g.me).toEqual({ participantId: guest(p, 'sam').id, organizer: false });
      expect([g.busy, g.calendarId]).toEqual([null, null]);
      expect(g.participants.every((x) => x.email === null && x.userId === null)).toBe(true);
      expect((g.organizer as unknown as Json).id).toBeNull();
      expect(g.guest).toEqual({ name: null, email: 'sam@example.com', canRegister: true });
    });

    test('tampered, replaced, draft, deleted and long-finished links are 404', async () => {
      const { p, token } = await withSam();
      const sam = guest(p, 'sam');
      const tampered = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;
      expect((await asGuest('GET', `/guest/polls/${tampered}`)).status).toBe(404);
      expect((await asGuest('GET', '/guest/polls/nonsense')).status).toBe(404);
      // A personal link isn't a share link, and the other way round.
      expect((await asGuest('POST', `/guest/join/${token}`, { name: 'Lee' })).status).toBe(404);
      const join = await shareToken(p);
      expect((await asGuest('GET', `/guest/polls/${join}`)).status).toBe(404);
      await call('POST', `/polls/${p.id}/participants/${sam.id}/link`);
      expect((await asGuest('GET', `/guest/polls/${token}`)).status).toBe(404);
      expect((await asGuest('GET', `/guest/polls/${links.make('guest', sam.id, 2)}`)).status).toBe(200);

      const draft = await create([{ email: 'kim@example.com' }]);
      expect((await asGuest('GET', `/guest/polls/${links.make('guest', guest(draft, 'kim').id, 1)}`)).status).toBe(404);

      const gone = await withSam();
      await repo.deletePoll(t.db, gone.p.id);
      expect((await asGuest('GET', `/guest/polls/${gone.token}`)).status).toBe(404);

      const old = await withSam();
      expect((await call('DELETE', `/polls/${old.p.id}`)).status).toBe(204);
      expect((await asGuest('GET', `/guest/polls/${old.token}`)).status).toBe(200);
      await repo.updatePoll(t.db, old.p.id, { closedAt: new Date(Date.now() - 31 * 86_400_000) });
      expect((await asGuest('GET', `/guest/polls/${old.token}`)).status).toBe(404);
    });

    test('a guest names themselves, 1 to 80 characters', async () => {
      const { p, token } = await withSam();
      const res = await asGuest('PUT', `/guest/polls/${token}/name`, { name: '  Sam ' });
      expect(res.status).toBe(200);
      expect((res.body.guest as Json).name).toBe('Sam');
      const seen = (await call('GET', `/polls/${p.id}`)).body as unknown as Poll;
      expect(seen.participants.find((x) => x.id === guest(p, 'sam').id)?.name).toBe('Sam');
      expect((await asGuest('PUT', `/guest/polls/${token}/name`, { name: '   ' })).status).toBe(400);
      expect((await asGuest('PUT', `/guest/polls/${token}/name`, { name: 'x'.repeat(81) })).status).toBe(400);
      expect((await call('POST', `/polls/${p.id}/close`)).status).toBe(200);
      expect((await asGuest('PUT', `/guest/polls/${token}/name`, { name: 'Sammy' })).status).toBe(200);
      expect((await call('DELETE', `/polls/${p.id}`)).status).toBe(204);
      const done = await asGuest('PUT', `/guest/polls/${token}/name`, { name: 'Sam' });
      expect([done.status, done.body.error]).toEqual([400, 'The poll is finished']);
    });

    test('a guest’s answer counts in the results, only while open', async () => {
      const { p, token } = await withSam();
      const [fri, sat] = p.slots.map((s) => s.id) as [string, string];
      expect((await call('PUT', `/polls/${p.id}/answers`, { ranked: [fri, sat], cannot: [] })).status).toBe(200);
      const res = await asGuest('PUT', `/guest/polls/${token}/answers`, {
        ranked: [sat, crypto.randomUUID()],
        cannot: [fri],
      });
      expect(res.status).toBe(200);
      const after = res.body as Json & { answers: Json[]; results: { slotId: string; eligible: boolean }[] };
      expect(after.answers.find((a) => a.participantId === guest(p, 'sam').id)).toMatchObject({
        ranked: [sat],
        cannot: [fri],
      });
      expect(after.results[0]?.slotId).toBe(sat);
      expect((await call('POST', `/polls/${p.id}/close`)).status).toBe(200);
      const closed = await asGuest('PUT', `/guest/polls/${token}/answers`, { ranked: [sat], cannot: [] });
      expect([closed.status, closed.body.error]).toEqual([400, 'Answers are closed']);
    });

    test('the .ics is there once the poll is finalized', async () => {
      const { p, token } = await withSam();
      expect((await asGuest('GET', `/guest/polls/${token}/event.ics`)).status).toBe(404);
      const slotId = p.slots[0]?.id;
      expect((await call('POST', `/polls/${p.id}/finalize`, { slotId, calendarId: users.ada.calendarId })).status).toBe(
        200,
      );
      const ics = await asGuest('GET', `/guest/polls/${token}/event.ics`);
      expect(ics.status).toBe(200);
      expect(ics.type).toStartWith('text/calendar');
      expect(ics.text).toContain('Book club');
    });

    test('the share link lets someone join with a name, and an email gets their link', async () => {
      const p = await open(await create([{ userId: users.bob.id }]));
      const join = await shareToken(p);
      const lee = await asGuest('POST', `/guest/join/${join}`, { name: 'Lee' });
      expect(lee.status).toBe(200);
      const seen = await asGuest('GET', `/guest/polls/${lee.body.token}`);
      expect([seen.status, (seen.body.guest as Json).name]).toEqual([200, 'Lee']);

      mails.length = 0;
      const kai = await asGuest('POST', `/guest/join/${join}`, { name: 'Kai', email: 'Kai@Example.com' });
      expect([kai.status, kai.body.emailed]).toEqual([200, true]);
      expect(lee.body.emailed).toBe(false);
      expect(mails.map((m) => [m.to, m.subject])).toEqual([['kai@example.com', 'Your link for Book club']]);
      expect(tokenIn(mails[0])).toBe(String(kai.body.token));
      const again = await asGuest('POST', `/guest/join/${join}`, { name: 'Kai 2', email: 'kai@example.com' });
      expect([again.status, again.body.error]).toEqual([400, 'That email is already in this poll']);
      // An email with an account still joins as a guest; signing in claims it later.
      expect((await asGuest('POST', `/guest/join/${join}`, { name: 'Eve', email: 'eve@example.com' })).status).toBe(
        200,
      );
    });

    test('a share link tells the join page the poll’s title, organizer and state', async () => {
      const p = await open(await create([{ userId: users.bob.id }]));
      const join = await shareToken(p);
      const info = await asGuest('GET', `/guest/join/${join}`);
      expect([info.status, info.body]).toEqual([200, { title: 'Book club', organizer: 'ada', status: 'open' }]);
      await call('POST', `/polls/${p.id}/close`);
      expect((await asGuest('GET', `/guest/join/${join}`)).body.status).toBe('closed');
      const replaced = await asGuest('GET', `/guest/join/${join.slice(0, -2)}xx`);
      expect(replaced.status).toBe(404);
      await call('DELETE', `/polls/${p.id}/share-link`);
      expect((await asGuest('GET', `/guest/join/${join}`)).status).toBe(404);
    });

    test('off, replaced and closed share links refuse; so does a full poll', async () => {
      const p = await open(await create([{ userId: users.bob.id }]));
      const first = await shareToken(p);
      const second = await shareToken(p);
      expect((await asGuest('POST', `/guest/join/${first}`, { name: 'Lee' })).status).toBe(404);
      expect((await asGuest('POST', `/guest/join/${second}`, { name: 'Lee' })).status).toBe(200);
      await call('DELETE', `/polls/${p.id}/share-link`);
      expect((await asGuest('POST', `/guest/join/${second}`, { name: 'Lou' })).status).toBe(404);

      const third = await shareToken(p);
      for (let i = await repo.countParticipants(t.db, p.id); i < POLL_LIMITS.participants; i++)
        await repo.insertGuest(t.db, { pollId: p.id, guestName: `G${i}`, guestEmail: null });
      expect((await asGuest('POST', `/guest/join/${third}`, { name: 'Max' })).status).toBe(400);

      const closed = await open(await create([{ userId: users.bob.id }]));
      const token = await shareToken(closed);
      await call('POST', `/polls/${closed.id}/close`);
      const res = await asGuest('POST', `/guest/join/${token}`, { name: 'Lee' });
      expect([res.status, res.body.error]).toEqual([400, 'Answers are closed']);
    });

    test('joins are limited to 20 an hour per IP and poll', async () => {
      const p = await open(await create([{ userId: users.bob.id }]));
      const join = await shareToken(p);
      for (let i = 0; i < 20; i++)
        expect((await asGuest('POST', `/guest/join/${join}`, { name: `P${i}` }, '10.1.1.1')).status).toBe(200);
      const over = await asGuest('POST', `/guest/join/${join}`, { name: 'P20' }, '10.1.1.1');
      expect(over.status).toBe(429);
      expect(typeof over.body.error).toBe('string');
      expect((await asGuest('POST', `/guest/join/${join}`, { name: 'Other' }, '10.1.1.2')).status).toBe(200);
    });

    test('the register offer follows the invite rules', async () => {
      const setInstance = (patch: Json) => call('PATCH', '/admin/instance', patch);
      const canRegister = async (token: string): Promise<unknown> =>
        ((await asGuest('GET', `/guest/polls/${token}`)).body.guest as Json).canRegister;
      const byAda = await withSam();
      const draft = await call(
        'POST',
        '/polls',
        {
          title: 'Bob’s',
          durationMinutes: 60,
          tz: 'Europe/London',
          slots: ['2027-12-03T19:00:00Z', '2027-12-04T18:00:00Z'],
          people: [{ email: 'kim@example.com' }],
        },
        users.bob.cookie,
      );
      expect((await call('POST', `/polls/${draft.body.id}/open`, undefined, users.bob.cookie)).status).toBe(200);
      const byBob = tokenIn(mails.find((m) => m.to === 'kim@example.com'));
      try {
        expect(await canRegister(byBob)).toBe(true);
        await setInstance({ signUps: 'closed' });
        expect(await canRegister(byAda.token)).toBe(true);
        expect(await canRegister(byBob)).toBe(false);
        await setInstance({ invites: 'everyone' });
        expect(await canRegister(byBob)).toBe(true);
      } finally {
        await setInstance({ signUps: 'open', invites: 'admins' });
      }
    });
  });
});
