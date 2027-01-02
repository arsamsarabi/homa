// Buying, changing and managing the plan, and the family's seats.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type BillingInterval, BillingLinkSchema, type Family, FamilySchema, type PaidTier } from '@/schemas';
import { billingKeys } from './useBilling';

export type PlanChoice = { tier: PaidTier; interval: BillingInterval };

/** Where the browser goes for Stripe's pages; swapped out in tests. */
export const leaveFor = { page: (url: string): void => window.location.assign(url) };

export type BillingActions = {
  checkout: UseMutationResult<void, Error, PlanChoice>;
  portal: UseMutationResult<void, Error, void>;
  change: UseMutationResult<void, Error, PlanChoice>;
};

export function useBillingActions(): BillingActions {
  const qc = useQueryClient();
  const refresh = (): Promise<void> => qc.invalidateQueries({ queryKey: billingKeys.me });
  return {
    checkout: useMutation({
      mutationFn: async (body: PlanChoice): Promise<void> =>
        leaveFor.page(BillingLinkSchema.parse(await unwrap(homaClient.POST('/billing/checkout', { body }))).url),
      // A 409 means they already have a plan: reading it again brings up "Manage billing".
      onError: refresh,
    }),
    portal: useMutation({
      mutationFn: async (): Promise<void> =>
        leaveFor.page(BillingLinkSchema.parse(await unwrap(homaClient.POST('/billing/portal'))).url),
    }),
    change: useMutation({
      mutationFn: async (body: PlanChoice): Promise<void> => {
        await unwrap(homaClient.POST('/billing/change', { body }));
      },
      onSettled: refresh,
    }),
  };
}

export const useFamily = (): UseQueryResult<Family> =>
  useQuery({
    queryKey: billingKeys.family,
    queryFn: async (): Promise<Family> => FamilySchema.parse(await unwrap(homaClient.GET('/billing/family'))),
  });

export type FamilyActions = {
  invite: UseMutationResult<void, Error, string>;
  revoke: UseMutationResult<void, Error, string>;
  remove: UseMutationResult<void, Error, string>;
  join: UseMutationResult<void, Error, string>;
};

export function useFamilyActions(): FamilyActions {
  const qc = useQueryClient();
  // The family key sits under the plan's, so this refreshes both.
  const onSettled = (): Promise<void> => qc.invalidateQueries({ queryKey: billingKeys.me });
  return {
    invite: useMutation({
      mutationFn: async (email: string): Promise<void> => {
        await unwrap(homaClient.POST('/billing/family/invites', { body: { email } }));
      },
      onSettled,
    }),
    revoke: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/billing/family/invites/{id}', { params: { path: { id } } }));
      },
      onSettled,
    }),
    remove: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/billing/family/members/{id}', { params: { path: { id } } }));
      },
      onSettled,
    }),
    join: useMutation({
      mutationFn: async (token: string): Promise<void> => {
        await unwrap(homaClient.POST('/billing/family/join', { body: { token } }));
      },
      onSettled,
    }),
  };
}
