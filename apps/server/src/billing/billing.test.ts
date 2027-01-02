// Payments against fake Stripe and RevenueCat: what a webhook stores, who gets a trial, and that an
// account can't be deleted while its subscription would keep charging.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { repo, schema } from '@homa/db';
import { eq } from 'drizzle-orm';
import { createAuth } from '@/auth';
import { createApp } from '@/http';
import { freshDb, OPEN_SETUP_GATE, testDatabaseUrl } from '@/testing';
import type { BillingSettings } from './settings';
import { validSignature } from './stripe';

const ORIGIN = 'http://localhost:3000';
type Json = Record<string, unknown>;
const now = (): number => Math.floor(Date.now() / 1000);
const sign = (body: string, secret = 'whsec', t = now()): string =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('Stripe signature', () => {
  test('accepts a fresh signed body, also beside an older secret; refuses anything else', () => {
    expect(validSignature(sign('{}'), '{}', 'whsec')).toBe(true);
    expect(validSignature(`${sign('{}')},v1=00`, '{}', 'whsec')).toBe(true);
    expect(validSignature(sign('{}'), '{ }', 'whsec')).toBe(false);
    expect(validSignature(sign('{}', 'other'), '{}', 'whsec')).toBe(false);
    expect(validSignature(sign('{}', 'whsec', now() - 600), '{}', 'whsec')).toBe(false);
    expect(validSignature('t=abc,v1=00', '{}', 'whsec')).toBe(false);
    expect(validSignature('', '{}', 'whsec')).toBe(false);
  });
});

describe.skipIf(!testDatabaseUrl)('payments', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let n = 0;

  // The fake providers: what they hold, and what was asked of them.
  const subs = new Map<string, Json>();
  const stores = new Map<string, Json>();
  let calls: { method: string; url: string; form: Record<string, string> }[] = [];
  let stripeDown = false;
  const answer = (body: unknown, status = 200): Response => Response.json(body, { status });
  const billing: BillingSettings = {
    stripe: {
      secretKey: 'sk',
      webhookSecret: 'whsec',
      prices: { pro: { month: 'pm', year: 'py' }, family: { month: 'fm', year: 'fy' } },
      appUrl: ORIGIN,
      fetch: async (url, init) => {
        const path = new URL(url).pathname.replace('/v1', '');
        const form = Object.fromEntries(new URLSearchParams(String(init.body ?? '')));
        calls.push({ method: String(init.method), url: path, form });
        if (stripeDown) return answer({}, 500);
        if (path === '/checkout/sessions') return answer({ url: 'https://pay/checkout' });
        if (path === '/billing_portal/sessions') return answer({ url: 'https://pay/portal' });
        const sub = subs.get(path.split('/').at(-1) ?? '');
        if (!sub) return answer({}, 404);
        if (init.method === 'DELETE') sub.status = 'canceled';
        return answer(sub);
      },
    },
    revenuecat: {
      secretKey: 'rc',
      webhookAuth: 'let-me-in',
      sandboxUsers: new Set(),
      fetch: async (url) => {
        const id = decodeURIComponent(url.split('/').at(-1) ?? '');
        return answer({ subscriber: stores.get(id) ?? { entitlements: {}, subscriptions: {} } });
      },
    },
  };

  const start = 1_900_000_000;
  const end = 1_902_000_000;
  const subscription = (id: string, userId: string, over: Json = {}, price = 'pm'): string => {
    subs.set(id, {
      id,
      status: 'active',
      customer: `cus_${id}`,
      metadata: { homa_user_id: userId },
      cancel_at_period_end: false,
      cancel_at: null,
      items: { data: [{ id: 'si', price: { id: price }, current_period_start: start, current_period_end: end }] },
      ...over,
    });
    return id;
  };

  const send = async (path: string, headers: Record<string, string>, body?: string, method = 'POST') => {
    const res = await app.request(path, { method, headers, body });
    const text = await res.text();
    const json = res.headers.get('content-type')?.includes('json');
    return { status: res.status, headers: res.headers, body: (json && text ? JSON.parse(text) : {}) as Json };
  };
  const post = (path: string, cookie: string, body: unknown = {}) =>
    send(path, { 'content-type': 'application/json', origin: ORIGIN, cookie }, JSON.stringify(body));
  const webhook = (object: Json, type = 'customer.subscription.updated') => {
    const body = JSON.stringify({ type, data: { object } });
    return send('/api/billing/webhooks/stripe', { 'stripe-signature': sign(body) }, body);
  };
  const account = async () => {
    const email = `pay-${++n}@example.com`;
    const res = await post('/api/auth/sign-up/email', '', { email, password: 'correct horse battery', name: 'x' });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const [user] = await t.db.select().from(schema.users).where(eq(schema.users.email, email));
    return { id: user?.id ?? '', cookie, email };
  };
  const rows = (userId: string) => repo.listSubscriptions(t.db, userId);
  const exists = async (id: string) => (await repo.findBillingUser(t.db, id)) !== undefined;

  beforeAll(async () => {
    t = await freshDb();
    const auth = createAuth(t.db, {
      secret: 'x'.repeat(32),
      baseURL: ORIGIN,
      setupGate: OPEN_SETUP_GATE,
      passkey: { rpID: 'localhost', rpName: 'Homa', origin: ORIGIN },
      billing,
    });
    app = createApp({ db: t.db, auth, billing });
  });
  beforeEach(() => {
    calls = [];
    stripeDown = false;
  });
  afterAll(() => t?.drop());

  test('a Stripe webhook stores what Stripe says now, not what the event says', async () => {
    const me = await account();
    const id = subscription('sub_a', me.id);
    // A late "deleted" event for a subscription that is active again changes nothing.
    expect((await webhook({ id }, 'customer.subscription.deleted')).status).toBe(204);
    expect((await webhook({ id: 'cs', subscription: id }, 'checkout.session.completed')).status).toBe(204);
    expect(await rows(me.id)).toMatchObject([
      { tier: 'pro', status: 'active', trial: false, currentPeriodEnd: new Date(end * 1000), customerId: 'cus_sub_a' },
    ]);
    // Past due, the paid-through date is where the unpaid period began.
    subscription(id, me.id, { status: 'past_due', cancel_at: end });
    await webhook({ id });
    expect(await rows(me.id)).toMatchObject([
      { status: 'past_due', currentPeriodEnd: new Date(start * 1000), cancelAtPeriodEnd: true },
    ]);
  });

  test('a never-paid or unknown-price subscription costs nobody their trial', async () => {
    const me = await account();
    await webhook({ id: subscription('sub_b', me.id, { status: 'incomplete' }) });
    await webhook({ id: subscription('sub_c', me.id, {}, 'price_of_something_else') });
    expect(await rows(me.id)).toEqual([]);
  });

  test('a webhook without a good signature is refused', async () => {
    const body = JSON.stringify({ type: 'customer.subscription.updated', data: { object: { id: 'sub_a' } } });
    const res = await send('/api/billing/webhooks/stripe', { 'stripe-signature': sign(body, 'wrong') }, body);
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  test('only a first Pro subscription gets the trial; someone with a plan can’t buy another', async () => {
    const me = await account();
    const buy = async (tier: string) => {
      calls = [];
      const res = await post('/api/billing/checkout', me.cookie, { tier, interval: 'month' });
      return { status: res.status, url: res.body.url, form: calls[0]?.form ?? {} };
    };
    const first = await buy('pro');
    expect(first.url).toBe('https://pay/checkout');
    expect(first.form).toMatchObject({
      'managed_payments[enabled]': 'true',
      'line_items[0][price]': 'pm',
      'subscription_data[trial_period_days]': '7',
      'subscription_data[metadata][homa_user_id]': me.id,
      customer_email: me.email,
    });
    expect((await buy('family')).form['subscription_data[trial_period_days]']).toBeUndefined();

    const id = subscription('sub_d', me.id);
    await webhook({ id });
    expect((await buy('pro')).status).toBe(409);
    subscription(id, me.id, { status: 'canceled' });
    await webhook({ id });
    const again = await buy('pro');
    expect(again.status).toBe(200);
    expect(again.form['subscription_data[trial_period_days]']).toBeUndefined();
    expect(again.form.customer).toBe('cus_sub_d');
  });

  test('moving a trial to Family ends the trial; the portal opens for a customer', async () => {
    const me = await account();
    expect((await post('/api/billing/portal', me.cookie)).status).toBe(404);
    const id = subscription('sub_e', me.id, { status: 'trialing' });
    await webhook({ id });
    calls = [];
    expect((await post('/api/billing/change', me.cookie, { tier: 'family', interval: 'year' })).status).toBe(204);
    expect(calls.find((c) => c.method === 'POST')?.form).toMatchObject({
      'items[0][price]': 'fy',
      proration_behavior: 'always_invoice',
      trial_end: 'now',
    });
    expect((await post('/api/billing/portal', me.cookie)).body.url).toBe('https://pay/portal');
  });

  test('a lapsed card still being retried blocks a second subscription', async () => {
    const me = await account();
    const lapsed = { id: 'si', price: { id: 'pm' }, current_period_start: 1_700_000_000, current_period_end: end };
    await webhook({ id: subscription('sub_h', me.id, { status: 'past_due', items: { data: [lapsed] } }) });
    expect((await post('/api/billing/checkout', me.cookie, { tier: 'pro', interval: 'month' })).status).toBe(409);
    const seen = await send('/api/billing', { cookie: me.cookie }, undefined, 'GET');
    expect(seen.body).toMatchObject({ tier: 'free', subscription: { pastDue: true }, trialEligible: false });
  });

  test('deleting an account cancels its subscription first, and stops if that fails', async () => {
    const me = await account();
    const id = subscription('sub_f', me.id);
    await webhook({ id });
    const remove = (password: string) => post('/api/auth/delete-user', me.cookie, { password });

    calls = [];
    expect((await remove('not my password')).status).not.toBe(200);
    expect(calls).toEqual([]);

    stripeDown = true;
    expect((await remove('correct horse battery')).status).toBe(400);
    expect(await exists(me.id)).toBe(true);

    stripeDown = false;
    expect((await remove('correct horse battery')).status).toBe(200);
    expect(calls.some((c) => c.method === 'DELETE' && c.url === `/subscriptions/${id}`)).toBe(true);
    expect(await exists(me.id)).toBe(false);
  });

  test('only an admin’s removal of someone cancels their subscription', async () => {
    const [victim, other] = [await account(), await account()];
    await webhook({ id: subscription('sub_g', victim.id) });
    calls = [];
    const remove = () => post('/api/auth/admin/remove-user', other.cookie, { userId: victim.id });
    expect((await remove()).status).toBe(403);
    expect(calls).toEqual([]);
    await t.db.update(schema.users).set({ role: 'admin' }).where(eq(schema.users.id, other.id));
    expect((await remove()).status).toBe(200);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  test('store purchases are read back from RevenueCat, and none means no row', async () => {
    const [me, other] = [await account(), await account()];
    const refresh = () => post('/api/billing/refresh', me.cookie);
    expect((await refresh()).status).toBe(204);
    expect(await rows(me.id)).toEqual([]);

    const bought = (sandbox: boolean, expires: string): Json => ({
      entitlements: { pro: { expires_date: expires, product_identifier: 'homa_pro' } },
      subscriptions: { homa_pro: { store: 'app_store', is_sandbox: sandbox, period_type: 'trial' } },
    });
    stores.set(me.id, bought(true, '2099-01-01T00:00:00Z'));
    await refresh();
    expect(await rows(me.id)).toEqual([]);
    billing.revenuecat?.sandboxUsers.add(me.id);
    await refresh();
    expect(await rows(me.id)).toMatchObject([{ source: 'revenuecat', tier: 'pro', status: 'active', trial: true }]);

    // Moved to another account: both are read again.
    stores.delete(me.id);
    stores.set(other.id, bought(false, '2099-01-01T00:00:00Z'));
    const body = JSON.stringify({ event: { transferred_from: [me.id], transferred_to: [other.id, 'nobody'] } });
    const hook = (auth: string) => send('/api/billing/webhooks/revenuecat', { authorization: auth }, body);
    expect((await hook('wrong')).status).toBe(401);
    expect((await hook('let-me-in')).status).toBe(204);
    expect(await rows(me.id)).toMatchObject([{ status: 'ended' }]);
    expect(await rows(other.id)).toMatchObject([{ status: 'active' }]);
  });

  test('the overview says what you have, and API keys can’t reach billing', async () => {
    const me = await account();
    const get = (headers: Record<string, string>) => send('/api/billing', headers, undefined, 'GET');
    expect((await get({ cookie: me.cookie })).body).toMatchObject({
      subscription: null,
      trialEligible: true,
      web: true,
    });
    const key = await post('/api/api-keys', me.cookie, { name: 'k', scopes: ['read'], expiresInDays: null });
    expect((await get({ authorization: `Bearer ${key.body.key}` })).status).toBe(403);
  });
});
