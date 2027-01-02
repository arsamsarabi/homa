import type { Config } from '@/config';
import { type RevenueCatSettings, revenueCatFrom } from './revenuecat';
import { type StripeSettings, stripeFrom } from './stripe';

/** The payment providers that are set up. Webhooks work from these, whether or not limits are on. */
export type BillingSettings = { stripe?: StripeSettings; revenuecat?: RevenueCatSettings };

export const billingSettingsFrom = (config: Config): BillingSettings => ({
  stripe: stripeFrom(config),
  revenuecat: revenueCatFrom(config),
});
