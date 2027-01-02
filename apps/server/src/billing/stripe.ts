// Stripe Managed Payments, the web's merchant of record. Plain fetch, no SDK. A webhook only says
// that something changed: the subscription is always read back, so event order doesn't matter.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConflictError, UnavailableError } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { z } from '@hono/zod-openapi';
import type { Config } from '@/config';
import { log } from '@/log';

export type PaidTier = 'pro' | 'family';
export type Interval = 'month' | 'year';

export type StripeSettings = {
  secretKey: string;
  webhookSecret: string;
  prices: Record<PaidTier, Record<Interval, string>>;
  /** HOMA_URL, where checkout and the portal send people back to. */
  appUrl: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
};

const API = 'https://api.stripe.com/v1';
/** Managed Payments needs 2025-03-31.basil or later. */
const API_VERSION = '2025-03-31.basil';
export const TRIAL_DAYS = 7;

export function stripeFrom(config: Config): StripeSettings | undefined {
  const secretKey = config.HOMA_STRIPE_SECRET_KEY;
  if (!secretKey) return undefined;
  // loadConfig has checked that the rest come with the key.
  return {
    secretKey,
    webhookSecret: config.HOMA_STRIPE_WEBHOOK_SECRET ?? '',
    prices: {
      pro: { month: config.HOMA_STRIPE_PRICE_PRO_MONTH ?? '', year: config.HOMA_STRIPE_PRICE_PRO_YEAR ?? '' },
      family: { month: config.HOMA_STRIPE_PRICE_FAMILY_MONTH ?? '', year: config.HOMA_STRIPE_PRICE_FAMILY_YEAR ?? '' },
    },
    appUrl: config.HOMA_URL.replace(/\/$/, ''),
    fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
  };
}

/** Stripe-Signature is `t=<unix>,v1=<hex>` (several v1 while a secret rolls), HMAC-SHA256 of `t.body`. */
export function validSignature(header: string, rawBody: string, secret: string, now = Date.now()): boolean {
  const parts = header.split(',').map((p) => p.split('='));
  const ts = parts.find(([k]) => k === 't')?.[1];
  // Written so that a `t` that isn't a number fails too.
  if (!ts || !(Math.abs(now / 1000 - Number(ts)) <= 300)) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex'));
  return parts.some(([k, v]) => {
    const got = Buffer.from(v ?? '');
    return k === 'v1' && got.length === want.length && timingSafeEqual(got, want);
  });
}

async function call(
  s: StripeSettings,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  params?: Record<string, string>,
): Promise<unknown> {
  const res = await s.fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${s.secretKey}`,
      'stripe-version': API_VERSION,
      ...(params && { 'content-type': 'application/x-www-form-urlencoded' }),
    },
    body: params && new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 402) throw new ConflictError('The payment didn’t go through. Check your card and try again.');
  if (!res.ok) {
    log.warn('a Stripe call failed', { method, path, status: res.status });
    throw new UnavailableError('Payments can’t be reached right now');
  }
  return res.json();
}

const Url = z.object({ url: z.string() });
const Subscription = z.object({
  id: z.string(),
  status: z.string(),
  customer: z.string(),
  metadata: z.record(z.string(), z.string()),
  cancel_at_period_end: z.boolean(),
  cancel_at: z.number().nullable(),
  items: z.object({
    data: z
      .array(
        z.object({
          id: z.string(),
          price: z.object({ id: z.string() }),
          current_period_start: z.number(),
          current_period_end: z.number(),
        }),
      )
      .min(1),
  }),
});

const read = async (s: StripeSettings, id: string): Promise<z.infer<typeof Subscription>> =>
  Subscription.parse(await call(s, 'GET', `/subscriptions/${encodeURIComponent(id)}`));

const STATUS: Record<string, 'active' | 'past_due' | 'ended'> = {
  active: 'active',
  trialing: 'active',
  past_due: 'past_due',
  canceled: 'ended',
  unpaid: 'ended',
  paused: 'ended',
};

const tierOfPrice = (s: StripeSettings, price: string): PaidTier | undefined =>
  (['pro', 'family'] as const).find((t) => Object.values(s.prices[t]).includes(price));

/** Replaces what we know about one subscription with Stripe's answer. */
export async function sync(db: Db, s: StripeSettings, id: string): Promise<void> {
  // Taken before the read, so a slower, older read never overwrites a newer one.
  const at = new Date();
  const sub = await read(s, id);
  const status = STATUS[sub.status];
  const item = sub.items.data[0];
  if (!status || !item) {
    // `incomplete`: never paid for. A row would cost the account its trial, so only end one we have.
    if (sub.status === 'incomplete_expired') await repo.endSubscription(db, 'stripe', id, at);
    return;
  }
  const userId = sub.metadata.homa_user_id ?? (await repo.findSubscription(db, 'stripe', id))?.userId;
  const tier = tierOfPrice(s, item.price.id);
  if (!userId || !(await repo.findBillingUser(db, userId)) || !tier) {
    log.warn('a Stripe subscription matches no account or price', { subscriptionId: id, price: item.price.id });
    return;
  }
  await repo.upsertSubscription(db, {
    userId,
    source: 'stripe',
    externalId: id,
    customerId: sub.customer,
    tier,
    status,
    trial: sub.status === 'trialing',
    // Past due, the current period is the unpaid one: paid-through is where it began.
    currentPeriodEnd: new Date((status === 'past_due' ? item.current_period_start : item.current_period_end) * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at !== null,
    occurredAt: at,
  });
}

const Event = z.object({
  type: z.string(),
  data: z.object({ object: z.object({ id: z.string(), subscription: z.string().nullish() }) }),
});

/** A verified webhook body: reads back the subscription it is about, if any. */
export async function handleEvent(db: Db, s: StripeSettings, body: string): Promise<void> {
  const { type, data } = Event.parse(JSON.parse(body));
  const id = type.startsWith('customer.subscription.')
    ? data.object.id
    : type === 'checkout.session.completed'
      ? data.object.subscription
      : undefined;
  if (id) await sync(db, s, id);
}

/** A hosted checkout page for a new subscription. */
export async function checkout(
  s: StripeSettings,
  v: { userId: string; email: string; customerId?: string; tier: PaidTier; interval: Interval; trial: boolean },
): Promise<string> {
  return Url.parse(
    await call(s, 'POST', '/checkout/sessions', {
      mode: 'subscription',
      'managed_payments[enabled]': 'true',
      'line_items[0][price]': s.prices[v.tier][v.interval],
      'line_items[0][quantity]': '1',
      client_reference_id: v.userId,
      'subscription_data[metadata][homa_user_id]': v.userId,
      ...(v.trial && {
        'subscription_data[trial_period_days]': String(TRIAL_DAYS),
        payment_method_collection: 'always',
      }),
      ...(v.customerId ? { customer: v.customerId } : { customer_email: v.email }),
      success_url: `${s.appUrl}/settings?billing=done`,
      cancel_url: `${s.appUrl}/settings`,
    }),
  ).url;
}

export async function portal(s: StripeSettings, customerId: string): Promise<string> {
  return Url.parse(
    await call(s, 'POST', '/billing_portal/sessions', { customer: customerId, return_url: `${s.appUrl}/settings` }),
  ).url;
}

/** Moves a subscription to another price, charging or crediting the difference at once. */
export async function change(db: Db, s: StripeSettings, id: string, tier: PaidTier, interval: Interval): Promise<void> {
  const sub = await read(s, id);
  await call(s, 'POST', `/subscriptions/${encodeURIComponent(id)}`, {
    'items[0][id]': sub.items.data[0]?.id ?? '',
    'items[0][price]': s.prices[tier][interval],
    proration_behavior: 'always_invoice',
    // A refused card leaves the plan as it was.
    payment_behavior: 'error_if_incomplete',
    // Family has no trial.
    ...(sub.status === 'trialing' && tier === 'family' && { trial_end: 'now' }),
  });
  await sync(db, s, id);
}

/** Cancels now. Already cancelled counts as done, whatever Stripe answers to the second cancel. */
export async function cancel(s: StripeSettings, id: string): Promise<void> {
  try {
    await call(s, 'DELETE', `/subscriptions/${encodeURIComponent(id)}`);
  } catch (err) {
    if ((await read(s, id)).status !== 'canceled') throw err;
  }
}
