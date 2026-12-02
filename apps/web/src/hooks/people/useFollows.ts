// The people you follow, and following, unfollowing and their private feed links.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { calendarKeys } from '@/hooks/calendar';
import { FeedLinkSchema, type Follow, FollowListSchema } from '@/schemas';

export const followKeys = { follows: ['follows'] as const };

export const useFollows = (): UseQueryResult<Follow[]> =>
  useQuery({
    queryKey: followKeys.follows,
    queryFn: async (): Promise<Follow[]> => FollowListSchema.parse(await unwrap(homaClient.GET('/follows'))),
  });

export type FollowMutations = {
  /** Fails with ApiError status 404 when the person shares nothing with you. */
  follow: UseMutationResult<void, Error, string>;
  unfollow: UseMutationResult<void, Error, string>;
  /** Makes or replaces the feed link; the URL is only ever returned here. */
  makeFeed: UseMutationResult<string, Error, string>;
  dropFeed: UseMutationResult<void, Error, string>;
};

const path = (personId: string): { params: { path: { personId: string } } } => ({ params: { path: { personId } } });

/**
 * Follow mutations; each refreshes the follows and the calendars (the sidebar groups by both).
 * @example const { follow } = useFollowMutations(); follow.mutate(person.id);
 */
export function useFollowMutations(): FollowMutations {
  const qc = useQueryClient();
  const refresh = async (): Promise<void> => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: followKeys.follows }),
      qc.invalidateQueries({ queryKey: calendarKeys.calendars }),
    ]);
  };
  return {
    follow: useMutation({
      mutationFn: async (personId: string): Promise<void> => {
        await unwrap(homaClient.PUT('/follows/{personId}', path(personId)));
      },
      onSettled: refresh,
    }),
    unfollow: useMutation({
      mutationFn: async (personId: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/follows/{personId}', path(personId)));
      },
      onSettled: refresh,
    }),
    makeFeed: useMutation({
      mutationFn: async (personId: string): Promise<string> =>
        FeedLinkSchema.parse(await unwrap(homaClient.POST('/follows/{personId}/feed', path(personId)))).url,
      onSettled: refresh,
    }),
    dropFeed: useMutation({
      mutationFn: async (personId: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/follows/{personId}/feed', path(personId)));
      },
      onSettled: refresh,
    }),
  };
}
