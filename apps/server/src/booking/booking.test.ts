// Booking pages (9c) on a throwaway database: usernames, booking types, the public routes (what
// they reveal, slots, booking, races), approval, cancel links, the expiry job and rate limits.
import { afterAll, afterEach, beforeAll, describe, expect, setSystemTime, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isUniqueViolation, repo, schema } from '@homa/db';
import { eq, isNull, sql } from 'drizzle-orm';
import { createEvent } from '@/calendar/events-service';
import { createApp } from '@/http';
import type { Mail, NotifySettings } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { cancel, expirePendingBookings } from './bookings-service';

type Json = Record<string, unknown>;

const ORIGIN = 'http://localhost:3000';
const SECRET = 'x'.repeat(32);
const TZ = 'Europe/London';
// A Monday morning in London (on UTC in January). Default hours are 09:00–18:00, Monday to Friday.
const NOW = new Date('2030-01-07T08:00:00Z');
const MON_10 = '2030-01-07T10:00:00.000Z';

describe.skipIf(!testDatabaseUrl)('booking (9c)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  const mails: Mail[] = [];
  const ada = { cookie: '', id: '', calendarId: '', username: '' };
  const bob = { cookie: '', id: '', calendarId: '' };
  let ip = 0;

  const request = (path: string, init: RequestInit = {}, from = `10.1.0.${++ip}`) =>
    app.request(path, { ...init, headers: { 'x-forwarded-for': from, ...init.headers } });
  const call = async (method: string, path: string, body?: unknown, as = ada.cookie) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Json & Json[] };
  };
  /** A guest's request: no cookie, and its own IP unless one is given. */
  const guest = async (method: string, path: string, body?: unknown, from?: string) => {
    const res = await request(
      `/api/public/booking${path}`,
      {
        method,
        headers: { 'content-type': 'application/json', 'accept-language': 'en' },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      from,
    );
    return { status: res.status, body: (await res.json()) as Json };
  };
  const signUp = async (email: string, name: string) => {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: 'correct horse battery', name }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const me = await app.request('/api/auth/get-session', { headers: { cookie } });
    const id = ((await me.json()) as { user: { id: string } }).user.id;
    const cals = await call('GET', '/calendars', undefined, cookie);
    return { cookie, id, calendarId: String(cals.body[0]?.id) };
  };
  const makeType = async (body: Json = {}) => {
    const res = await call('POST', '/booking-types', {
      title: 'Intro call',
      slug: `intro-${crypto.randomUUID().slice(0, 8)}`,
      durationMinutes: 30,
      calendarId: ada.calendarId,
      tz: TZ,
      minNoticeMinutes: 0,
      ...body,
    });
    expect(res.status).toBe(201);
    return res.body as unknown as Json & { id: string; slug: string };
  };
  const bookBody = (over: Json = {}): Json => ({
    start: MON_10,
    name: 'Sara',
    email: 'sara@example.com',
    note: 'About the garden',
    tz: 'Asia/Tehran',
    ...over,
  });
  const slotsOf = async (slug: string, date = '2030-01-07') => {
    const res = await guest('GET', `/${ada.username}/${slug}/slots?from=${date}&to=${date}&tz=${TZ}`);
    expect(res.status).toBe(200);
    const days = res.body.days as { date: string; slots: string[] }[];
    return days.flatMap((d) => d.slots);
  };
  const bookingRow = async (bookingTypeId: string) =>
    (await t.db.select().from(schema.bookings).where(eq(schema.bookings.bookingTypeId, bookingTypeId)))[0];
  const linkIn = (m: Mail | undefined, kind: string): string =>
    m?.text.match(new RegExp(`${ORIGIN}/b/${kind}/(\\S+)`))?.[0] ?? '';
  const mailTo = (to: string): Mail | undefined => mails.find((m) => m.to === to);

  beforeAll(async () => {
    setSystemTime(NOW);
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
    Object.assign(ada, await signUp('ada-booking@example.com', 'Ada Lovelace'));
    Object.assign(bob, await signUp('bob-booking@example.com', 'Bob'));
    ada.username = String((await call('GET', '/settings')).body.username);
  });
  afterEach(async () => {
    mails.length = 0;
    await t.db.delete(schema.bookingTypes);
    await t.db.delete(schema.events);
    await t.db.delete(schema.notifications);
  });
  afterAll(async () => {
    setSystemTime();
    await t.drop();
  });

  describe('usernames', () => {
    test('sign-up gives one from the name, numbered when taken', async () => {
      expect(ada.username).toBe('ada-lovelace');
      const twin = await signUp('ada2-booking@example.com', 'Ada Lovelace');
      expect((await call('GET', '/settings', undefined, twin.cookie)).body.username).toBe('ada-lovelace-2');
      // "Bob" is long enough on its own.
      expect((await call('GET', '/settings', undefined, bob.cookie)).body.username).toBe('bob');
    });

    test('Settings changes it; taken is a 409, reserved or malformed a 400', async () => {
      expect((await call('PATCH', '/settings', { username: 'bob' })).status).toBe(409);
      expect((await call('PATCH', '/settings', { username: 'cancel' })).status).toBe(400);
      expect((await call('PATCH', '/settings', { username: 'Ada!' })).status).toBe(400);
      expect((await call('PATCH', '/settings', { username: 'ada-l' })).body.username).toBe('ada-l');
      expect((await call('PATCH', '/settings', { username: ada.username })).status).toBe(200);
    });

    test('two people taking one free username at once: one 200, one 409, never a 500', async () => {
      const [one, two] = [
        await signUp('race-1-booking@example.com', 'Race One'),
        await signUp('race-2-booking@example.com', 'Race Two'),
      ];
      const statuses = await Promise.all(
        [one, two].map(async (u) => (await call('PATCH', '/settings', { username: 'raced-name' }, u.cookie)).status),
      );
      expect(statuses.sort()).toEqual([200, 409]);
      const clash = await t.db
        .update(schema.users)
        .set({ username: 'raced-name' })
        .where(eq(schema.users.id, bob.id))
        .catch((err: unknown) => err);
      expect(isUniqueViolation(clash)).toBe(true);
    });

    test('the migration backfills accounts without one, de-duplicated', async () => {
      const file = fileURLToPath(new URL('../../../../packages/db/drizzle/0033_booking.sql', import.meta.url));
      const backfill = readFileSync(file, 'utf8').match(/DO \$\$[\s\S]*?END \$\$;/)?.[0] ?? '';
      expect(backfill).not.toBe('');
      const ids = ['bf-1', 'bf-2', 'bf-3', 'bf-4'];
      await t.db.insert(schema.users).values([
        { id: 'bf-1', name: 'Ada Lovelace', email: 'bf1@example.com' },
        { id: 'bf-2', name: 'آدا', email: 'cancel@example.com' },
        { id: 'bf-3', name: 'x', email: 'y@example.com' },
        { id: 'bf-4', name: 'x', email: 'z@example.com' },
      ]);
      await t.db.execute(sql.raw(backfill));
      const rows = await t.db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(sql`${schema.users.id} in ('bf-1', 'bf-2', 'bf-3', 'bf-4')`);
      const byId = new Map(rows.map((r) => [r.id, r.username]));
      // ada-lovelace and ada-lovelace-2 are taken by sign-ups above; "cancel" is reserved.
      expect(ids.map((id) => byId.get(id))).toEqual(['ada-lovelace-3', 'cancel-2', 'user', 'user-2']);
      expect(await t.db.$count(schema.users, isNull(schema.users.username))).toBe(0);
      await t.db.delete(schema.users).where(sql`${schema.users.id} in ('bf-1', 'bf-2', 'bf-3', 'bf-4')`);
    });
  });

  describe('booking types', () => {
    test('own writable calendars only, and a slug once per person', async () => {
      const bad = await call('POST', '/booking-types', {
        title: 'X',
        slug: 'x',
        durationMinutes: 30,
        calendarId: bob.calendarId,
        tz: TZ,
      });
      expect(bad.status).toBe(400);
      const made = await makeType({ slug: 'chat' });
      expect(made.hours).toEqual({ from: 540, to: 1080, days: 62 });
      expect([made.minNoticeMinutes, made.maxDaysAhead, made.requiresApproval, made.enabled]).toEqual([
        0,
        30,
        false,
        true,
      ]);
      expect(
        (
          await call('POST', '/booking-types', {
            title: 'Y',
            slug: 'chat',
            durationMinutes: 30,
            calendarId: ada.calendarId,
            tz: TZ,
          })
        ).status,
      ).toBe(409);
      // Bob can use the same slug, but can't see or change Ada's type.
      expect((await call('PATCH', `/booking-types/${made.id}`, { title: 'Mine' }, bob.cookie)).status).toBe(404);
      expect((await call('GET', '/booking-types', undefined, bob.cookie)).body).toHaveLength(0);
      const patched = await call('PATCH', `/booking-types/${made.id}`, { title: 'Chat', bufferAfter: 10 });
      expect([patched.body.title, patched.body.bufferAfter, patched.body.minNoticeMinutes]).toEqual(['Chat', 10, 0]);
    });

    test('a booking type stores an optional location', async () => {
      const free = await makeType({ location: 'Room 4' });
      expect(free).toMatchObject({ location: 'Room 4', locationLat: null, locationLng: null });
      const picked = await makeType({
        slug: `pin-${crypto.randomUUID().slice(0, 8)}`,
        location: 'The library',
        locationLat: 51.5,
        locationLng: -0.12,
      });
      expect(picked).toMatchObject({ location: 'The library', locationLat: 51.5, locationLng: -0.12 });
      const page = await guest('GET', `/${ada.username}/${picked.slug}`);
      expect(page.body).toMatchObject({ location: 'The library', locationLat: 51.5, locationLng: -0.12 });
    });

    test('a type with upcoming bookings is not deleted (409) until they are cancelled', async () => {
      const type = await makeType();
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const row = await bookingRow(type.id);
      const refused = await call('DELETE', `/booking-types/${type.id}`);
      expect([refused.status, refused.body.error]).toEqual([409, 'Cancel its upcoming bookings first']);
      expect((await call('DELETE', `/booking-types/${type.id}`, undefined, bob.cookie)).status).toBe(404);
      await call('POST', `/bookings/${row?.id}/cancel`);
      expect((await call('DELETE', `/booking-types/${type.id}`)).status).toBe(204);
    });
  });

  describe('public routes', () => {
    test('the page shows only the title, description, length, owner name and approval', async () => {
      const type = await makeType({ description: 'A first chat' });
      const res = await guest('GET', `/${ada.username}/${type.slug}`);
      expect(res).toEqual({
        status: 200,
        body: {
          title: 'Intro call',
          description: 'A first chat',
          location: null,
          locationLat: null,
          locationLng: null,
          durationMinutes: 30,
          ownerName: 'Ada Lovelace',
          requiresApproval: false,
        },
      });
    });

    test('a turned-off or unknown type is a 404, and so are its slots and booking', async () => {
      const type = await makeType({ enabled: false });
      expect((await guest('GET', `/${ada.username}/${type.slug}`)).status).toBe(404);
      expect(
        (await guest('GET', `/${ada.username}/${type.slug}/slots?from=2030-01-07&to=2030-01-07&tz=${TZ}`)).status,
      ).toBe(404);
      expect((await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody())).status).toBe(404);
      expect((await guest('GET', `/nobody-here/${type.slug}`)).status).toBe(404);
    });

    test('slots leave out busy time with its buffers and days outside the hours', async () => {
      const type = await makeType({ bufferBefore: 15 });
      await createEvent(t.db, ada.id, {
        calendarId: ada.calendarId,
        summary: 'Private',
        description: null,
        location: null,
        start: new Date('2030-01-07T11:00:00Z'),
        end: new Date('2030-01-07T12:00:00Z'),
        allDay: false,
        tz: TZ,
        rrule: null,
      });
      const res = await guest('GET', `/${ada.username}/${type.slug}/slots?from=2030-01-05&to=2030-01-07&tz=${TZ}`);
      expect(JSON.stringify(res.body)).not.toContain('Private');
      const days = res.body.days as { date: string; slots: string[] }[];
      expect(days.map((d) => d.date)).toEqual(['2030-01-07']);
      const times = days[0]?.slots.map((s) => s.slice(11, 16));
      expect(times).toContain('10:30');
      for (const busy of ['10:45', '11:00', '11:30', '12:00']) expect(times).not.toContain(busy);
      expect(times).toContain('12:30');
    });

    test('slots are grouped in the guest’s zone, and a range over 42 days is a 400', async () => {
      const type = await makeType();
      const res = await guest(
        'GET',
        `/${ada.username}/${type.slug}/slots?from=2030-01-07&to=2030-01-07&tz=Asia/Tehran`,
      );
      const first = (res.body.days as { date: string; slots: string[] }[])[0];
      expect([res.body.tz, first?.date, first?.slots[0]]).toEqual([
        'Asia/Tehran',
        '2030-01-07',
        '2030-01-07T09:00:00.000Z',
      ]);
      expect(
        (await guest('GET', `/${ada.username}/${type.slug}/slots?from=2030-01-01&to=2030-03-01&tz=${TZ}`)).status,
      ).toBe(400);
      expect(
        (await guest('GET', `/${ada.username}/${type.slug}/slots?from=2030-01-07&to=2030-01-07&tz=Mars/Base`)).status,
      ).toBe(400);
    });

    test('booking makes the event, and emails both sides with an .ics; the guest’s has a cancel link', async () => {
      const type = await makeType();
      const res = await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      expect(res).toEqual({
        status: 201,
        body: { status: 'confirmed', start: MON_10, end: '2030-01-07T10:30:00.000Z' },
      });
      const row = await bookingRow(type.id);
      expect([row?.status, row?.guestEmail, row?.guestTz]).toEqual(['confirmed', 'sara@example.com', 'Asia/Tehran']);
      const [event] = await t.db
        .select()
        .from(schema.events)
        .where(eq(schema.events.id, String(row?.eventId)));
      expect(event?.summary).toBe('Intro call with Sara');
      expect(event?.description).toContain('sara@example.com');
      expect(event?.description).toContain('About the garden');
      const toGuest = mailTo('sara@example.com');
      expect(toGuest?.subject).toStartWith('Booked: Intro call with Ada Lovelace');
      expect(toGuest?.attachments?.[0]?.content).toContain('BEGIN:VEVENT');
      expect(linkIn(toGuest, 'cancel')).not.toBe('');
      expect(mailTo('ada-booking@example.com')?.subject).toStartWith('Sara booked Intro call');
      // The guest's own text goes to the owner only, never back out to the address the guest gave.
      expect(mailTo('ada-booking@example.com')?.text).toContain('About the garden');
      expect(`${toGuest?.text}${toGuest?.html}`).not.toContain('About the garden');
      expect(await slotsOf(type.slug)).not.toContain(MON_10);
      // The owner sees it listed, and was notified.
      const list = await call('GET', '/bookings');
      expect(list.body.map((b) => [b.guestName, b.status, b.typeTitle])).toEqual([['Sara', 'confirmed', 'Intro call']]);
      expect(await t.db.$count(schema.notifications, eq(schema.notifications.ownerUserId, ada.id))).toBe(1);
    });

    test('a time off the grid is a 400; bad input is a 400', async () => {
      const type = await makeType();
      const path = `/${ada.username}/${type.slug}/book`;
      expect((await guest('POST', path, bookBody({ start: '2030-01-07T10:10:00Z' }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ start: '2030-01-05T10:00:00Z' }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ start: '2030-01-07T07:00:00Z' }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ email: 'not-an-email' }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ name: '' }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ name: 'x'.repeat(101) }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ note: 'x'.repeat(1001) }))).status).toBe(400);
      expect((await guest('POST', path, bookBody({ tz: 'Nowhere/Land' }))).status).toBe(400);
      expect(await t.db.$count(schema.bookings)).toBe(0);
    });

    test('two guests racing for one time: one booking, one 409', async () => {
      const type = await makeType();
      const path = `/${ada.username}/${type.slug}/book`;
      const results = await Promise.all([
        guest('POST', path, bookBody({ email: 'one@example.com' })),
        guest('POST', path, bookBody({ email: 'two@example.com' })),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await t.db.$count(schema.bookings)).toBe(1);
      expect(await t.db.$count(schema.events, eq(schema.events.ownerUserId, ada.id))).toBe(1);
    });

    test('bookings are rate-limited per IP', async () => {
      const type = await makeType();
      const path = `/${ada.username}/${type.slug}/book`;
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++)
        statuses.push((await guest('POST', path, bookBody({ start: '2030-01-08T09:00:00Z' }), '10.9.9.9')).status);
      expect(statuses[0]).toBe(201);
      expect(statuses.at(-1)).toBe(429);
    });
  });

  describe('approval', () => {
    test('a pending booking holds the time, and the owner approves it from the email link', async () => {
      const type = await makeType({ requiresApproval: true });
      const res = await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      expect(res.body.status).toBe('pending');
      const row = await bookingRow(type.id);
      expect([row?.status, row?.eventId]).toEqual(['pending', null]);
      expect(mailTo('sara@example.com')?.subject).toStartWith('Requested: Intro call');
      // The slot is taken, and the owner sees a tentative hold.
      expect(await slotsOf(type.slug)).not.toContain(MON_10);
      const holds = await call('GET', '/holds?from=2030-01-07T00:00:00Z&to=2030-01-08T00:00:00Z');
      expect(holds.body.map((h) => [h.pollId, h.bookingId, h.start])).toEqual([[null, row?.id, MON_10]]);
      // Another guest can't take it meanwhile.
      expect(
        (await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody({ email: 'z@example.com' }))).status,
      ).toBe(409);

      const approve = linkIn(mailTo('ada-booking@example.com'), 'approve');
      expect(approve).not.toBe('');
      const page = await request(approve.replace(ORIGIN, ''));
      expect(page.status).toBe(200);
      expect(page.headers.get('referrer-policy')).toBe('no-referrer');
      expect(await page.text()).toContain('document.forms[0].submit()');
      expect((await bookingRow(type.id))?.status).toBe('pending');
      mails.length = 0;
      expect((await request(approve.replace(ORIGIN, ''), { method: 'POST' })).status).toBe(200);
      const after = await bookingRow(type.id);
      expect(after?.status).toBe('confirmed');
      expect(after?.eventId).not.toBeNull();
      expect(mailTo('sara@example.com')?.subject).toStartWith('Confirmed: Intro call');
      expect(mailTo('sara@example.com')?.attachments?.[0]?.content).toContain('BEGIN:VEVENT');
      // Answered: the link is used now.
      expect((await request(approve.replace(ORIGIN, ''), { method: 'POST' })).status).toBe(410);
      expect((await call('GET', '/holds?from=2030-01-07T00:00:00Z&to=2030-01-08T00:00:00Z')).body).toHaveLength(0);
    });

    test('the Decline link asks first: its page has a button and never submits itself', async () => {
      const type = await makeType({ requiresApproval: true });
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const decline = linkIn(mailTo('ada-booking@example.com'), 'decline').replace(ORIGIN, '');
      const page = await request(decline);
      const html = await page.text();
      expect(page.status).toBe(200);
      expect(html).toContain('<form method="post"><button type="submit">Decline Intro call with Sara</button>');
      expect(html).not.toContain('submit()');
      expect((await bookingRow(type.id))?.status).toBe('pending');
      expect((await request(decline, { method: 'POST' })).status).toBe(200);
      expect((await bookingRow(type.id))?.status).toBe('declined');
    });

    test('approving a time that filled meanwhile is a 409 and leaves the request pending', async () => {
      const type = await makeType({ requiresApproval: true });
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const row = await bookingRow(type.id);
      const approve = linkIn(mailTo('ada-booking@example.com'), 'approve').replace(ORIGIN, '');
      await createEvent(t.db, ada.id, {
        calendarId: ada.calendarId,
        summary: 'Dentist',
        description: null,
        location: null,
        start: new Date('2030-01-07T10:15:00Z'),
        end: new Date('2030-01-07T11:00:00Z'),
        allDay: false,
        tz: TZ,
        rrule: null,
      });
      mails.length = 0;
      const res = await call('POST', `/bookings/${row?.id}/approve`);
      expect(res.status).toBe(409);
      expect(String(res.body.error)).toStartWith('That time is no longer free');
      const page = await request(approve, { method: 'POST' });
      expect(page.status).toBe(409);
      expect(await page.text()).toContain('no longer free');
      expect((await bookingRow(type.id))?.status).toBe('pending');
      expect(mails).toHaveLength(0);
      expect((await call('POST', `/bookings/${row?.id}/decline`)).body.status).toBe('declined');
    });

    test('a cancel that read the booking before it was approved still deletes the new event', async () => {
      const type = await makeType({ requiresApproval: true });
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const row = await bookingRow(type.id);
      const stale = await repo.findBookingWithType(t.db, String(row?.id));
      if (!stale) throw new Error('booking not found');
      expect(stale.booking.eventId).toBeNull();
      expect((await call('POST', `/bookings/${row?.id}/approve`)).status).toBe(200);
      const eventId = String((await bookingRow(type.id))?.eventId);
      expect(await t.db.$count(schema.events, eq(schema.events.id, eventId))).toBe(1);
      expect((await cancel(t.db, stale, NOW, 'owner'))?.status).toBe('cancelled');
      expect(await t.db.$count(schema.events, eq(schema.events.id, eventId))).toBe(0);
    });

    test('declining frees the time and tells the guest; answering twice is a 409', async () => {
      const type = await makeType({ requiresApproval: true });
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const row = await bookingRow(type.id);
      mails.length = 0;
      expect((await call('POST', `/bookings/${row?.id}/decline`, undefined, bob.cookie)).status).toBe(404);
      const res = await call('POST', `/bookings/${row?.id}/decline`);
      expect(res.body.status).toBe('declined');
      expect(mailTo('sara@example.com')?.subject).toStartWith('Declined: Intro call');
      expect(await slotsOf(type.slug)).toContain(MON_10);
      expect((await call('POST', `/bookings/${row?.id}/approve`)).status).toBe(409);
    });

    test('the expiry job lapses requests after 48 hours, frees the time and tells the guest', async () => {
      const type = await makeType({ requiresApproval: true, maxDaysAhead: 30 });
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody({ start: '2030-01-10T10:00:00Z' }));
      const send = async (m: Mail): Promise<void> => {
        mails.push(m);
      };
      mails.length = 0;
      expect(
        await expirePendingBookings(t.db, { send, appUrl: ORIGIN }, new Date(NOW.getTime() + 47 * 3_600_000)),
      ).toEqual({ expired: 0 });
      expect(
        await expirePendingBookings(t.db, { send, appUrl: ORIGIN }, new Date(NOW.getTime() + 49 * 3_600_000)),
      ).toEqual({ expired: 1 });
      expect((await bookingRow(type.id))?.status).toBe('expired');
      const lapsed = mailTo('sara@example.com');
      expect(lapsed?.subject).toBe('Your request for Intro call lapsed');
      expect(lapsed?.text).toContain(`${ORIGIN}/b/${ada.username}/${type.slug}`);
      expect(await slotsOf(type.slug, '2030-01-10')).toContain('2030-01-10T10:00:00.000Z');
      // Running again changes nothing.
      expect(
        await expirePendingBookings(t.db, { send, appUrl: ORIGIN }, new Date(NOW.getTime() + 50 * 3_600_000)),
      ).toEqual({ expired: 0 });
    });
  });

  describe('cancelling', () => {
    test('the guest’s link asks first, then cancels once: the event goes and both are emailed', async () => {
      const type = await makeType();
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const link = linkIn(mailTo('sara@example.com'), 'cancel').replace(ORIGIN, '');
      const row = await bookingRow(type.id);
      const ask = await request(link);
      expect(ask.status).toBe(200);
      const html = await ask.text();
      expect(html).toContain('<form method="post">');
      expect(html).not.toContain('submit()');
      expect((await bookingRow(type.id))?.status).toBe('confirmed');
      mails.length = 0;
      expect((await request(link, { method: 'POST' })).status).toBe(200);
      expect((await bookingRow(type.id))?.status).toBe('cancelled');
      expect(await t.db.$count(schema.events, eq(schema.events.id, String(row?.eventId)))).toBe(0);
      expect(mails.map((m) => m.to).sort()).toEqual(['ada-booking@example.com', 'sara@example.com']);
      expect(await slotsOf(type.slug)).toContain(MON_10);
      expect((await request(link, { method: 'POST' })).status).toBe(410);
      expect((await request('/b/cancel/not-a-token')).status).toBe(404);
    });

    test('the owner cancels from Booking; the guest’s link then stops working', async () => {
      const type = await makeType();
      await guest('POST', `/${ada.username}/${type.slug}/book`, bookBody());
      const link = linkIn(mailTo('sara@example.com'), 'cancel').replace(ORIGIN, '');
      const row = await bookingRow(type.id);
      mails.length = 0;
      expect((await call('POST', `/bookings/${row?.id}/cancel`, undefined, bob.cookie)).status).toBe(404);
      expect((await call('POST', `/bookings/${row?.id}/cancel`)).body.status).toBe('cancelled');
      expect(mailTo('sara@example.com')?.subject).toStartWith('Cancelled: Intro call');
      expect(await t.db.$count(schema.events, eq(schema.events.ownerUserId, ada.id))).toBe(0);
      expect((await request(link, { method: 'POST' })).status).toBe(410);
      expect((await call('GET', '/bookings')).body).toHaveLength(0);
    });
  });
});
