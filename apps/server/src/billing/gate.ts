// The one place that decides what a person's plan allows. Billing off (self-hosted): everything.
import {
  type CountFeature,
  type FlagFeature,
  type Limits,
  limitsOf,
  PAID_LIMITS,
  PlanLimitError,
  type Tier,
} from '@homa/core';
import { type Executor, repo } from '@homa/db';

let billing = false;
/** Set once at start from HOMA_BILLING; tests flip it. */
export const setBilling = (on: boolean): void => {
  billing = on;
};
export const billingOn = (): boolean => billing;

export type Plan = { tier: Tier; source: 'own' | 'family' | null };

export async function tierOf(db: Executor, userId: string): Promise<Plan> {
  const own = await repo.listLive(db, [userId]);
  const ownerId = await repo.familyOwnerOf(db, userId);
  if (own.some((s) => s.tier === 'family')) return { tier: 'family', source: 'own' };
  if (ownerId && (await repo.listLive(db, [ownerId])).some((s) => s.tier === 'family'))
    return { tier: 'family', source: 'family' };
  if (own.length) return { tier: 'pro', source: 'own' };
  return { tier: 'free', source: null };
}

export async function limitsFor(db: Executor, userId: string): Promise<Limits> {
  return billing ? limitsOf((await tierOf(db, userId)).tier) : PAID_LIMITS;
}

export async function requireFeature(db: Executor, userId: string, feature: FlagFeature): Promise<void> {
  if (!(await limitsFor(db, userId))[feature]) throw new PlanLimitError(feature);
}

/** `current` is how many they have before adding one. */
export async function requireRoom(db: Executor, userId: string, feature: CountFeature, current: number): Promise<void> {
  const max = (await limitsFor(db, userId))[feature];
  if (max !== null && current >= max) throw new PlanLimitError(feature);
}

/** Connected accounts that count against the plan: calendar subscriptions (ICS) don't. */
export const accountCount = async (db: Executor, userId: string): Promise<number> =>
  (await repo.listConnections(db, userId)).filter((c) => c.provider !== 'ics').length;

/** For flows that answer with a redirect, not an error. */
export async function hasAccountRoom(db: Executor, userId: string): Promise<boolean> {
  const max = (await limitsFor(db, userId)).connections;
  return max === null || (await accountCount(db, userId)) < max;
}

/** The owner's connected accounts that are over the plan: they stop syncing and turn read-only. */
export async function pausedConnectionIds(db: Executor, userId: string): Promise<Set<string>> {
  if (!billing) return new Set();
  const accounts = (await repo.listConnections(db, userId)).filter((c) => c.provider !== 'ics');
  const active = await activeIds(db, userId, 'connections', accounts);
  return new Set(accounts.filter((c) => !active.has(c.id)).map((c) => c.id));
}

/** Of `rows` (oldest first), the ids that still work under the plan. */
export async function activeIds(
  db: Executor,
  userId: string,
  feature: CountFeature,
  rows: readonly { id: string }[],
): Promise<Set<string>> {
  const max = (await limitsFor(db, userId))[feature];
  return new Set(rows.slice(0, max ?? rows.length).map((r) => r.id));
}
