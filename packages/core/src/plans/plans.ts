// What each plan may do. The one place limits are written. null = unlimited.
export const TIERS = ['free', 'pro', 'family'] as const;
export type Tier = (typeof TIERS)[number];

export const FREE_LIMITS = {
  connections: 2,
  openPolls: 3,
  bookingTypes: 1,
  routines: 3,
  planDays: 7,
  pollModes: false,
  pollAssist: false,
  bookingApproval: false,
  channels: false,
  apiKeys: false,
  mobileExtras: false,
} as const;

export type CountFeature = 'connections' | 'openPolls' | 'bookingTypes' | 'routines' | 'planDays';
export type FlagFeature = Exclude<keyof typeof FREE_LIMITS, CountFeature>;
/** `family` is the Family plan itself: inviting people to it. */
export type Feature = CountFeature | FlagFeature | 'family';
export type Limits = Record<CountFeature, number | null> & Record<FlagFeature, boolean>;

export const PAID_LIMITS: Limits = {
  connections: null,
  openPolls: null,
  bookingTypes: null,
  routines: null,
  planDays: null,
  pollModes: true,
  pollAssist: true,
  bookingApproval: true,
  channels: true,
  apiKeys: true,
  mobileExtras: true,
};

export const FAMILY_SEATS = 5;

export const limitsOf = (tier: Tier): Limits => (tier === 'free' ? FREE_LIMITS : PAID_LIMITS);

export class PlanLimitError extends Error {
  override name = 'PlanLimitError';
  constructor(
    readonly feature: Feature,
    message = 'Your plan doesn’t include this.',
  ) {
    super(message);
  }
}
