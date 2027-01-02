// What the account's plan allows. With billing off, loading or failing, everything counts as
// allowed: the server is what decides.
import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type Billing, BillingSchema, type CountFeature, type FlagFeature } from '@/schemas';

export const billingKeys = { me: ['billing'] as const, family: ['billing', 'family'] as const };

/** `watch` refetches every 2 s, while waiting for a payment to arrive. */
export const useBilling = (watch = false): UseQueryResult<Billing> =>
  useQuery({
    queryKey: billingKeys.me,
    refetchInterval: watch ? 2_000 : false,
    queryFn: async (): Promise<Billing> => BillingSchema.parse(await unwrap(homaClient.GET('/billing'))),
    staleTime: 60_000,
  });

export function useAllowed(feature: FlagFeature): boolean {
  const { data } = useBilling();
  return !data?.enabled || data.limits[feature];
}

/** Whether `count` has used up the plan's allowance of `feature`. */
export function useAtLimit(feature: CountFeature, count: number): boolean {
  const limit = useLimit(feature);
  return limit !== null && count >= limit;
}

/** The most of `feature` this plan allows; null is no limit. */
export function useLimit(feature: CountFeature): number | null {
  const { data } = useBilling();
  return data?.enabled ? data.limits[feature] : null;
}
