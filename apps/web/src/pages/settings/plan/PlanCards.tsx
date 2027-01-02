import { Button, Card, SegmentedControl, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { BILLING_INTERVALS, type BillingInterval, PAID_TIERS, type PaidTier } from '@/schemas';
import { formatPrice, PRICES } from '@/services/billing';

export type PlanCardsProps = {
  interval: BillingInterval;
  onInterval: (next: BillingInterval) => void;
  onPick: (tier: PaidTier) => void;
  /** The plan being changed from; without one these are first purchases. */
  current?: PaidTier;
  trialEligible: boolean;
  busy: boolean;
};

/** The paid plans side by side, with the monthly or yearly price. */
export function PlanCards(p: PlanCardsProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const price = (tier: PaidTier): string =>
    t(`billing.per.${p.interval}`, { price: formatPrice(PRICES[tier][p.interval], i18n.language) });
  return (
    <Stack gap="sm">
      <SegmentedControl
        aria-label={t('billing.interval.label')}
        value={p.interval}
        onChange={(v: string): void => p.onInterval(v as BillingInterval)}
        data={BILLING_INTERVALS.map((x) => ({ value: x, label: t(`billing.interval.${x}`) }))}
        w="fit-content"
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {PAID_TIERS.map((tier) => {
          const plan = t(`billing.tiers.${tier}`);
          return (
            <Card key={tier} withBorder>
              <Stack gap="xs" align="flex-start" h="100%" justify="space-between">
                <Stack gap={4}>
                  <Title order={3} size="h5">
                    {plan}
                  </Title>
                  <Text fw={600}>{price(tier)}</Text>
                  <Text size="sm">{t(`billing.blurbs.${tier}`)}</Text>
                  {tier === 'pro' && !p.current && p.trialEligible && (
                    <Text size="sm" c="dimmed">
                      {t('billing.trial', { price: price(tier) })}
                    </Text>
                  )}
                </Stack>
                <Button loading={p.busy} onClick={(): void => p.onPick(tier)}>
                  {/* The plan in hand: only the billing period can change. */}
                  {tier === p.current
                    ? t(`billing.billed.${p.interval}`)
                    : t(p.current ? 'billing.switch' : 'billing.buy', { plan })}
                </Button>
              </Stack>
            </Card>
          );
        })}
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        {t('billing.taxNote')}
      </Text>
    </Stack>
  );
}
