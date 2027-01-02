import { Alert, Button, Stack, Text } from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import type { Feature } from '@/schemas';

/** Shown in place of a paid feature. The server still refuses it; this explains why. */
export function PlanLock({ feature }: { feature: Feature }): JSX.Element {
  const { t } = useTranslation();
  return (
    <Alert icon={<IconLock size={18} aria-hidden />} title={t('billing.lock.title')}>
      <Stack gap="xs" align="flex-start">
        <Text size="sm">{t(`billing.lock.${feature}`)}</Text>
        <Button
          renderRoot={(props: Record<string, unknown>): JSX.Element => (
            <Link {...props} to="/settings" search={{ tab: 'plan' }} />
          )}
          size="xs"
        >
          {t('billing.seePlans')}
        </Button>
      </Stack>
    </Alert>
  );
}
