// Your API keys (9b): the list, making one (the secret comes back only here) and revoking one.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type ApiKey, ApiKeyListSchema, type CreatedApiKey, CreatedApiKeySchema } from '@/schemas';

export const apiKeyKeys = { list: ['api-keys'] as const };

export const useApiKeys = (): UseQueryResult<ApiKey[]> =>
  useQuery({
    queryKey: apiKeyKeys.list,
    queryFn: async (): Promise<ApiKey[]> => ApiKeyListSchema.parse(await unwrap(homaClient.GET('/api-keys'))).keys,
  });

export type NewApiKey = { name: string; scopes: ('read' | 'write')[] | ['dav']; expiresInDays: 30 | 90 | 365 | null };

export type ApiKeyMutations = {
  create: UseMutationResult<CreatedApiKey, Error, NewApiKey>;
  revoke: UseMutationResult<void, Error, string>;
};

export function useApiKeyMutations(): ApiKeyMutations {
  const qc = useQueryClient();
  const refresh = (): Promise<void> => qc.invalidateQueries({ queryKey: apiKeyKeys.list });
  return {
    create: useMutation({
      mutationFn: async (body: NewApiKey): Promise<CreatedApiKey> =>
        CreatedApiKeySchema.parse(await unwrap(homaClient.POST('/api-keys', { body }))),
      onSettled: refresh,
    }),
    revoke: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/api-keys/{id}', { params: { path: { id } } }));
      },
      onSettled: refresh,
    }),
  };
}
