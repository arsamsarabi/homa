import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type Settings, SettingsSchema } from '@/schemas';
import { settingsQuery } from './settings-query';

/** Saves a settings change and puts the result in the cache. */
export function useUpdateSettings(): UseMutationResult<Settings, Error, Partial<Settings>> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ username, ...rest }: Partial<Settings>): Promise<Settings> =>
      // A username can be changed, never cleared.
      SettingsSchema.parse(
        await unwrap(homaClient.PATCH('/settings', { body: { ...rest, ...(username && { username }) } })),
      ),
    onSuccess: (s: Settings): void => {
      qc.setQueryData(settingsQuery.queryKey, s);
    },
  });
}
