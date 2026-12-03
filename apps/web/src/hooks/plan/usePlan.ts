// The planning wizard's API calls (8b): the preview (writes nothing) and the all-or-nothing confirm.
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { homaClient, type PlanConfirmInput, type PlanPreviewInput, unwrap } from '@/api';
import { calendarKeys } from '@/hooks/calendar';
import { settingsQuery } from '@/hooks/settings';
import { taskKeys } from '@/hooks/tasks';
import {
  PlanClashSchema,
  type PlanConfirmed,
  PlanConfirmedSchema,
  type PlanPreview,
  PlanPreviewSchema,
} from '@/schemas';

/** A confirm the server refused because these tasks' times are no longer free; nothing was written. */
export class PlanClashError extends Error {
  override name = 'PlanClashError';
  constructor(
    message: string,
    readonly clashes: readonly string[],
  ) {
    super(message);
  }
}

/**
 * Proposes blocks; call it again with `taskIds` once the tasks are picked.
 *
 * @example
 * const preview = usePlanPreview();
 * preview.mutate({ range, tz, replanBlocked: false }, { onSuccess: (p) => setCandidates(p.tasks) });
 */
export const usePlanPreview = (): UseMutationResult<PlanPreview, Error, PlanPreviewInput> =>
  useMutation({
    mutationFn: async (body: PlanPreviewInput): Promise<PlanPreview> =>
      PlanPreviewSchema.parse(await unwrap(homaClient.POST('/plan/preview', { body }))),
  });

/**
 * Adds the blocks to the calendar. A 409 throws PlanClashError with the clashing tasks. On success
 * tasks, the calendar and settings (remembered hours) refresh.
 *
 * @example
 * confirm.mutate(body, { onError: (e) => e instanceof PlanClashError && mark(e.clashes) });
 */
export function useConfirmPlan(): UseMutationResult<PlanConfirmed, Error, PlanConfirmInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: PlanConfirmInput): Promise<PlanConfirmed> => {
      const call = homaClient.POST('/plan/confirm', { body });
      const { response, error } = await call;
      if (response.status === 409) {
        const clash = PlanClashSchema.parse(error);
        throw new PlanClashError(clash.error, clash.clashes);
      }
      return PlanConfirmedSchema.parse(await unwrap(call));
    },
    onSuccess: async (): Promise<void> => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: taskKeys.all }),
        qc.invalidateQueries({ queryKey: calendarKeys.occurrences }),
        qc.invalidateQueries({ queryKey: settingsQuery.queryKey }),
      ]);
    },
  });
}
