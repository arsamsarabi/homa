import { Anchor, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { MutationCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/homa/client';
import { i18n } from '@/lib/i18n';

/**
 * The app's query client. A change the server refuses for the plan (402) says so with a way to the
 * plans, wherever it came from, and reads the plan again.
 */
export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onError: (error: Error): void => {
        if (!(error instanceof ApiError) || error.status !== 402) return;
        void queryClient.invalidateQueries({ queryKey: ['billing'] });
        notifications.show({
          id: 'plan-required',
          color: 'yellow',
          title: i18n.t('billing.lock.title'),
          message: (
            <Stack gap={4} align="flex-start">
              <Text size="sm">
                {error.feature
                  ? i18n.t(`billing.lock.${error.feature}`, { defaultValue: error.message })
                  : error.message}
              </Text>
              {/* A plain link: the toast is drawn outside the router. */}
              <Anchor size="sm" href="/settings?tab=plan">
                {i18n.t('billing.seePlans')}
              </Anchor>
            </Stack>
          ),
        });
      },
    }),
  });
  return queryClient;
}
