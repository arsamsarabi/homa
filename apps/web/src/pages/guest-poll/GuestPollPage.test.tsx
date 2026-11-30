import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { GuestPoll } from '@/schemas';
import { type FakeApi, json, renderApp, setUpInstance } from '@/testing/renderApp';

const slots = [
  { id: 's1', start: '2030-12-06T19:00:00Z', end: '2030-12-06T20:30:00Z' },
  { id: 's2', start: '2030-12-07T18:00:00Z', end: '2030-12-07T19:30:00Z' },
];
const cy = {
  id: 'pg',
  userId: null,
  guest: true,
  name: 'Cy',
  email: null,
  required: false,
  responded: false,
  holds: false,
};
const guestPoll = (over: Partial<GuestPoll> = {}): GuestPoll => ({
  id: 'p1',
  title: 'Book club',
  description: null,
  location: 'The library',
  durationMinutes: 90,
  tz: 'Europe/London',
  status: 'open',
  deadline: null,
  quorum: null,
  holds: false,
  calendarId: null,
  finalSlotId: null,
  organizer: { id: null, name: 'Ada' },
  slots,
  participants: [
    { id: 'pg', userId: null, guest: true, name: 'Cy', email: null, required: false, responded: false, holds: false },
  ],
  answers: [],
  results: [],
  busy: null,
  me: { participantId: 'pg', organizer: false },
  createdAt: '2030-11-01T00:00:00Z',
  guest: { name: 'Cy', email: null, canRegister: true },
  ...over,
});

/** The instance, signed out, and `api` for everything else. */
const guestApi =
  (api: FakeApi): FakeApi =>
  (url, req) =>
    url.pathname === '/api/instance'
      ? json(setUpInstance)
      : url.pathname === '/api/auth/get-session'
        ? json(null)
        : api(url, req);

describe('guest poll page', () => {
  test('a guest without a name types one first, then sees the ballot', async () => {
    const names: unknown[] = [];
    let poll = guestPoll({ guest: { name: null, email: null, canRegister: false } });
    renderApp(
      '/p/tok',
      guestApi(async (url, req) => {
        if (url.pathname === '/api/guest/polls/tok/name') {
          names.push(await req.json());
          poll = guestPoll();
          return json(poll);
        }
        if (url.pathname === '/api/guest/polls/tok') return json(poll);
        return json({ error: `unexpected ${url.pathname}` }, 404);
      }),
    );
    expect(await screen.findByRole('heading', { name: "What's your name?" })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Save my answer' })).toBeTruthy();
    expect(names).toEqual([{ name: 'Cy' }]);
    expect(screen.getByRole('heading', { level: 1, name: 'Book club' })).toBeTruthy();
    expect(screen.getByText('Ada asks when you can do this')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  test('saving sends the answer and offers an account when the guest may register', async () => {
    const sent: unknown[] = [];
    renderApp(
      '/p/tok',
      guestApi(async (url, req) => {
        if (url.pathname === '/api/guest/polls/tok/answers') {
          sent.push(await req.json());
          return json(guestPoll({ participants: [{ ...cy, responded: true }] }));
        }
        if (url.pathname === '/api/guest/polls/tok') return json(guestPoll());
        return json({ error: `unexpected ${url.pathname}` }, 404);
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Save my answer' }));
    expect(await screen.findByText('Keep this poll and its event in your own calendar')).toBeTruthy();
    expect(sent).toEqual([{ ranked: [], cannot: [] }]);
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe('/sign-up?invite=tok');
  });

  test('no account card when the guest may not register', async () => {
    renderApp(
      '/p/tok',
      guestApi((url) =>
        url.pathname === '/api/guest/polls/tok'
          ? json(
              guestPoll({
                participants: [{ ...cy, responded: true }],
                guest: { name: 'Cy', email: null, canRegister: false },
              }),
            )
          : json({ error: `unexpected ${url.pathname}` }, 404),
      ),
    );
    await screen.findByRole('button', { name: 'Save my answer' });
    expect(screen.queryByText('Keep this poll and its event in your own calendar')).toBeNull();
  });

  test('a finalized poll shows its time and the .ics link', async () => {
    renderApp(
      '/p/tok',
      guestApi((url) =>
        url.pathname === '/api/guest/polls/tok'
          ? json(guestPoll({ status: 'finalized', finalSlotId: 's1' }))
          : json({ error: `unexpected ${url.pathname}` }, 404),
      ),
    );
    expect(await screen.findByText(/^Book club is set for /)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add to my calendar' }).getAttribute('href')).toBe(
      '/api/guest/polls/tok/event.ics',
    );
    expect(screen.queryByRole('button', { name: 'Save my answer' })).toBeNull();
  });

  test('a dead link says so', async () => {
    renderApp(
      '/p/tok',
      guestApi(() => json({ error: 'Not found' }, 404)),
    );
    expect(
      await screen.findByText("This link doesn't work any more. Ask the person who sent it for a new one."),
    ).toBeTruthy();
  });

  test('joining from a share link goes to the new personal link', async () => {
    const joined: unknown[] = [];
    renderApp(
      '/p/join/jt',
      guestApi(async (url, req) => {
        if (url.pathname === '/api/guest/join/jt') {
          joined.push(await req.json());
          return json({ token: 'tok2' });
        }
        if (url.pathname === '/api/guest/polls/tok2') return json(guestPoll());
        return json({ error: `unexpected ${url.pathname}` }, 404);
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Join the poll' })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Email (optional)' }), {
      target: { value: 'cy@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Bookmark this page to change your answer later.')).toBeTruthy();
    await waitFor(() => expect(joined).toEqual([{ name: 'Cy', email: 'cy@example.com' }]));
    expect(screen.getByRole('heading', { level: 1, name: 'Book club' })).toBeTruthy();
  });
});
