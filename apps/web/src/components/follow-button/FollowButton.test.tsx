import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { sharedCalendar } from '@/testing/calendars';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const directory = [
  { id: 'u1', name: 'Ada', email: 'ada@example.com' },
  { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  { id: 'u3', name: 'Carol', email: 'carol@example.com' },
];

type Call = { method: string; path: string };

function fake(follows: unknown[]) {
  const calls: Call[] = [];
  const api = (url: URL, req: Request): Response | Promise<Response> => {
    if (url.pathname === '/api/people') return json(directory);
    if (url.pathname === '/api/follows') return json(follows);
    if (url.pathname === '/api/calendars')
      return json([
        sharedCalendar({ id: 'c-bob', name: 'Bob home', access: 'read', owner: { id: 'u2', name: 'Bob' } }),
      ]);
    if (url.pathname === '/api/connections') return json([]);
    if (url.pathname.startsWith('/api/follows/')) {
      calls.push({ method: req.method, path: url.pathname });
      // Carol shares nothing with Ada.
      if (url.pathname === '/api/follows/u3') return json({ error: 'Not found' }, 404);
      return new Response(null, { status: 204 });
    }
    return signedIn(url, req);
  };
  return { api, calls };
}

describe('follow button', () => {
  test('Settings → People lists people to follow, not yourself, and explains a 404', async () => {
    const { api, calls } = fake([]);
    renderApp('/settings?tab=people', api);
    const list = await screen.findByRole('list', { name: 'Follow someone' });
    await within(list).findByText('Bob');
    expect(within(list).queryByText('Ada')).toBeNull();

    fireEvent.click(within(list).getByRole('button', { name: 'Follow Bob' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: '/api/follows/u2' }));

    fireEvent.click(within(list).getByRole('button', { name: 'Follow Carol' }));
    expect(await within(list).findByText("Carol doesn't share anything with you.")).toBeTruthy();
  });

  test('a followed person shows Following, which unfollows', async () => {
    const { api, calls } = fake([
      { person: { id: 'u2', name: 'Bob' }, hasFeed: false, createdAt: '2026-11-20T10:00:00Z' },
    ]);
    renderApp('/settings?tab=people', api);
    const list = await screen.findByRole('list', { name: 'Follow someone' });
    const button = await within(list).findByRole('button', { name: 'Follow Bob', pressed: true });
    expect(button.textContent).toBe('Following');
    fireEvent.click(button);
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', path: '/api/follows/u2' }));
  });

  test('a shared calendar card in Settings → Calendars can follow its owner', async () => {
    const { api, calls } = fake([]);
    renderApp('/settings?tab=calendars', api);
    const card = await screen.findByRole('listitem', { name: 'Shared by Bob' });
    fireEvent.click(within(card).getByRole('button', { name: 'Follow Bob' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: '/api/follows/u2' }));
  });
});
