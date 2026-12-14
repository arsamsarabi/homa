import { describe, expect, test } from 'bun:test';
import { screen, waitFor } from '@testing-library/react';
import { json, renderApp, sessionBody, setUpInstance, signedInWith } from '@/testing/renderApp';

describe('palette application', () => {
  test('signed-out sign-in ignores a would-be account palette and uses Homa', async () => {
    renderApp('/sign-in', (url) =>
      url.pathname === '/api/auth/get-session'
        ? json(null)
        : url.pathname === '/api/instance'
          ? json(setUpInstance)
          : url.pathname === '/api/settings'
            ? json({ homeTz: null, secondaryCalendar: 'none', palette: 'gruvbox-dark' })
            : json({ error: `unexpected ${url.pathname}` }, 404),
    );
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    await waitFor(() => expect(document.documentElement.dataset.palette).toMatch(/^homa-/));
  });

  test('a signed-in account with Gruvbox dark locks that palette on Settings', async () => {
    renderApp('/settings', signedInWith({ homeTz: null, secondaryCalendar: 'none', palette: 'gruvbox-dark' }));
    await screen.findByRole('heading', { name: 'Settings' });
    await waitFor(() => expect(document.documentElement.dataset.palette).toBe('gruvbox-dark'));
  });

  test('guest poll uses Homa even if settings would return another palette', async () => {
    renderApp('/p/guest-token', (url) =>
      url.pathname === '/api/auth/get-session'
        ? json(sessionBody())
        : url.pathname === '/api/instance'
          ? json(setUpInstance)
          : url.pathname === '/api/settings'
            ? json({ homeTz: null, secondaryCalendar: 'none', palette: 'ember-light' })
            : url.pathname.startsWith('/api/guest/')
              ? json({ error: 'missing' }, 404)
              : json({ error: `unexpected ${url.pathname}` }, 404),
    );
    await waitFor(() => expect(document.documentElement.dataset.palette).toMatch(/^homa-/));
  });
});
