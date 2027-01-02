// What the plans cost, in pounds. The same figures are in the Stripe catalog.
import type { BillingInterval, PaidTier } from '@/schemas';

export const PRICES: Record<PaidTier, Record<BillingInterval, number>> = {
  pro: { month: 4, year: 36 },
  family: { month: 7, year: 60 },
};

export const formatPrice = (amount: number, locale: string): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(amount);
