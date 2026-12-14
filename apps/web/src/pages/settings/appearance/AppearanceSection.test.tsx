import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const saved = { homeTz: 'Asia/Tehran', secondaryCalendar: 'none', palette: 'system' };

describe('settings appearance', () => {
  test('System is selected by default and picking Gruvbox dark saves that palette', async () => {
    const sent: unknown[] = [];
    const user = signedInWith(saved);
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await req.json();
        sent.push(body);
        return json({ ...saved, ...body });
      }
      return user(url, req);
    });
    expect(await screen.findByRole('heading', { name: 'Appearance' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'System' }) as HTMLInputElement).checked).toBe(true);
    const dark = screen.getByRole('region', { name: 'Dark' });
    fireEvent.click(within(dark).getByRole('radio', { name: 'Gruvbox' }));
    await waitFor(() => expect(sent).toEqual([{ palette: 'gruvbox-dark' }]));
    await waitFor(() => expect(document.documentElement.dataset.palette).toBe('gruvbox-dark'));
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  test('System uses Homa for the device scheme', async () => {
    renderApp('/settings', signedInWith(saved));
    await screen.findByRole('heading', { name: 'Appearance' });
    await waitFor(() => expect(document.documentElement.dataset.palette).toMatch(/^homa-/));
  });
});
