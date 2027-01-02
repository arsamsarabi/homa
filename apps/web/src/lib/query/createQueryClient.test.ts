import { describe, expect, test } from 'bun:test';
import { notifications, notificationsStore } from '@mantine/notifications';
import { ApiError } from '@/api/homa/client';
import { createQueryClient } from './createQueryClient';

const fail = (error: Error): Promise<unknown> => {
  const client = createQueryClient();
  return client
    .getMutationCache()
    .build(client, {
      mutationFn: async (): Promise<never> => {
        throw error;
      },
    })
    .execute(undefined)
    .catch(() => undefined);
};

describe('createQueryClient', () => {
  test('a 402 says so, and nothing else does', async () => {
    notifications.clean();
    await fail(new ApiError('nope', 400));
    expect(notificationsStore.getState().notifications).toHaveLength(0);
    await fail(new ApiError('Part of Pro', 402, 'plan_required', 'apiKeys'));
    expect(notificationsStore.getState().notifications.map((n) => n.id)).toEqual(['plan-required']);
    notifications.clean();
  });
});
