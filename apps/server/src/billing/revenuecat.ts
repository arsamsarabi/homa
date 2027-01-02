// RevenueCat, in front of the App Store and Google Play. Its webhook only says who to look at: what
// they own is always read back.
import { timingSafeEqual } from 'node:crypto';
import { UnavailableError } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { z } from '@hono/zod-openapi';
import type { Config } from '@/config';

export type RevenueCatSettings = {
  secretKey: string;
  webhookAuth: string;
  /** User ids whose sandbox purchases count (testers, App Review). */
  sandboxUsers: Set<string>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
};

export function revenueCatFrom(config: Config): RevenueCatSettings | undefined {
  const secretKey = config.HOMA_REVENUECAT_SECRET_KEY;
  if (!secretKey) return undefined;
  return {
    secretKey,
    webhookAuth: config.HOMA_REVENUECAT_WEBHOOK_AUTH ?? '',
    sandboxUsers: new Set(
      (config.HOMA_REVENUECAT_SANDBOX_USERS ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
    fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
  };
}

export function validAuth(header: string, expected: string): boolean {
  const got = Buffer.from(header);
  const want = Buffer.from(expected);
  return want.length > 0 && got.length === want.length && timingSafeEqual(got, want);
}

const Subscriber = z.object({
  subscriber: z.object({
    entitlements: z.record(
      z.string(),
      z.object({ expires_date: z.string().nullable(), product_identifier: z.string() }),
    ),
    subscriptions: z.record(
      z.string(),
      z.object({
        store: z.string(),
        is_sandbox: z.boolean(),
        period_type: z.string().nullish(),
        billing_issues_detected_at: z.string().nullish(),
        unsubscribe_detected_at: z.string().nullish(),
      }),
    ),
  }),
});

/** Replaces what we know about a person's store subscriptions with RevenueCat's answer. */
export async function pull(db: Db, s: RevenueCatSettings, userId: string): Promise<void> {
  const now = new Date();
  const res = await s.fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { authorization: `Bearer ${s.secretKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new UnavailableError('The app store records can’t be read right now');
  const { subscriber } = Subscriber.parse(await res.json());
  for (const tier of ['pro', 'family'] as const) {
    const externalId = `${userId}:${tier}`;
    const ent = subscriber.entitlements[tier];
    const sub = ent && subscriber.subscriptions[ent.product_identifier];
    const store = sub?.store === 'app_store' || sub?.store === 'play_store';
    // No purchase: end an existing row, never create one (a row costs the account its web trial).
    if (!ent || !sub || !store || (sub.is_sandbox && !s.sandboxUsers.has(userId))) {
      await repo.endSubscription(db, 'revenuecat', externalId, now);
      continue;
    }
    await repo.upsertSubscription(db, {
      userId,
      source: 'revenuecat',
      externalId,
      tier,
      status: sub.billing_issues_detected_at ? 'past_due' : 'active',
      trial: sub.period_type === 'trial',
      currentPeriodEnd: ent.expires_date ? new Date(ent.expires_date) : null,
      cancelAtPeriodEnd: Boolean(sub.unsubscribe_detected_at),
      occurredAt: now,
    });
  }
}

const Webhook = z.object({
  event: z.object({
    app_user_id: z.string().nullish(),
    original_app_user_id: z.string().nullish(),
    aliases: z.array(z.string()).nullish(),
    transferred_from: z.array(z.string()).nullish(),
    transferred_to: z.array(z.string()).nullish(),
  }),
});

/** Every Homa account a webhook mentions is read again. */
export async function handleEvent(db: Db, s: RevenueCatSettings, body: string): Promise<void> {
  const { event: e } = Webhook.parse(JSON.parse(body));
  const ids = [
    e.app_user_id,
    e.original_app_user_id,
    ...(e.aliases ?? []),
    ...(e.transferred_from ?? []),
    ...(e.transferred_to ?? []),
  ];
  for (const id of new Set(ids)) if (id && (await repo.findBillingUser(db, id))) await pull(db, s, id);
}
