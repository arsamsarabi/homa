// The organizer's links for a poll: each guest's personal link, and the share link anyone can join with.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, homaClient, unwrap } from '@/api';

const LinkSchema = z.object({ url: z.string() });

export type GuestLinkArgs = { participantId: string; renew: boolean };

/**
 * A guest's personal link: `renew: false` reads the one that was emailed, `renew: true` makes a new one
 * (the old one stops working; it's emailed while the poll is open).
 * @example const link = useGuestLink(poll.id); link.mutate({ participantId, renew: false }, { onSuccess: copy });
 */
export const useGuestLink = (pollId: string): UseMutationResult<string, Error, GuestLinkArgs> =>
  useMutation({
    mutationFn: async ({ participantId, renew }: GuestLinkArgs): Promise<string> => {
      const at = { params: { path: { id: pollId, pid: participantId } } };
      const path = '/polls/{id}/participants/{pid}/link' as const;
      const body = await unwrap(renew ? homaClient.POST(path, at) : homaClient.GET(path, at));
      return LinkSchema.parse(body).url;
    },
  });

export const shareLinkKey = (pollId: string): readonly string[] => ['polls', 'share-link', pollId] as const;

export type ShareLink = {
  /** The link while it's on, null while it's off. */
  query: UseQueryResult<string | null>;
  /** Turns it on, or replaces it (the old link stops working). */
  renew: UseMutationResult<string, Error, void>;
  turnOff: UseMutationResult<void, Error, void>;
};

/** A poll's share link, read only when `enabled`. @example const share = useShareLink(poll.id, poll.status === 'open'); */
export function useShareLink(pollId: string, enabled: boolean): ShareLink {
  const qc = useQueryClient();
  const at = { params: { path: { id: pollId } } };
  const set = (url: string | null): void => {
    qc.setQueryData(shareLinkKey(pollId), url);
  };
  return {
    query: useQuery({
      queryKey: shareLinkKey(pollId),
      enabled,
      queryFn: async (): Promise<string | null> => {
        try {
          return LinkSchema.parse(await unwrap(homaClient.GET('/polls/{id}/share-link', at))).url;
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) return null;
          throw err;
        }
      },
    }),
    renew: useMutation({
      mutationFn: async (): Promise<string> =>
        LinkSchema.parse(await unwrap(homaClient.POST('/polls/{id}/share-link', at))).url,
      onSuccess: set,
    }),
    turnOff: useMutation({
      mutationFn: async (): Promise<void> => {
        await unwrap(homaClient.DELETE('/polls/{id}/share-link', at));
      },
      onSuccess: (): void => set(null),
    }),
  };
}
