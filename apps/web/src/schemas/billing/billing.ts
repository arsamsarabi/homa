// The plan and family as the API returns them.
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });
const count = z.number().int().nullable();

export const PAID_TIERS = ['pro', 'family'] as const;
export type PaidTier = (typeof PAID_TIERS)[number];
export const BILLING_INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

const LimitsSchema = z.object({
  connections: count,
  openPolls: count,
  bookingTypes: count,
  routines: count,
  planDays: count,
  pollModes: z.boolean(),
  pollAssist: z.boolean(),
  bookingApproval: z.boolean(),
  channels: z.boolean(),
  apiKeys: z.boolean(),
  mobileExtras: z.boolean(),
});
export type Limits = z.infer<typeof LimitsSchema>;
export type CountFeature = 'connections' | 'openPolls' | 'bookingTypes' | 'routines' | 'planDays';
export type FlagFeature = Exclude<keyof Limits, CountFeature>;
export type Feature = keyof Limits;

export const BillingSchema = z.object({
  enabled: z.boolean(),
  tier: z.enum(['free', 'pro', 'family']),
  limits: LimitsSchema,
  subscription: z
    .object({
      provider: z.enum(['stripe', 'revenuecat', 'grant']),
      tier: z.enum(PAID_TIERS),
      periodEnd: isoDateTime.nullable(),
      cancelAtPeriodEnd: z.boolean(),
      pastDue: z.boolean(),
      trial: z.boolean(),
    })
    .nullable(),
  family: z.enum(['owner', 'member']).nullable(),
  trialEligible: z.boolean(),
  web: z.boolean(),
});
export type Billing = z.infer<typeof BillingSchema>;

export const FamilySchema = z.object({
  role: z.enum(['owner', 'member']).nullable(),
  owner: z.object({ name: z.string(), email: z.string() }).nullable(),
  members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
  invites: z.array(z.object({ id: z.string(), email: z.string(), expiresAt: isoDateTime })),
  seats: z.number().int(),
});
export type Family = z.infer<typeof FamilySchema>;

export const BillingLinkSchema = z.object({ url: z.url() });
