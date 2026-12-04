// Poll guests registering from their link: the link works as an invite, and the account takes over
// the guest's place in the poll. Runs on a throwaway database.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { repo, schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { SIGN_UPS_CLOSED } from '@/auth/auth';
import { createApp } from '@/http';
import { INVITE_OTHER_EMAIL, INVITE_UNUSABLE } from '@/people/invites-service';
import type { Mail, NotifySettings } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

type Json = Record<string, unknown>;
type Poll = {
  id: string;
  slots: { id: string }[];
  participants: { id: string; name: string; userId: string | null }[];
};

const ORIGIN = 'http://localhost:3000';
const SECRET = 'x'.repeat(32);

describe.skipIf(!testDatabaseUrl)('poll guests signing up', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  const mails: Mail[] = [];
  const users = { ada: { cookie: '', id: '' }, bob: { cookie: '', id: '' } };
  let n = 0;
  const fresh = (name: string): string => `${name}${++n}@example.com`;

  const call = async (method: string, path: string, body?: unknown, as = users.ada.cookie) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json };
  };
  const signUp = async (email: string, invite?: string) => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(invite && { 'x-homa-invite': invite }) },
      body: JSON.stringify({ email, password: 'correct horse battery', name: email.split('@')[0] }),
    });
    const body = (await res.json()) as { message?: string };
    return { status: res.status, message: body.message, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const userByEmail = async (email: string) =>
    (await t.db.select().from(schema.users).where(eq(schema.users.email, email)))[0];
  const setInstance = (patch: Json) => call('PATCH', '/admin/instance', patch);
  const tokenIn = (m: Mail | undefined): string => m?.text.match(/\/p\/(\S+)/)?.[1] ?? '';
  /** An open poll by `as` with a guest invited at `email`, and that guest's personal link. */
  const withGuest = async (email: string, as = users.ada.cookie): Promise<{ p: Poll; token: string }> => {
    mails.length = 0;
    const res = await call(
      'POST',
      '/polls',
      {
        title: 'Book club',
        durationMinutes: 90,
        tz: 'Europe/London',
        slots: ['2027-12-03T19:00:00Z', '2027-12-04T18:00:00Z'],
        people: [{ email }],
      },
      as,
    );
    expect(res.status).toBe(201);
    const p = (await call('POST', `/polls/${res.body.id}/open`, undefined, as)).body as unknown as Poll;
    return { p, token: tokenIn(mails.find((m) => m.to === email)) };
  };
  const guestRow = (p: Poll): Poll['participants'][number] => {
    const g = p.participants.find((x) => x.userId === null);
    if (!g) throw new Error('no guest');
    return g;
  };
  const answer = (token: string, ranked: string[]) =>
    app.request(`/api/guest/polls/${token}/answers`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.0.${++n}` },
      body: JSON.stringify({ ranked, cannot: [] }),
    });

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
    for (const name of ['ada', 'bob'] as const) {
      users[name].cookie = (await signUp(`${name}@example.com`)).cookie;
      users[name].id = (await userByEmail(`${name}@example.com`))?.id ?? '';
    }
  });
  afterEach(async () => {
    await setInstance({ signUps: 'open', invites: 'admins' });
    mails.length = 0;
  });
  afterAll(() => t.drop());

  test('with sign-ups closed, the personal link registers the guest, who keeps their place', async () => {
    const email = fresh('sam');
    const { p, token } = await withGuest(email);
    const slot = p.slots[0]?.id ?? '';
    expect((await answer(token, [slot])).status).toBe(200);
    await setInstance({ signUps: 'closed' });
    const res = await signUp(email, token);
    expect(res.status).toBe(200);
    const user = await userByEmail(email);
    // A poll link never proves an address: the organizer may have typed anyone's.
    expect(user?.emailVerified).toBe(false);
    const row = await repo.findParticipantById(t.db, guestRow(p).id);
    expect(row?.userId).toBe(user?.id ?? 'missing');
    const seen = await call('GET', `/polls/${p.id}`, undefined, res.cookie);
    expect(seen.status).toBe(200);
    const answers = seen.body.answers as { participantId: string; ranked: string[] }[];
    expect(answers.find((a) => a.participantId === guestRow(p).id)?.ranked).toEqual([slot]);
    expect((await app.request(`/api/guest/polls/${token}`)).status).toBe(404);
  });

  test('a personal link for another address is refused', async () => {
    const { token } = await withGuest(fresh('sam'));
    const other = fresh('other');
    const res = await signUp(other, token);
    expect([res.status, res.message]).toEqual([400, INVITE_OTHER_EMAIL]);
    expect(await userByEmail(other)).toBeUndefined();
  });

  test('with sign-ups closed, a plain user’s guest can’t register when only admins invite', async () => {
    const email = fresh('kim');
    const { token } = await withGuest(email, users.bob.cookie);
    await setInstance({ signUps: 'closed' });
    const res = await signUp(email, token);
    expect([res.status, res.message]).toEqual([400, INVITE_UNUSABLE]);
    expect(await userByEmail(email)).toBeUndefined();
  });

  /** Joins `p` from its share link (with `email` if given); the joiner's personal link token. */
  const joinByShareLink = async (p: Poll, name: string, email?: string): Promise<string> => {
    const url = String((await call('POST', `/polls/${p.id}/share-link`)).body.url);
    const join = url.split('/p/join/')[1] ?? '';
    const joined = await app.request(`/api/guest/join/${join}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.0.${++n}` },
      body: JSON.stringify({ name, ...(email && { email }) }),
    });
    return String(((await joined.json()) as Json).token);
  };

  test('a share-link guest registers with any address, which still needs confirming', async () => {
    const { p } = await withGuest(fresh('sam'));
    const token = await joinByShareLink(p, 'Lee');
    const lee = token.split('.')[0] ?? '';
    const email = fresh('lee');
    const other = await withGuest(email);
    const res = await signUp(email, token);
    expect(res.status).toBe(200);
    const user = await userByEmail(email);
    expect(user?.emailVerified).toBe(false);
    expect((await repo.findParticipantById(t.db, lee))?.userId).toBe(user?.id ?? 'missing');
    expect((await repo.findParticipantById(t.db, guestRow(other.p).id))?.userId).toBeNull();
  });

  test('registering claims only the link’s own place, not that address’s places in other polls', async () => {
    const email = fresh('sam');
    const first = await withGuest(email);
    const second = await withGuest(email);
    const res = await signUp(email, first.token);
    expect(res.status).toBe(200);
    expect((await repo.findParticipantById(t.db, guestRow(first.p).id))?.userId).not.toBeNull();
    expect((await repo.findParticipantById(t.db, guestRow(second.p).id))?.userId).toBeNull();
  });

  test('joining from a share link with someone else’s address proves nothing and claims nothing else', async () => {
    const victim = fresh('victim');
    const theirs = await withGuest(victim);
    const { p } = await withGuest(fresh('sam'));
    const token = await joinByShareLink(p, 'Mallory', victim);
    expect(token).toContain('.');
    const res = await signUp(victim, token);
    expect(res.status).toBe(200);
    expect((await userByEmail(victim))?.emailVerified).toBe(false);
    expect((await repo.findParticipantById(t.db, guestRow(theirs.p).id))?.userId).toBeNull();
  });

  test('a guest who ranked the final time of a finalized poll gets the event on registering', async () => {
    const email = fresh('sam');
    const { p, token } = await withGuest(email);
    const slotId = p.slots[0]?.id ?? '';
    expect((await answer(token, [slotId])).status).toBe(200);
    const cals = (await call('GET', '/calendars')).body as unknown as { id: string }[];
    expect((await call('POST', `/polls/${p.id}/finalize`, { slotId, calendarId: cals[0]?.id })).status).toBe(200);
    const res = await signUp(email, token);
    expect(res.status).toBe(200);
    const user = await userByEmail(email);
    const made = await t.db
      .select()
      .from(schema.pollEvents)
      .where(eq(schema.pollEvents.userId, user?.id ?? ''));
    expect(made.map((m) => [m.pollId, m.organizer])).toEqual([[p.id, false]]);
    const [event] = await t.db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, made[0]?.eventId ?? ''));
    const [calendar] = await t.db
      .select()
      .from(schema.calendars)
      .where(eq(schema.calendars.id, event?.calendarId ?? ''));
    expect([event?.summary, calendar?.name, calendar?.ownerUserId]).toEqual(['Book club', 'Personal', user?.id]);
  });

  test('the invite lookup describes a personal link, and hides a tampered or unusable one', async () => {
    const email = fresh('sam');
    const { token } = await withGuest(email);
    const kim = await withGuest(fresh('kim'), users.bob.cookie);
    const look = async (tok: string) => {
      const res = await app.request(`/api/invite-lookup?token=${encodeURIComponent(tok)}`);
      return { status: res.status, body: (await res.json()) as Json };
    };
    const ok = await look(token);
    expect([ok.status, ok.body.invitedBy, ok.body.email]).toEqual([200, 'ada', email]);
    expect(typeof ok.body.instanceName).toBe('string');
    expect((await look(`${token.slice(0, -2)}AA`)).status).toBe(404);
    expect((await look(kim.token)).status).toBe(200);
    await setInstance({ signUps: 'closed' });
    expect((await look(kim.token)).status).toBe(404);
    expect((await look(token)).status).toBe(200);
  });

  test('with sign-ups closed, no invite still means no account', async () => {
    await setInstance({ signUps: 'closed' });
    const res = await signUp(fresh('nobody'));
    expect([res.status, res.message]).toEqual([400, SIGN_UPS_CLOSED]);
  });
});
