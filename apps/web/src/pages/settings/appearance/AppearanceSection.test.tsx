import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const saved = { homeTz: 'Asia/Tehran', secondaryCalendar: 'none', palette: 'system' };

describe('settings appearance', () => {
  test('there is no System choice, and picking Gruvbox dark saves that palette', async () => {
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
    expect(screen.queryByRole('radio', { name: 'System' })).toBeNull();
    await waitFor(() => expect(sent).toEqual([{ palette: 'homa-light' }]));
    fireEvent.click(screen.getByRole('combobox', { name: 'Appearance' }));
    expect(await screen.findByText('Light')).toBeTruthy();
    expect(screen.getByText('Dark')).toBeTruthy();
    const dark = screen.getAllByRole('option', { name: 'Gruvbox', hidden: true });
    const pick = dark[dark.length - 1] as HTMLElement;
    fireEvent.mouseDown(pick);
    fireEvent.click(pick);
    await waitFor(() => expect(sent).toEqual([{ palette: 'homa-light' }, { palette: 'gruvbox-dark' }]));
    await waitFor(() => expect(document.documentElement.dataset.palette).toBe('gruvbox-dark'));
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  test('a saved System preference becomes Homa for the device scheme', async () => {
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
    await screen.findByRole('heading', { name: 'Appearance' });
    await waitFor(() => expect(document.documentElement.dataset.palette).toMatch(/^homa-/));
    await waitFor(() => expect(sent).toEqual([{ palette: 'homa-light' }]));
    expect((screen.getByRole('combobox', { name: 'Appearance' }) as HTMLInputElement).value).toBe('Homa');
  });

  test('searching filters by name, and an empty match says so', async () => {
    renderApp('/settings', signedInWith({ ...saved, palette: 'homa-light' }));
    const box = (await screen.findByRole('combobox', { name: 'Appearance' })) as HTMLInputElement;
    const user = userEvent.setup();
    await user.click(box);
    await user.clear(box);
    await user.type(box, 'Gruv');
    expect((await screen.findAllByRole('option', { name: 'Gruvbox', hidden: true })).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole('option', { name: 'Citron', hidden: true })).toHaveLength(0);
    await user.clear(box);
    await user.type(box, 'zzzz');
    expect(await screen.findByText('No palettes match that name.')).toBeTruthy();
  });
});
