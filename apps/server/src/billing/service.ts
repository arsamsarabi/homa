// What the signed-in person's plan is, and starting or changing one on the web.
import { ConflictError, type Limits, limitsOf, NotFoundError, type Tier, UnavailableError } from '@homa/core';
import { type Db, repo } from '@homa/db';
import { APIError } from 'better-auth/api';
import { errorFields, log } from '@/log';
import { billingOn, tierOf } from './gate';
import type { BillingSettings } from './settings';
import * as stripe from './stripe';

const webOf = (s: BillingSettings | undefined): stripe.StripeSettings => {
  if (!s?.stripe) throw new UnavailableError('This Homa doesn’t take payments on the web');
  return s.stripe;
};

/** A web subscription that can still charge. */
const retrying = (r: repo.SubscriptionRow): boolean => r.source === 'stripe' && r.status !== 'ended';

export type Overview = {
  enabled: boolean;
  tier: Tier;
  limits: Limits;
  subscription: {
    provider: repo.SubscriptionRow['source'];
    tier: stripe.PaidTier;
    periodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pastDue: boolean;
    trial: boolean;
  } | null;
  family: 'owner' | 'member' | null;
  trialEligible: boolean;
  web: boolean;
};

export async function overview(db: Db, s: BillingSettings | undefined, userId: string): Promise<Overview> {
  const { tier } = await tierOf(db, userId);
  const live = await repo.listLive(db, [userId]);
  const rows = await repo.listSubscriptions(db, userId);
  const current = live.find((r) => r.tier === 'family') ?? live[0];
  // One past its grace no longer gives the plan, but is shown so its card can be fixed.
  const row = current ?? rows.find(retrying);
  const owner = await repo.familyOwnerOf(db, userId);
  return {
    enabled: billingOn(),
    tier,
    limits: limitsOf(tier),
    subscription: row
      ? {
          provider: row.source,
          tier: row.tier,
          periodEnd: row.currentPeriodEnd?.toISOString() ?? null,
          cancelAtPeriodEnd: row.cancelAtPeriodEnd,
          pastDue: row.status === 'past_due' || !current,
          trial: row.trial,
        }
      : null,
    family: owner ? ('member' as const) : current?.tier === 'family' ? ('owner' as const) : null,
    trialEligible: rows.length === 0,
    web: Boolean(s?.stripe),
  };
}

export async function startCheckout(
  db: Db,
  s: BillingSettings | undefined,
  userId: string,
  tier: stripe.PaidTier,
  interval: stripe.Interval,
): Promise<{ url: string }> {
  const web = webOf(s);
  const rows = await repo.listSubscriptions(db, userId);
  // A lapsed web subscription Stripe is still retrying counts: a second one would charge twice.
  if (rows.some(retrying) || (await repo.listLive(db, [userId])).length || (await repo.familyOwnerOf(db, userId)))
    throw new ConflictError('You already have a subscription. Change or fix it from your billing page.');
  const user = await repo.findBillingUser(db, userId);
  if (!user) throw new NotFoundError();
  const url = await stripe.checkout(web, {
    userId,
    email: user.email,
    customerId: rows.find((r) => r.source === 'stripe' && r.customerId)?.customerId ?? undefined,
    tier,
    interval,
    // One trial per account, and only for Pro.
    trial: tier === 'pro' && rows.length === 0,
  });
  return { url };
}

export async function openPortal(db: Db, s: BillingSettings | undefined, userId: string): Promise<{ url: string }> {
  const web = webOf(s);
  const row = (await repo.listSubscriptions(db, userId)).find((r) => r.source === 'stripe' && r.customerId);
  if (!row?.customerId) throw new NotFoundError();
  return { url: await stripe.portal(web, row.customerId) };
}

export async function changePlan(
  db: Db,
  s: BillingSettings | undefined,
  userId: string,
  tier: stripe.PaidTier,
  interval: stripe.Interval,
): Promise<void> {
  const web = webOf(s);
  const row = (await repo.listLive(db, [userId])).find((r) => r.source === 'stripe');
  if (!row) throw new NotFoundError();
  await stripe.change(db, web, row.externalId, tier, interval);
}

/**
 * Before an account goes, stops every web subscription that could still charge it (not only live
 * ones: Stripe may still be retrying a lapsed one). If Stripe can't, the deletion fails.
 */
export async function cancelWebSubscriptions(db: Db, s: BillingSettings | undefined, userId: string): Promise<void> {
  if (!s?.stripe) return;
  for (const row of await repo.listSubscriptions(db, userId)) {
    if (row.source !== 'stripe' || row.status === 'ended') continue;
    try {
      await stripe.cancel(s.stripe, row.externalId);
    } catch (err) {
      log.warn('cancelling a subscription before deletion failed', { userId, ...errorFields(err) });
      throw new APIError('BAD_REQUEST', {
        message: 'Your subscription couldn’t be cancelled, so the account wasn’t deleted. Try again shortly.',
      });
    }
    await repo.endSubscription(db, 'stripe', row.externalId, new Date());
  }
}
