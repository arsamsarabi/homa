// Family seats: who may invite, who may take a seat, and that the plan follows membership.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { repo, schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createApp } from '@/http';
import type { Mail } from '@/reminders';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';
import * as family from './family';
import { setBilling, tierOf } from './gate';

const ORIGIN = 'http://localhost:3000';

describe.skipIf(!testDatabaseUrl)('family seats', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let n = 0;
  const sent: Mail[] = [];
  const mail = {
    send: async (m: Mail): Promise<void> => {
      sent.push(m);
    },
    appUrl: ORIGIN,
    language: 'en' as const,
  };

  const person = async (verified = true) => {
    const id = `fam-${++n}`;
    const email = `${id}@example.com`;
    await t.db.insert(schema.users).values({ id, name: id, email, emailVerified: verified });
    return { id, email };
  };
  const plan = (userId: string, tier: 'pro' | 'family', status: 'active' | 'ended' = 'active') =>
    repo.upsertSubscription(t.db, {
      userId,
      source: 'grant',
      externalId: userId,
      tier,
      status,
      occurredAt: new Date(),
    });
  const owner = async () => {
    const who = await person();
    await plan(who.id, 'family');
    return who;
  };
  /** Invites an address and returns the token in the email. */
  const invited = async (ownerId: string, email: string) => {
    await family.invite(t.db, ownerId, email, mail);
    return /token=([\w-]+)/.exec(sent.at(-1)?.text ?? '')?.[1] ?? '';
  };

  beforeAll(async () => {
    t = await freshDb();
    setBilling(true);
  });
  afterAll(async () => {
    setBilling(false);
    await t?.drop();
  });

  test('only a live Family owner invites, and there are four seats besides theirs', async () => {
    const pro = await person();
    await plan(pro.id, 'pro');
    await expect(family.invite(t.db, pro.id, 'a@example.com', mail)).rejects.toThrow('Family plan');
    const me = await owner();
    for (const who of ['a', 'b', 'c', 'd']) await invited(me.id, `${who}@example.com`);
    // Sending one again takes no new seat; a fifth person does.
    await invited(me.id, 'A@example.com');
    await expect(family.invite(t.db, me.id, 'e@example.com', mail)).rejects.toThrow('seats');
    const [first] = (await family.getFamily(t.db, me.id)).invites;
    await family.revoke(t.db, me.id, first?.id ?? '');
    await invited(me.id, 'e@example.com');
    await expect(family.invite(t.db, me.id, me.email, mail)).rejects.toThrow('already');
    await expect(family.invite(t.db, me.id, 'f@example.com', undefined)).rejects.toThrow('send email');
  });

  test('a link works once, for 7 days, for the proven address it was sent to', async () => {
    const me = await owner();
    const guest = await person();
    const token = await invited(me.id, guest.email);
    const other = await person();
    await expect(family.join(t.db, other.id, token)).rejects.toThrow('Not found');
    const late = new Date(Date.now() + 8 * 86_400_000);
    await expect(family.join(t.db, guest.id, token, late)).rejects.toThrow('Not found');
    const unproven = await person(false);
    const theirs = await invited(me.id, unproven.email);
    await expect(family.join(t.db, unproven.id, theirs)).rejects.toThrow('Not found');

    await family.join(t.db, guest.id, token);
    await expect(family.join(t.db, guest.id, token)).rejects.toThrow('Not found');
    expect(await tierOf(t.db, guest.id)).toMatchObject({ tier: 'family' });
    expect((await family.getFamily(t.db, guest.id)).owner?.email).toBe(me.email);
  });

  test('someone with a plan can’t take a seat', async () => {
    const me = await owner();
    const paid = await person();
    await plan(paid.id, 'pro');
    await expect(family.join(t.db, paid.id, await invited(me.id, paid.email))).rejects.toThrow('already have');
    const taken = await person();
    await family.join(t.db, taken.id, await invited(me.id, taken.email));
    const second = await owner();
    await expect(family.join(t.db, taken.id, await invited(second.id, taken.email))).rejects.toThrow('already have');
  });

  test('members are free once the owner’s plan ends, or once they are removed', async () => {
    const me = await owner();
    const [a, b, outsider] = [await person(), await person(), await person()];
    for (const who of [a, b]) await family.join(t.db, who.id, await invited(me.id, who.email));
    await expect(family.remove(t.db, outsider.id, a.id)).rejects.toThrow('Not found');
    await expect(family.remove(t.db, b.id, a.id)).rejects.toThrow('Not found');
    await family.remove(t.db, me.id, a.id);
    expect(await tierOf(t.db, a.id)).toMatchObject({ tier: 'free' });
    await plan(me.id, 'family', 'ended');
    expect(await tierOf(t.db, b.id)).toMatchObject({ tier: 'free' });
    expect(await t.db.select().from(schema.familyMembers).where(eq(schema.familyMembers.ownerId, me.id))).toHaveLength(
      1,
    );
    await family.remove(t.db, b.id, b.id);
  });

  test('the routes need a session', async () => {
    const app = createApp({ db: t.db, auth: testAuth(t.db) });
    for (const path of ['/api/billing/family', '/api/billing/family/join'])
      expect((await app.request(path, { method: path.endsWith('join') ? 'POST' : 'GET' })).status).toBe(401);
  });
});
