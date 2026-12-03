import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const key = {
  id: 'k1',
  name: 'Laptop scripts',
  start: 'homa_AbCdE',
  scopes: ['read'],
  createdAt: '2030-01-02T10:00:00.000Z',
  lastUsedAt: null,
  expiresAt: null,
};

// happy-dom's real clipboard crashed bun later in the run; a fake records what was copied.
let written: string[] = [];
const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (s: string): Promise<void> => void written.push(s) },
  });
});
afterEach(() => {
  if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
});

describe('settings: developer', () => {
  test('lists keys, and makes one that is shown once', async () => {
    let keys = [key];
    const posted: unknown[] = [];
    renderApp('/settings?tab=developer', async (url, req) => {
      if (url.pathname === '/api/api-keys' && req.method === 'GET') return json({ keys });
      if (url.pathname === '/api/api-keys' && req.method === 'POST') {
        const body = await req.json();
        posted.push(body);
        const made = { ...key, id: 'k2', name: 'CI', scopes: ['read', 'write'], start: 'homa_XyZwV' };
        keys = [made, ...keys];
        return json({ ...made, key: 'homa_XyZwVsecret' }, 201);
      }
      return signedIn(url, req);
    });

    const section = await screen.findByRole('region', { name: 'API keys' });
    const ui = within(section);
    expect(await ui.findByText(/Laptop scripts/)).toBeTruthy();
    expect(ui.getByText('homa_AbCdE…')).toBeTruthy();
    expect(ui.getByText(/Never used/)).toBeTruthy();
    expect(ui.getByRole('link', { name: 'API reference' }).getAttribute('href')).toBe('/api/docs');

    fireEvent.click(ui.getByRole('button', { name: 'Create key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Name/ }), { target: { value: 'CI' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Write/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create key' }));

    expect(await within(dialog).findByDisplayValue('homa_XyZwVsecret')).toBeTruthy();
    expect(posted).toEqual([{ name: 'CI', scopes: ['read', 'write'], expiresInDays: null }]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy' }));
    expect(await within(dialog).findByText('Key copied')).toBeTruthy();
    expect(written).toEqual(['homa_XyZwVsecret']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /API key/ })).toBeNull());
    expect(await ui.findByText(/^\u2068CI\u2069$/)).toBeTruthy();
    expect(screen.queryByText('homa_XyZwVsecret')).toBeNull();
  });

  test('revoke asks first, then deletes the key', async () => {
    let keys = [key];
    const deleted: string[] = [];
    renderApp('/settings?tab=developer', (url, req) => {
      if (url.pathname === '/api/api-keys' && req.method === 'GET') return json({ keys });
      if (url.pathname === '/api/api-keys/k1' && req.method === 'DELETE') {
        deleted.push('k1');
        keys = [];
        return new Response(null, { status: 204 });
      }
      return signedIn(url, req);
    });
    const ui = within(await screen.findByRole('region', { name: 'API keys' }));
    fireEvent.click(await ui.findByRole('button', { name: 'Revoke' }));
    expect(ui.getByText('Anything using this key stops working at once.')).toBeTruthy();
    fireEvent.click(ui.getByRole('button', { name: 'Revoke key' }));
    expect(await ui.findByText('No API keys yet.')).toBeTruthy();
    expect(deleted).toEqual(['k1']);
  });

  test('a failed list says so', async () => {
    renderApp('/settings?tab=developer', (url, req) =>
      url.pathname === '/api/api-keys' ? json({ error: 'Database down' }, 500) : signedIn(url, req),
    );
    const section = await screen.findByRole('region', { name: 'API keys' });
    expect((await within(section).findByRole('alert')).textContent).toContain('Something went wrong');
  });
});
