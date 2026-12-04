// Deleting an account (phase 10): who may, what proves it's them, and what happens to the data that
// reaches other people (bookings, poll answers). The cascades themselves are the schema's job.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createApp } from '@/http';
import type { Mail } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import { LAST_ADMIN, PASSWORD_NEEDED } from './account-deletion';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

describe.skipIf(!testDatabaseUrl)('account deletion', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  const mails: Mail[] = [];

  beforeAll(async () => {
    t = await freshDb();
    const send = async (m: Mail): Promise<void> => void mails.push(m);
    const auth = testAuth(t.db, undefined, { sendMail: send, bookingMail: { send, appUrl: ORIGIN } });
    app = createApp({ db: t.db, auth });
  });
  afterAll(() => t.drop());

  const post = (path: string, body: unknown, cookie = '') =>
    app.request(`/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: JSON.stringify(body),
    });
  const signUp = async (email: string) => {
    const res = await post('/sign-up/email', { email, password: PASSWORD, name: email.split('@')[0] });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const [u] = await t.db.select().from(schema.users).where(eq(schema.users.email, email));
    return { cookie, id: u?.id ?? '' };
  };
  const message = async (res: Response) => ((await res.json()) as { message?: string }).message;

  test('the only admin cannot delete their account; others need their password', async () => {
    const ada = await signUp('ada@example.com');
    const bob = await signUp('bob@example.com');

    const lastAdmin = await post('/delete-user', { password: PASSWORD }, ada.cookie);
    expect(lastAdmin.status).toBe(400);
    expect(await message(lastAdmin)).toBe(LAST_ADMIN);

    const noPassword = await post('/delete-user', {}, bob.cookie);
    expect(noPassword.status).toBe(400);
    expect(await message(noPassword)).toBe(PASSWORD_NEEDED);
    expect((await post('/delete-user', { password: 'wrong password!' }, bob.cookie)).status).toBe(400);
    expect(await t.db.$count(schema.users, eq(schema.users.id, bob.id))).toBe(1);
  });

  test('deleting cancels upcoming bookings, keeps poll answers and emails a notice', async () => {
    const [ada] = await t.db.select().from(schema.users).where(eq(schema.users.email, 'ada@example.com'));
    const cara = await signUp('cara@example.com');
    const [cal] = await t.db.select().from(schema.calendars).where(eq(schema.calendars.ownerUserId, cara.id));
    const [type] = await t.db
      .insert(schema.bookingTypes)
      .values({
        userId: cara.id,
        calendarId: cal?.id ?? '',
        slug: 'intro',
        title: 'Intro call',
        durationMinutes: 30,
        hours: { from: 540, to: 1020, days: 31 },
        tz: 'UTC',
      })
      .returning();
    const start = new Date(Date.now() + 86_400_000);
    await t.db.insert(schema.bookings).values({
      bookingTypeId: type?.id ?? '',
      startAt: start,
      endAt: new Date(start.getTime() + 30 * 60_000),
      status: 'confirmed',
      guestName: 'Dee',
      guestEmail: 'dee@example.com',
      guestTz: 'UTC',
      cancelTokenHash: 'x',
    });
    const [poll] = await t.db
      .insert(schema.polls)
      .values({ organizerUserId: ada?.id ?? '', title: 'Dinner', tz: 'UTC', durationMinutes: 60 })
      .returning();
    const [place] = await t.db
      .insert(schema.pollParticipants)
      .values({ pollId: poll?.id ?? '', userId: cara.id })
      .returning();
    mails.length = 0;

    const res = await post('/delete-user', { password: PASSWORD }, cara.cookie);
    expect(res.status).toBe(200);

    expect(await t.db.$count(schema.users, eq(schema.users.id, cara.id))).toBe(0);
    expect(await t.db.$count(schema.calendars, eq(schema.calendars.ownerUserId, cara.id))).toBe(0);
    const [kept] = await t.db
      .select()
      .from(schema.pollParticipants)
      .where(eq(schema.pollParticipants.id, place?.id ?? ''));
    expect(kept).toMatchObject({ userId: null, guestName: null, guestEmail: null, linkVersion: 0 });
    expect(mails.map((m) => m.to).sort()).toEqual(['cara@example.com', 'dee@example.com']);
    expect(mails.find((m) => m.to === 'cara@example.com')?.subject).toBe('Your Homa account was deleted');
  });

  test("an admin deletes someone else's account through remove-user", async () => {
    const ada = await signUp('ada2@example.com');
    await t.db.update(schema.users).set({ role: 'admin' }).where(eq(schema.users.id, ada.id));
    const [bob] = await t.db.select().from(schema.users).where(eq(schema.users.email, 'bob@example.com'));
    mails.length = 0;
    const res = await post('/admin/remove-user', { userId: bob?.id }, ada.cookie);
    expect(res.status).toBe(200);
    expect(await t.db.$count(schema.users, eq(schema.users.id, bob?.id ?? ''))).toBe(0);
    expect(mails.map((m) => m.to)).toEqual(['bob@example.com']);
  });
});
