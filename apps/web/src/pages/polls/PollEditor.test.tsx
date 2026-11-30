import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { focusManager } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Poll } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { type FakeApi, json, renderApp, signedInWith } from '@/testing/renderApp';

const user = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' });
const slots = [{ id: 's1', start: '2030-12-06T19:00:00Z', end: '2030-12-06T20:00:00Z' }];
const person = (id: string, name: string, extra: Partial<Poll['participants'][number]> = {}) => ({
  id,
  userId: `u-${name.toLowerCase()}`,
  guest: false,
  name,
  email: null,
  required: false,
  responded: false,
  holds: false,
  ...extra,
});
const guest = person('pc', 'Cy', { userId: null, guest: true, email: 'cy@example.com' });
const poll: Poll = {
  id: 'p1',
  title: 'Book club',
  description: null,
  location: null,
  durationMinutes: 60,
  tz: 'Europe/London',
  status: 'open',
  deadline: null,
  quorum: null,
  holds: false,
  calendarId: null,
  finalSlotId: null,
  organizer: { id: 'u-ada', name: 'Ada' },
  slots,
  participants: [person('pa', 'Ada', { required: true }), person('pb', 'Bob'), guest],
  answers: [],
  results: [
    {
      slotId: 's1',
      points: 0,
      canMake: [],
      cannot: [],
      unranked: ['pa', 'pb', 'pc'],
      eligible: false,
      requiredCannot: [],
      needed: 3,
    },
  ],
  busy: null,
  me: { participantId: 'pa', organizer: true },
  createdAt: '2030-11-01T00:00:00Z',
};

type Call = { method: string; path: string; body?: unknown };

/** Opens the editor on `p` (read again on each fetch when a function); `api` answers first, then the poll and the signed-in defaults. */
async function openEditor(p: Poll | (() => Poll), api: FakeApi = () => json({ error: 'no' }, 404)): Promise<Call[]> {
  const calls: Call[] = [];
  renderApp('/polls/p1', async (url, req) => {
    if (url.pathname.startsWith('/api/polls/p1')) {
      calls.push({
        method: req.method,
        path: url.pathname,
        body: req.method === 'PATCH' ? await req.json() : undefined,
      });
      if (url.pathname === '/api/polls/p1') return json(typeof p === 'function' ? p() : p);
    }
    const res = await api(url, req);
    return res.status === 404 && !url.pathname.startsWith('/api/polls') ? user(url, req) : res;
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  return calls;
}
const drawer = (): Promise<HTMLElement> => screen.findByRole('dialog', { name: 'Edit poll' });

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

describe('poll editor guests', () => {
  test('an email with no match invites a guest, sent by email; kept guests go back by guestId', async () => {
    const calls = await openEditor(poll);
    const d = await drawer();
    const search = within(d).getByRole('combobox', { name: 'Search people or circles' });
    fireEvent.click(search);
    fireEvent.change(search, { target: { value: 'sam@example.com' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Invite sam@example.com by email', hidden: true }));
    const row = within(d).getByText('sam').closest('li') as HTMLElement;
    expect(within(row).getByText('sam@example.com')).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
        people: [
          { userId: 'u-bob', required: false },
          { guestId: 'pc', required: false },
          { email: 'sam@example.com', required: false },
        ],
      }),
    );
  });

  test('a removed guest is left out', async () => {
    const calls = await openEditor(poll);
    const d = await drawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Remove Cy' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
        people: [{ userId: 'u-bob', required: false }],
      }),
    );
  });

  test('a guest who joins while the editor is open is kept on save', async () => {
    let current = poll;
    const calls = await openEditor(() => current);
    const d = await drawer();
    const dee = person('pd', 'Dee', { userId: null, guest: true });
    current = { ...poll, participants: [...poll.participants, dee] };
    const gets = calls.filter((c) => c.method === 'GET' && c.path === '/api/polls/p1').length;
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'GET' && c.path === '/api/polls/p1').length).toBeGreaterThan(gets),
    );
    fireEvent.click(within(d).getByRole('button', { name: 'Remove Cy' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
        people: [
          { userId: 'u-bob', required: false },
          { guestId: 'pd', required: false },
        ],
      }),
    );
    focusManager.setFocused(undefined);
  });

  test('when the clipboard refuses, the link shows selected to copy by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    await openEditor(poll, (url) =>
      url.pathname === '/api/polls/p1/participants/pc/link' ? json({ url: 'https://homa.test/p/new' }) : json({}, 404),
    );
    const d = await drawer();
    fireEvent.click(within(d).getByRole('button', { name: 'New link for Cy' }));
    const field = (await within(d).findByRole('textbox', { name: 'Link to copy' })) as HTMLInputElement;
    expect(field.value).toBe('https://homa.test/p/new');
    expect(field.readOnly).toBe(true);
    expect(useAnnouncer.getState()).toMatchObject({ kind: 'error' });
  });

  test('the share switch stays off and disabled when its state can’t load', async () => {
    await openEditor(poll, (url) =>
      url.pathname === '/api/polls/p1/share-link' ? json({ error: 'boom' }, 500) : json({}, 404),
    );
    const d = await drawer();
    expect(await within(d).findByText(/boom/)).toBeTruthy();
    expect((within(d).getByRole('switch', { name: /^Share link/ }) as HTMLInputElement).disabled).toBe(true);
  });

  test('copy link reads the guest’s link; new link makes another', async () => {
    const calls = await openEditor(poll, (url) =>
      url.pathname === '/api/polls/p1/participants/pc/link'
        ? json({ url: 'https://homa.test/p/abc' })
        : json({ error: 'no' }, 404),
    );
    const d = await drawer();
    const row = within(d).getByText('Cy').closest('li') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: "Copy Cy's link" }));
    await waitFor(() => expect(written).toEqual(['https://homa.test/p/abc']));
    expect(useAnnouncer.getState().message).toBe('Link copied');
    fireEvent.click(within(row).getByRole('button', { name: 'New link for Cy' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.path.endsWith('/link')).map((c) => c.method)).toEqual(['GET', 'POST']),
    );
  });

  test('the share link turns on and off', async () => {
    const calls = await openEditor(poll, (url, req) =>
      url.pathname === '/api/polls/p1/share-link' && req.method === 'POST'
        ? json({ url: 'https://homa.test/j/xyz' })
        : url.pathname === '/api/polls/p1/share-link' && req.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : json({ error: 'no' }, 404),
    );
    const d = await drawer();
    const toggle = await within(d).findByRole('switch', { name: /^Share link/ });
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/share-link'))).toBe(true));
    expect((toggle as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle);
    const field = (await within(d).findByDisplayValue('https://homa.test/j/xyz')) as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    fireEvent.click(within(d).getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(written).toEqual(['https://homa.test/j/xyz']));
    expect(within(d).getByRole('button', { name: 'New link' })).toBeTruthy();
    fireEvent.click(within(d).getByRole('switch', { name: /^Share link/ }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    await waitFor(() => expect(within(d).queryByDisplayValue('https://homa.test/j/xyz')).toBeNull());
  });

  test('a poll with its share link on starts with the switch on', async () => {
    await openEditor(poll, (url) =>
      url.pathname === '/api/polls/p1/share-link' ? json({ url: 'https://homa.test/j/on' }) : json({}, 404),
    );
    const d = await drawer();
    expect(await within(d).findByDisplayValue('https://homa.test/j/on')).toBeTruthy();
    expect((within(d).getByRole('switch', { name: /^Share link/ }) as HTMLInputElement).checked).toBe(true);
  });

  test('with no email set up, a poll with guests says to send the links yourself', async () => {
    await openEditor(poll);
    const d = await drawer();
    expect(
      await within(d).findByText("Email isn't set up on this Homa. Copy each link and send it yourself."),
    ).toBeTruthy();
  });

  test('without guests the no-email note stays away', async () => {
    await openEditor({ ...poll, participants: poll.participants.slice(0, 2) });
    const d = await drawer();
    await within(d).findByText('Bob');
    expect(within(d).queryByText(/Email isn.t set up/)).toBeNull();
  });

  test('results mark guests', async () => {
    renderApp('/polls/p1', (url, req) => (url.pathname === '/api/polls/p1' ? json(poll) : user(url, req)));
    const row = (await screen.findByRole('rowheader', { name: /Cy/ })) as HTMLElement;
    expect(within(row).getByText('guest')).toBeTruthy();
  });
});
