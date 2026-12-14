// Routines and their sessions (runs), and the mutations that change them. Every change refreshes the
// routines (stats, next session) and the calendar, since sessions are events.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, type RoutineInput, type RoutinePatch, unwrap } from '@/api';
import { calendarKeys } from '@/hooks/calendar';
import {
  type Routine,
  RoutineListSchema,
  type RoutineRun,
  RoutineRunListSchema,
  RoutineSchema,
  type RunStatus,
} from '@/schemas';

export const routineKeys = {
  all: ['routines'] as const,
  list: ['routines', 'list'] as const,
  one: (id: string) => ['routines', 'one', id] as const,
  runs: (id: string, from: string, to: string) => ['routines', 'runs', id, from, to] as const,
};

const path = (id: string): { params: { path: { id: string } } } => ({ params: { path: { id } } });

export const useRoutines = (): UseQueryResult<Routine[]> =>
  useQuery({
    queryKey: routineKeys.list,
    queryFn: async (): Promise<Routine[]> => RoutineListSchema.parse(await unwrap(homaClient.GET('/routines'))),
  });

export const useRoutine = (id: string): UseQueryResult<Routine> =>
  useQuery({
    queryKey: routineKeys.one(id),
    queryFn: async (): Promise<Routine> =>
      RoutineSchema.parse(await unwrap(homaClient.GET('/routines/{id}', path(id)))),
  });

/** A routine's sessions starting in [from, to) (ISO instants), oldest first. */
export const useRoutineRuns = (id: string, from: string, to: string): UseQueryResult<RoutineRun[]> =>
  useQuery({
    queryKey: routineKeys.runs(id, from, to),
    queryFn: async (): Promise<RoutineRun[]> =>
      RoutineRunListSchema.parse(
        await unwrap(homaClient.GET('/routines/{id}/runs', { params: { path: { id }, query: { from, to } } })),
      ),
  });

export type RoutineMutations = {
  create: UseMutationResult<Routine, Error, RoutineInput>;
  update: UseMutationResult<Routine, Error, RoutinePatch & { id: string }>;
  remove: UseMutationResult<void, Error, string>;
  replace: UseMutationResult<void, Error, string>;
  setRunStatus: UseMutationResult<void, Error, { id: string; status?: RunStatus; completionNote?: string | null }>;
  /** `refill`: find another time this week; resolves whether one was placed. */
  removeRun: UseMutationResult<boolean, Error, { id: string; refill: boolean }>;
};

export function useRoutineMutations(): RoutineMutations {
  const qc = useQueryClient();
  const refresh = async (): Promise<void> => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: routineKeys.all }),
      qc.invalidateQueries({ queryKey: calendarKeys.occurrences }),
    ]);
  };
  return {
    create: useMutation({
      mutationFn: async (body: RoutineInput): Promise<Routine> =>
        RoutineSchema.parse(await unwrap(homaClient.POST('/routines', { body }))),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: async ({ id, ...body }: RoutinePatch & { id: string }): Promise<Routine> =>
        RoutineSchema.parse(await unwrap(homaClient.PATCH('/routines/{id}', { ...path(id), body }))),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/routines/{id}', path(id)));
      },
      onSettled: refresh,
    }),
    replace: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.POST('/routines/{id}/replace', path(id)));
      },
      onSettled: refresh,
    }),
    setRunStatus: useMutation({
      mutationFn: async ({
        id,
        status,
        completionNote,
      }: {
        id: string;
        status?: RunStatus;
        completionNote?: string | null;
      }): Promise<void> => {
        await unwrap(
          homaClient.PATCH('/routine-runs/{id}', {
            ...path(id),
            body: {
              ...(status !== undefined && { status }),
              ...(completionNote !== undefined && { completionNote }),
            },
          }),
        );
      },
      onSettled: refresh,
    }),
    removeRun: useMutation({
      mutationFn: async ({ id, refill }: { id: string; refill: boolean }): Promise<boolean> => {
        const r = await unwrap(
          homaClient.DELETE('/routine-runs/{id}', {
            params: { path: { id }, query: { refill: refill ? 'true' : 'false' } },
          }),
        );
        return r.placed;
      },
      onSettled: refresh,
    }),
  };
}
