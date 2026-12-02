// A poll guest's personal link (no session): the poll, their name and answer, and joining from a share link.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiError, homaClient, unwrap } from '@/api';
import {
  type GuestPoll,
  GuestPollSchema,
  type PollJoinInfo,
  PollJoinInfoSchema,
  type PollJoinResult,
  PollJoinResultSchema,
} from '@/schemas';
import type { PaintMark } from './usePolls';

export const guestPollKey = (token: string) => ['guest-poll', token] as const;

const path = (token: string): { params: { path: { token: string } } } => ({ params: { path: { token } } });
// A dead link stays dead: show it at once instead of retrying.
const retry = (n: number, err: Error): boolean => !(err instanceof ApiError && err.status === 404) && n < 3;

export const useGuestPoll = (token: string): UseQueryResult<GuestPoll> =>
  useQuery({
    queryKey: guestPollKey(token),
    retry,
    queryFn: async (): Promise<GuestPoll> =>
      GuestPollSchema.parse(await unwrap(homaClient.GET('/guest/polls/{token}', path(token)))),
  });

export type GuestMutations = {
  name: UseMutationResult<GuestPoll, Error, string>;
  answer: UseMutationResult<GuestPoll, Error, { ranked: string[]; cannot: string[] }>;
  mark: UseMutationResult<GuestPoll, Error, PaintMark[]>;
};

export function useGuestMutations(token: string): GuestMutations {
  const qc = useQueryClient();
  const put = (p: GuestPoll): void => {
    qc.setQueryData(guestPollKey(token), p);
  };
  return {
    name: useMutation({
      mutationFn: async (name: string): Promise<GuestPoll> =>
        GuestPollSchema.parse(
          await unwrap(homaClient.PUT('/guest/polls/{token}/name', { ...path(token), body: { name } })),
        ),
      onSuccess: put,
    }),
    answer: useMutation({
      mutationFn: async (body: { ranked: string[]; cannot: string[] }): Promise<GuestPoll> =>
        GuestPollSchema.parse(await unwrap(homaClient.PUT('/guest/polls/{token}/answers', { ...path(token), body }))),
      onSuccess: put,
    }),
    mark: useMutation({
      mutationFn: async (marks: PaintMark[]): Promise<GuestPoll> =>
        GuestPollSchema.parse(
          await unwrap(homaClient.PUT('/guest/polls/{token}/marks', { ...path(token), body: { marks } })),
        ),
      onSuccess: put,
    }),
  };
}

/** What a share link joins (404 when the link is off, replaced or bad). */
export const useJoinInfo = (joinToken: string): UseQueryResult<PollJoinInfo> =>
  useQuery({
    queryKey: ['poll-join', joinToken],
    retry,
    queryFn: async (): Promise<PollJoinInfo> =>
      PollJoinInfoSchema.parse(await unwrap(homaClient.GET('/guest/join/{token}', path(joinToken)))),
  });

/** Join from a share link as a new guest; resolves to the new personal link's token and whether it was emailed. */
export const useJoinPoll = (
  joinToken: string,
): UseMutationResult<PollJoinResult, Error, { name: string; email?: string }> =>
  useMutation({
    mutationFn: async (body: { name: string; email?: string }): Promise<PollJoinResult> =>
      PollJoinResultSchema.parse(await unwrap(homaClient.POST('/guest/join/{token}', { ...path(joinToken), body }))),
  });
