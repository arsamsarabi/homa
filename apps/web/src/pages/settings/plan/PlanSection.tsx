import { Alert, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog, QueryErrorAlert } from '@/components';
import { useBilling, useBillingActions } from '@/hooks/billing';
import type { Billing, BillingInterval, PaidTier } from '@/schemas';
import { FamilyPanel } from './FamilyPanel';
import { PlanCards } from './PlanCards';

/** How long to watch for the payment after checkout. */
const WATCH_MS = 60_000;

/** What switching does to the money, as the server asks Stripe for it. */
function changeEffect(sub: Billing['subscription'] | undefined, to: PaidTier | undefined): string {
  if (sub?.trial) return to === 'family' ? 'trialEnds' : 'trialStays';
  return sub?.tier === 'family' && to === 'pro' ? 'familyLeaves' : 'prorated';
}

/** Settings → Plan: what you're on, buying, changing and managing it, and the family's seats. */
export function PlanSection({ justPaid }: { justPaid: boolean }): JSX.Element {
  const { t, i18n } = useTranslation();
  const [waited, setWaited] = useState(false);
  const first = useBilling();
  // The webhook grants access, not the redirect, so keep asking until it lands.
  const watching = justPaid && !waited && first.data?.tier === 'free';
  const billing = useBilling(watching);
  const { checkout, portal, change } = useBillingActions();
  const [interval, setInterval] = useState<BillingInterval>('month');
  const [switching, setSwitching] = useState<PaidTier>();
  useEffect(() => {
    if (!justPaid) return;
    const timer = window.setTimeout(() => setWaited(true), WATCH_MS);
    return (): void => window.clearTimeout(timer);
  }, [justPaid]);

  const date = (iso: string): string => new Date(iso).toLocaleDateString(i18n.language);
  const when = (s: NonNullable<Billing['subscription']>): string | undefined => {
    if (!s.periodEnd) return undefined;
    const key = s.cancelAtPeriodEnd ? 'ends' : s.trial ? 'trialUntil' : 'renews';
    return t(`billing.${key}`, { date: date(s.periodEnd) });
  };
  const data = billing.data;
  const sub = data?.subscription;
  const member = data?.family === 'member';
  const error = checkout.error ?? portal.error ?? change.error;

  return (
    <Stack component="section" gap="md" aria-labelledby="plan-settings">
      <Stack gap={4}>
        <Title order={2} size="h4" id="plan-settings">
          {t('billing.title')}
        </Title>
        <Text size="sm" c="dimmed">
          {t('billing.hint')}
        </Text>
      </Stack>
      {billing.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {billing.error && (
        <QueryErrorAlert
          title={t('billing.loadFailed')}
          error={billing.error}
          onRetry={(): void => void billing.refetch()}
        />
      )}
      {justPaid && data?.tier === 'free' && (
        <Text size="sm" role="status">
          {t(waited ? 'billing.waitingLong' : 'billing.waiting')}
        </Text>
      )}
      {error && (
        <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('billing.failed', { message: error.message })}
        </Alert>
      )}
      {data && <Text fw={600}>{t('billing.current', { plan: t(`billing.tiers.${data.tier}`) })}</Text>}
      {sub?.pastDue && (
        <Alert color="yellow" icon={<IconAlertTriangle size={18} aria-hidden />}>
          {t('billing.pastDue')}
        </Alert>
      )}
      {sub && when(sub) && <Text size="sm">{when(sub)}</Text>}
      {sub?.provider === 'revenuecat' && <Text size="sm">{t('billing.store')}</Text>}
      {sub?.provider === 'stripe' && (
        <Group>
          <Button variant="default" loading={portal.isPending} onClick={(): void => portal.mutate()}>
            {t('billing.manage')}
          </Button>
        </Group>
      )}
      {data && !member && !sub && !data.web && <Text size="sm">{t('billing.notOnWeb')}</Text>}
      {data?.web && !member && !sub && (
        <PlanCards
          interval={interval}
          onInterval={setInterval}
          onPick={(tier: PaidTier): void => checkout.mutate({ tier, interval })}
          trialEligible={data.trialEligible}
          busy={checkout.isPending}
        />
      )}
      {data?.web && sub?.provider === 'stripe' && !sub.pastDue && (
        <PlanCards
          interval={interval}
          onInterval={setInterval}
          onPick={setSwitching}
          current={sub.tier}
          trialEligible={false}
          busy={change.isPending}
        />
      )}
      {data?.family && <FamilyPanel />}
      <ConfirmDialog
        opened={switching !== undefined}
        onClose={(): void => setSwitching(undefined)}
        title={t('billing.switchTitle')}
        confirmLabel={t('billing.switchConfirm')}
        busy={change.isPending}
        onConfirm={(): void => {
          if (switching)
            change.mutate({ tier: switching, interval }, { onSettled: (): void => setSwitching(undefined) });
        }}
      >
        <Text size="sm">{t(`billing.switchBody.${changeEffect(sub, switching)}`)}</Text>
      </ConfirmDialog>
    </Stack>
  );
}
