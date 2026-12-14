// Polls: lists, one poll, its prefill, holds, and the mutations that change them.
import type { Level } from '@homa/core/polls';
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { homaClient, unwrap } from '@/api';
import { calendarKeys } from '@/hooks/calendar';
import {
  type Hold,
  HoldSchema,
  type Poll,
  type PollMode,
  PollSchema,
  type PollSummary,
  PollSummaryListSchema,
  type Suggestion,
  SuggestionSchema,
} from '@/schemas';

export type PollView = 'mine' | 'answer' | 'past';

export const pollKeys = {
  all: ['polls'] as const,
  list: (view: PollView) => ['polls', 'list', view] as const,
  one: (id: string) => ['polls', 'one', id] as const,
  prefill: (id: string) => ['polls', 'prefill', id] as const,
  holds: (from: string, to: string) => ['holds', from, to] as const,
};

export const usePolls = (view: PollView): UseQueryResult<PollSummary[]> =>
  useQuery({
    queryKey: pollKeys.list(view),
    queryFn: async (): Promise<PollSummary[]> =>
      PollSummaryListSchema.parse(await unwrap(homaClient.GET('/polls', { params: { query: { view } } }))),
  });

export function usePoll(id: string | undefined): UseQueryResult<Poll> {
  const { t } = useTranslation();
  // A deleted account's place has no name of its own; it's named here so every view shows it.
  const select = useCallback(
    (p: Poll): Poll =>
      p.participants.some((x) => x.deleted)
        ? { ...p, participants: p.participants.map((x) => (x.deleted ? { ...x, name: t('polls.deletedPerson') } : x)) }
        : p,
    [t],
  );
  return useQuery({
    queryKey: pollKeys.one(id ?? ''),
    enabled: Boolean(id),
    queryFn: async (): Promise<Poll> =>
      PollSchema.parse(await unwrap(homaClient.GET('/polls/{id}', { params: { path: { id: id ?? '' } } }))),
    select,
  });
}

/** What clashes with your calendars, where your answer starts it: slot ids, or painted cells (ISO). */
export type PollPrefill = { cannot: string[]; cells: string[] };

export const usePollPrefill = (id: string, enabled: boolean): UseQueryResult<PollPrefill> =>
  useQuery({
    queryKey: pollKeys.prefill(id),
    enabled,
    queryFn: async (): Promise<PollPrefill> =>
      unwrap(homaClient.GET('/polls/{id}/prefill', { params: { path: { id } } })),
  });

/** Your tentative holds from open polls in [from, to). */
export const useHolds = (from: Date, to: Date): UseQueryResult<Hold[]> =>
  useQuery({
    queryKey: pollKeys.holds(from.toISOString(), to.toISOString()),
    queryFn: async (): Promise<Hold[]> =>
      HoldSchema.array().parse(
        await unwrap(
          homaClient.GET('/holds', { params: { query: { from: from.toISOString(), to: to.toISOString() } } }),
        ),
      ),
  });

export type PersonBusy = { userId: string; shared: boolean; busy: { start: string; end: string }[] };
const AvailabilitySchema = z.object({
  people: z.array(
    z.object({
      userId: z.string(),
      shared: z.boolean(),
      busy: z.array(z.object({ start: z.string(), end: z.string() })),
    }),
  ),
});

/** Busy time for these people in [from, to), as far as you can see it; a poll's own holds left out. */
export const usePeopleBusy = (
  from: Date,
  to: Date,
  userIds: readonly string[],
  exceptPollId?: string,
): UseQueryResult<PersonBusy[]> =>
  useQuery({
    queryKey: ['availability', from.toISOString(), to.toISOString(), [...userIds].sort(), exceptPollId ?? null],
    enabled: userIds.length > 0,
    queryFn: async (): Promise<PersonBusy[]> =>
      AvailabilitySchema.parse(
        await unwrap(
          homaClient.POST('/availability', {
            body: { from: from.toISOString(), to: to.toISOString(), userIds: [...userIds], exceptPollId },
          }),
        ),
      ).people,
  });

/** One painted cell's level, as a save sends it. */
export type PaintMark = { at: string; level: Level };

/** The organizer's pick: a slot, or a painted poll's candidate (its start, and nights for trips). */
export type FinalizePick = { slotId: string } | { start: string; nights?: number };

/** Someone in a poll besides you: a member, a new guest by email, or a guest already in it. */
export type PollPerson =
  | { userId: string; required: boolean }
  | { email: string; required: boolean }
  | { guestId: string; required: boolean };

export type PollFields = {
  title: string;
  description: string | null;
  location: string | null;
  locationLat: number | null;
  locationLng: number | null;
  durationMinutes: number;
  tz: string;
  slots: string[];
  people: PollPerson[];
  deadline: string | null;
  quorum: number | null;
  holds: boolean;
  calendarId: string | null;
  mode: PollMode;
  window: { from: string; to: string } | null;
  trip: { minNights: number; maxNights: number; startDays: number | null; weekend: boolean } | null;
  day: { from: number; to: number } | null;
};

/** A change to a poll; `removeGuests` takes those guests out (guests not in `people` otherwise stay). */
export type PollPatch = Partial<PollFields> & { id: string; removeGuests?: string[] };

export type SuggestFields = {
  from: string;
  to: string;
  durationMinutes: number;
  tz: string;
  people: { userId: string; required: boolean }[];
  days: 'any' | 'weekdays' | 'weekends';
  between: { from: string; to: string } | null;
};

export type PollMutations = {
  create: UseMutationResult<Poll, Error, PollFields>;
  update: UseMutationResult<Poll, Error, PollPatch>;
  remove: UseMutationResult<void, Error, string>;
  open: UseMutationResult<Poll, Error, string>;
  close: UseMutationResult<Poll, Error, string>;
  reopen: UseMutationResult<Poll, Error, { id: string; deadline: string | null }>;
  finalize: UseMutationResult<Poll, Error, FinalizePick & { id: string; calendarId: string }>;
  answer: UseMutationResult<Poll, Error, { id: string; ranked: string[]; cannot: string[]; holds: boolean }>;
  mark: UseMutationResult<Poll, Error, { id: string; marks: PaintMark[] }>;
  suggest: UseMutationResult<Suggestion[], Error, SuggestFields>;
};

export function usePollMutations(): PollMutations {
  const qc = useQueryClient();
  const put = (p: Poll): void => {
    qc.setQueryData(pollKeys.one(p.id), p);
    void qc.invalidateQueries({ queryKey: ['polls', 'list'] });
    void qc.invalidateQueries({ queryKey: ['holds'] });
  };
  const path = (id: string): { params: { path: { id: string } } } => ({ params: { path: { id } } });
  return {
    create: useMutation({
      mutationFn: async (body: PollFields): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.POST('/polls', { body }))),
      onSuccess: put,
    }),
    update: useMutation({
      mutationFn: async ({ id, ...body }: PollPatch): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.PATCH('/polls/{id}', { ...path(id), body }))),
      onSuccess: put,
    }),
    remove: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/polls/{id}', path(id)));
      },
      onSettled: (): Promise<void> => qc.invalidateQueries({ queryKey: pollKeys.all }),
    }),
    open: useMutation({
      mutationFn: async (id: string): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.POST('/polls/{id}/open', path(id)))),
      onSuccess: put,
    }),
    close: useMutation({
      mutationFn: async (id: string): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.POST('/polls/{id}/close', path(id)))),
      onSuccess: put,
    }),
    reopen: useMutation({
      mutationFn: async ({ id, deadline }: { id: string; deadline: string | null }): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.POST('/polls/{id}/reopen', { ...path(id), body: { deadline } }))),
      onSuccess: put,
    }),
    finalize: useMutation({
      mutationFn: async ({ id, ...body }: FinalizePick & { id: string; calendarId: string }): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.POST('/polls/{id}/finalize', { ...path(id), body }))),
      onSuccess: (p: Poll): void => {
        put(p);
        void qc.invalidateQueries({ queryKey: calendarKeys.occurrences });
      },
    }),
    answer: useMutation({
      mutationFn: async ({
        id,
        ...body
      }: {
        id: string;
        ranked: string[];
        cannot: string[];
        holds: boolean;
      }): Promise<Poll> => PollSchema.parse(await unwrap(homaClient.PUT('/polls/{id}/answers', { ...path(id), body }))),
      onSuccess: put,
    }),
    mark: useMutation({
      mutationFn: async ({ id, marks }: { id: string; marks: PaintMark[] }): Promise<Poll> =>
        PollSchema.parse(await unwrap(homaClient.PUT('/polls/{id}/marks', { ...path(id), body: { marks } }))),
      onSuccess: put,
    }),
    suggest: useMutation({
      mutationFn: async (body: SuggestFields): Promise<Suggestion[]> =>
        SuggestionSchema.array().parse(await unwrap(homaClient.POST('/polls/suggest', { body }))),
    }),
  };
}
