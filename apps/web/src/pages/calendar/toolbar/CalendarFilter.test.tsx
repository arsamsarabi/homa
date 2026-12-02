import { afterEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ownCalendar, sharedCalendar } from '@/testing/calendars';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const bob = { id: 'u2', name: 'Bob' };
const calendars = [
  ownCalendar({ id: 'c1', name: 'Personal' }),
  sharedCalendar({ id: 'c-home', name: 'Bob home', access: 'read', owner: bob, color: '#aa5500' }),
  sharedCalendar({ id: 'c-work', name: 'Bob work', access: 'freebusy', owner: bob, hidden: true }),
  sharedCalendar({ id: 'c-zed', name: 'Zed home', access: 'read', owner: { id: 'u3', name: 'Zed' } }),
];

type Call = { method: string; path: string; body?: unknown };

function fake(follows: unknown[]) {
  const calls: Call[] = [];
  let feeds = 0;
  const api = async (url: URL, req: Request): Promise<Response> => {
    if (url.pathname === '/api/calendars') return json(calendars);
    if (url.pathname === '/api/follows') return json(follows);
    if (url.pathname === '/api/occurrences' || url.pathname === '/api/connections') return json([]);
    if (req.method !== 'GET') {
      const body = req.method === 'PATCH' ? await req.json() : undefined;
      calls.push({ method: req.method, path: url.pathname, body });
      if (req.method === 'PATCH') return json(calendars.find((c) => url.pathname.endsWith(c.id)));
      if (req.method === 'POST') return json({ url: `https://homa.test/feeds/t${++feeds}.ics` });
      return new Response(null, { status: 204 });
    }
    return signedIn(url, req);
  };
  return { api, calls };
}

const openFilter = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'Calendars' }));
  return screen.findByRole('group', { name: 'People', hidden: true });
};

const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
});

describe('calendar filter: people you follow', () => {
  test('groups a followed person’s calendars under their row and shows or hides them all', async () => {
    const { api, calls } = fake([
      { person: bob, hasFeed: false, createdAt: '2026-11-20T10:00:00Z' },
      { person: { id: 'u4', name: 'Sam' }, hasFeed: false, createdAt: '2026-11-21T10:00:00Z' },
    ]);
    renderApp('/?view=agenda', api);
    const people = await openFilter();
    const toggle = within(people).getByRole('checkbox', { name: "Show Bob's calendars", hidden: true });
    // One of Bob's two calendars is shown, so the row reads as shown.
    expect((toggle as HTMLInputElement).checked).toBe(true);
    expect(within(people).getByRole('checkbox', { name: 'Bob home', hidden: true })).toBeTruthy();
    expect(within(people).getByRole('checkbox', { name: 'Bob work', hidden: true })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Shared by Bob', hidden: true })).toBeNull();
    expect(screen.getByRole('group', { name: 'Shared by Zed', hidden: true })).toBeTruthy();
    // Sam no longer shares anything with you.
    expect(within(people).getByText('Nothing shared')).toBeTruthy();
    expect(
      (within(people).getByRole('checkbox', { name: "Show Sam's calendars", hidden: true }) as HTMLInputElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(toggle);
    await waitFor(() =>
      expect(calls).toEqual([{ method: 'PATCH', path: '/api/calendars/c-home', body: { hidden: true } }]),
    );
  });

  test('unfollows from the row menu', async () => {
    const { api, calls } = fake([{ person: bob, hasFeed: false, createdAt: '2026-11-20T10:00:00Z' }]);
    renderApp('/?view=agenda', api);
    const people = await openFilter();
    fireEvent.click(within(people).getByRole('button', { name: 'Actions for Bob', hidden: true }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Unfollow Bob', hidden: true }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', path: '/api/follows/u2', body: undefined }));
  });

  test('the feed link dialog makes, copies, replaces and turns off a link', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const { api, calls } = fake([{ person: bob, hasFeed: false, createdAt: '2026-11-20T10:00:00Z' }]);
    renderApp('/?view=agenda', api);
    const people = await openFilter();
    fireEvent.click(within(people).getByRole('button', { name: 'Actions for Bob', hidden: true }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Get feed link for Bob', hidden: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Feed link for Bob' });
    expect(within(dialog).getByText(/Anyone with this link/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Get link' }));
    const input = (await within(dialog).findByRole('textbox', { name: 'Feed link' })) as HTMLInputElement;
    expect(input.value).toBe('https://homa.test/feeds/t1.ics');
    // No clipboard here (plain http): the link stays, with a hint to copy it by hand.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy' }));
    expect(await within(dialog).findByText('Select the link and copy it.')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Make a new link' }));
    expect(within(dialog).getByText(/The old link stops working/)).toBeTruthy();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace link' }));
    await waitFor(() =>
      expect((within(dialog).getByRole('textbox', { name: 'Feed link' }) as HTMLInputElement).value).toBe(
        'https://homa.test/feeds/t2.ics',
      ),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn off link' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'DELETE', path: '/api/follows/u2/feed', body: undefined }),
    );
    expect(within(dialog).queryByRole('textbox', { name: 'Feed link' })).toBeNull();
  });

  test('a link made earlier is not shown again', async () => {
    const { api } = fake([{ person: bob, hasFeed: true, createdAt: '2026-11-20T10:00:00Z' }]);
    renderApp('/?view=agenda', api);
    const people = await openFilter();
    fireEvent.click(within(people).getByRole('button', { name: 'Actions for Bob', hidden: true }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Get feed link for Bob', hidden: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Feed link for Bob' });
    expect(within(dialog).getByText('A link exists. Make a new one to see it again.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Turn off link' })).toBeTruthy();
  });
});
