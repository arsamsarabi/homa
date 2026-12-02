import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const settings = { homeTz: 'UTC', secondaryCalendar: 'none' };
const directory = [
  { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  { id: 'u3', name: 'Carol', email: 'carol@example.com' },
  { id: 'u1', name: 'Ada', email: 'ada@example.com' },
];

type Calls = { method: string; path: string; body?: unknown }[];

function fake(opts: { grants?: unknown[]; followers?: unknown[] }) {
  const calls: Calls = [];
  const base = signedInWith(settings);
  const api = async (url: URL, req: Request): Promise<Response> => {
    if (url.pathname === '/api/people') return json(directory);
    if (url.pathname === '/api/settings' && req.method === 'PATCH') {
      calls.push({ method: 'PATCH', path: url.pathname, body: await req.json() });
      return json({ ...settings, sharingPreset: 'read', showShortcutHints: true });
    }
    if (url.pathname === '/api/person-grants' && req.method === 'GET') return json(opts.grants ?? []);
    if (url.pathname === '/api/followers' && req.method === 'GET') return json(opts.followers ?? []);
    if (/^\/api\/(person-grants|followers)\//.test(url.pathname)) {
      calls.push({
        method: req.method,
        path: url.pathname,
        body: req.method === 'PUT' ? await req.json() : undefined,
      });
      return req.method === 'PUT'
        ? json({ person: { id: 'u2', name: 'Bob' }, level: 'read' })
        : new Response(null, { status: 204 });
    }
    return base(url, req);
  };
  return { api, calls };
}

describe('sharing settings', () => {
  test('holds the sharing default, and General no longer does', async () => {
    const { api, calls } = fake({});
    renderApp('/settings?tab=sharing', api);
    fireEvent.click(await screen.findByRole('radio', { name: 'Event details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save sharing default' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'PATCH', path: '/api/settings', body: { sharingPreset: 'read' } }),
    );
  });

  test('General has no sharing default', async () => {
    renderApp('/settings?tab=general', fake({}).api);
    await screen.findByRole('button', { name: 'Save' });
    expect(screen.queryByText('Sharing default')).toBeNull();
  });

  test('adds a person with a level, changes a level and removes one', async () => {
    const { api, calls } = fake({ grants: [{ person: { id: 'u3', name: 'Carol' }, level: 'freebusy' }] });
    renderApp('/settings?tab=sharing', api);
    const list = await screen.findByRole('list', { name: 'People' });
    expect(await within(list).findByText('Carol')).toBeTruthy();

    // The picker offers neither yourself nor people already listed.
    const picker = (await screen.findByLabelText('Add a person')) as HTMLSelectElement;
    await waitFor(() => expect(picker.options.length).toBe(2));
    expect([...picker.options].map((o) => o.text)).toEqual(['Choose…', 'Bob']);
    fireEvent.change(picker, { target: { value: 'u2' } });
    fireEvent.change(screen.getByLabelText('Level for new person'), { target: { value: 'read' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'PUT', path: '/api/person-grants/u2', body: { level: 'read' } }),
    );

    fireEvent.change(within(list).getByLabelText('Level for Carol'), { target: { value: 'none' } });
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'PUT', path: '/api/person-grants/u3', body: { level: 'none' } }),
    );

    fireEvent.click(within(list).getByRole('button', { name: 'Remove Carol' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'DELETE', path: '/api/person-grants/u3', body: undefined }),
    );
  });

  test('lists followers with level and date; removal asks first', async () => {
    const { api, calls } = fake({
      followers: [{ person: { id: 'u2', name: 'Bob' }, level: 'freebusy', createdAt: '2026-11-20T10:00:00Z' }],
    });
    renderApp('/settings?tab=sharing', api);
    const list = await screen.findByRole('list', { name: 'Who follows you' });
    expect(await within(list).findByText('Bob')).toBeTruthy();
    expect(within(list).getByText('Free/busy')).toBeTruthy();
    expect(within(list).getByText(/^Since /)).toBeTruthy();

    fireEvent.click(within(list).getByRole('button', { name: 'Remove Bob as a follower' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove Bob as a follower?' });
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', path: '/api/followers/u2', body: undefined }));
  });

  test('shows an empty state when nobody follows you', async () => {
    renderApp('/settings?tab=sharing', fake({}).api);
    expect(await screen.findByText('Nobody follows you yet.')).toBeTruthy();
  });
});
