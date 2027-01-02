import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { leaveFor } from '@/hooks/billing/useBillingActions';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const paid = {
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
const free = {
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
const billing = (over: object = {}): object => ({
  enabled: true,
  tier: 'free',
  limits: free,
  subscription: null,
  family: null,
  trialEligible: true,
  web: true,
  ...over,
});

let went: string[] = [];
const leave = leaveFor.page;
beforeEach(() => {
  went = [];
  leaveFor.page = (url: string): void => void went.push(url);
});
afterEach(() => {
  leaveFor.page = leave;
});

describe('settings: plan', () => {
  test('a free account buys Pro yearly', async () => {
    const posted: unknown[] = [];
    renderApp('/settings?tab=plan', async (url, req) => {
      if (url.pathname === '/api/billing') return json(billing());
      if (url.pathname === '/api/billing/checkout') {
        posted.push(await req.json());
        return json({ url: 'https://pay.example/c' });
      }
      return signedIn(url, req);
    });
    const section = within(await screen.findByRole('region', { name: 'Your plan' }));
    expect(await section.findByText(/7 days free, then £4 a month/)).toBeTruthy();
    fireEvent.click(section.getByText('Yearly'));
    fireEvent.click(section.getByRole('button', { name: 'Get Pro' }));
    await waitFor(() => expect(went).toEqual(['https://pay.example/c']));
    expect(posted).toEqual([{ tier: 'pro', interval: 'year' }]);
  });

  test('a family owner sees the seats and manages billing', async () => {
    renderApp('/settings?tab=plan', (url, req) => {
      if (url.pathname === '/api/billing')
        return json(
          billing({
            tier: 'family',
            limits: paid,
            family: 'owner',
            subscription: {
              provider: 'stripe',
              tier: 'family',
              periodEnd: '2030-01-02T10:00:00.000Z',
              cancelAtPeriodEnd: false,
              pastDue: false,
              trial: false,
            },
          }),
        );
      if (url.pathname === '/api/billing/family')
        return json({
          role: 'owner',
          owner: null,
          members: [{ id: 'u2', name: 'Bo', email: 'bo@example.com' }],
          invites: [],
          seats: 5,
        });
      return signedIn(url, req);
    });
    const section = within(await screen.findByRole('region', { name: 'Your plan' }));
    expect(await section.findByText('2 of 5 seats used')).toBeTruthy();
    expect(section.getByRole('button', { name: 'Manage billing or cancel' })).toBeTruthy();
    expect(section.getByRole('button', { name: 'Send invite' })).toBeTruthy();
  });

  test('no Plan tab when the instance has no paid plans', async () => {
    renderApp('/settings', (url, req) =>
      url.pathname === '/api/billing'
        ? json(billing({ enabled: false, limits: paid, web: false }))
        : signedIn(url, req),
    );
    expect(await screen.findByRole('tab', { name: 'General' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Plan' })).toBeNull();
  });

  test('a free account sees the lock in place of API keys', async () => {
    renderApp('/settings?tab=developer', (url, req) =>
      url.pathname === '/api/billing'
        ? json(billing())
        : url.pathname === '/api/api-keys'
          ? json({ keys: [] })
          : signedIn(url, req),
    );
    expect(await screen.findByText('API keys and the assistant connection are part of Pro.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See plans' }).getAttribute('href')).toBe('/settings?tab=plan');
    expect(screen.queryByRole('button', { name: 'Create key' })).toBeNull();
  });
});
