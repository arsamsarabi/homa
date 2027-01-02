// /api/billing bodies for a free account on an instance with paid plans, and for one without limits.
export const freeLimits = {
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
};
export const paidLimits = {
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
export const billingBody = (over: object = {}): object => ({
  enabled: true,
  tier: 'free',
  limits: freeLimits,
  subscription: null,
  family: null,
  trialEligible: true,
  web: true,
  ...over,
});
