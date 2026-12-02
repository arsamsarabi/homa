// Per-person sharing levels (all your calendars) and the people who follow you.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { calendarKeys } from '@/hooks/calendar';
import {
  type Follower,
  FollowerListSchema,
  type PersonGrant,
  PersonGrantListSchema,
  type PersonLevel,
} from '@/schemas';

export const personSharingKeys = {
  grants: ['person-grants'] as const,
  followers: ['followers'] as const,
};

export const usePersonGrants = (): UseQueryResult<PersonGrant[]> =>
  useQuery({
    queryKey: personSharingKeys.grants,
    queryFn: async (): Promise<PersonGrant[]> =>
      PersonGrantListSchema.parse(await unwrap(homaClient.GET('/person-grants'))),
  });

export type PersonGrantMutations = {
  set: UseMutationResult<void, Error, { personId: string; level: PersonLevel }>;
  remove: UseMutationResult<void, Error, string>;
};

export function usePersonGrantMutations(): PersonGrantMutations {
  const qc = useQueryClient();
  // A person level changes what every calendar shows to them, so the calendars list refreshes too.
  const refresh = async (): Promise<void> => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: personSharingKeys.grants }),
      qc.invalidateQueries({ queryKey: calendarKeys.calendars }),
      qc.invalidateQueries({ queryKey: personSharingKeys.followers }),
    ]);
  };
  return {
    set: useMutation({
      mutationFn: async ({ personId, level }: { personId: string; level: PersonLevel }): Promise<void> => {
        await unwrap(homaClient.PUT('/person-grants/{personId}', { params: { path: { personId } }, body: { level } }));
      },
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: async (personId: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/person-grants/{personId}', { params: { path: { personId } } }));
      },
      onSettled: refresh,
    }),
  };
}

export const useFollowers = (): UseQueryResult<Follower[]> =>
  useQuery({
    queryKey: personSharingKeys.followers,
    queryFn: async (): Promise<Follower[]> => FollowerListSchema.parse(await unwrap(homaClient.GET('/followers'))),
  });

export function useRemoveFollower(): UseMutationResult<void, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (personId: string): Promise<void> => {
      await unwrap(homaClient.DELETE('/followers/{personId}', { params: { path: { personId } } }));
    },
    onSettled: (): Promise<void> => qc.invalidateQueries({ queryKey: personSharingKeys.followers }),
  });
}
