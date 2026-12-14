import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const key = (id: string, name: string, scopes: string[]) => ({
  id,
  name,
  start: 'homa_AbCdE',
  scopes,
  createdAt: '2030-01-02T10:00:00.000Z',
  lastUsedAt: null,
  expiresAt: null,
});

// A fake clipboard, as in DeveloperSection.test.tsx.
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

describe('settings: connect a calendar app', () => {
  test('server and user name, app passwords made here and listed apart from API keys', async () => {
    let keys = [key('k1', 'Laptop scripts', ['read']), key('k2', 'Old phone', ['dav'])];
    const posted: unknown[] = [];
    renderApp('/settings?tab=developer', async (url, req) => {
      if (url.pathname === '/api/api-keys' && req.method === 'GET') return json({ keys });
      if (url.pathname === '/api/api-keys' && req.method === 'POST') {
        posted.push(await req.json());
        const made = key('k3', 'iPad', ['dav']);
        keys = [made, ...keys];
        return json({ ...made, key: 'homa_davsecret' }, 201);
      }
      return signedIn(url, req);
    });

    const section = await screen.findByRole('region', { name: 'Connect a calendar app' });
    const ui = within(section);
    expect(ui.getByTestId('dav-server').textContent).toBe(`${window.location.origin}/dav/`);
    expect(await ui.findByText('ada@example.com')).toBeTruthy();
    expect(await ui.findByText(/Old phone/)).toBeTruthy();
    const apiKeys = within(screen.getByRole('region', { name: 'API keys' }));
    expect(await apiKeys.findByText(/Laptop scripts/)).toBeTruthy();
    expect(apiKeys.queryByText(/Old phone/)).toBeNull();

    fireEvent.change(ui.getByRole('textbox', { name: /App password name/ }), { target: { value: 'iPad' } });
    fireEvent.click(ui.getByRole('button', { name: 'Create app password' }));
    expect(await ui.findByDisplayValue('homa_davsecret')).toBeTruthy();
    expect(posted).toEqual([{ name: 'iPad', scopes: ['dav'], expiresInDays: null }]);
    fireEvent.click(ui.getByRole('button', { name: 'Copy' }));
    expect(await ui.findByText('App password copied')).toBeTruthy();
    expect(written).toEqual(['homa_davsecret']);
    fireEvent.click(ui.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(ui.queryByDisplayValue('homa_davsecret')).toBeNull());
    expect(await ui.findByText(/iPad/)).toBeTruthy();
  });

  test('Also sync my tasks saves davTasks', async () => {
    const patched: unknown[] = [];
    let davTasks = false;
    renderApp('/settings?tab=developer', async (url, req) => {
      if (url.pathname === '/api/api-keys') return json({ keys: [] });
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = (await req.json()) as { davTasks: boolean };
        patched.push(body);
        davTasks = body.davTasks;
      }
      if (url.pathname === '/api/settings')
        return json({ homeTz: null, secondaryCalendar: 'none', palette: 'homa-light', davTasks });
      return signedIn(url, req);
    });
    const toggle = await screen.findByRole('switch', { name: /Also sync my tasks/ });
    expect((toggle as HTMLInputElement).checked).toBe(false);
    await waitFor(() => expect((toggle as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(patched).toEqual([{ davTasks: true }]));
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(true));
  });
});
