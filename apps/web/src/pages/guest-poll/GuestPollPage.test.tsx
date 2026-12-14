import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
  mode: 'slots',
  window: null,
  trip: null,
  day: null,
  deadline: null,
  quorum: null,
  holds: false,
  calendarId: null,
  finalSlotId: null,
  finalStart: null,
  finalEnd: null,
  organizer: { id: null, name: 'Ada' },
  slots,
  participants: [cy],
  answers: [],
  results: [],
  marks: [],
  candidates: [],
  busy: null,
  me: { participantId: 'pg', organizer: false },
  createdAt: '2030-11-01T00:00:00Z',
  guest: { name: 'Cy', email: null, canRegister: true },
  ...over,
});

/** The instance, signed out, and `api` for everything else; any other call is recorded as unexpected. */
const guestApi =
  (
    api: (url: URL, req: Request) => Response | undefined | Promise<Response | undefined>,
    unexpected: string[] = [],
  ): FakeApi =>
  async (url, req) => {
    if (url.pathname === '/api/instance') return json(setUpInstance);
    if (url.pathname === '/api/auth/get-session') return json(null);
    if (url.pathname === '/api/places/geocode') return json({ error: 'Not found' }, 404);
    if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
    const res = await api(url, req);
    if (res) return res;
    unexpected.push(url.pathname);
    return json({ error: `unexpected ${url.pathname}` }, 404);
  };

/** Answers GET /api/guest/polls/tok with `poll`. */
const serving =
  (poll: GuestPoll): ((url: URL) => Response | undefined) =>
  (url) =>
    url.pathname === '/api/guest/polls/tok' ? json(poll) : undefined;

describe('guest poll page', () => {
  test('a guest without a name types one first, then sees the ballot with the title focused', async () => {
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
        return url.pathname === '/api/guest/polls/tok' ? json(poll) : undefined;
      }),
    );
    expect(await screen.findByRole('heading', { name: "What's your name?" })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Save my answer' })).toBeTruthy();
    expect(names).toEqual([{ name: 'Cy' }]);
    const title = screen.getByRole('heading', { level: 1, name: 'Book club' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByText('Ada asks when you can do this')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  test('saving sends the ranked answer and offers an account when the guest may register', async () => {
    const sent: unknown[] = [];
    renderApp(
      '/p/tok',
      guestApi(async (url, req) => {
        if (url.pathname === '/api/guest/polls/tok/answers') {
          sent.push(await req.json());
          return json(guestPoll({ participants: [{ ...cy, responded: true }] }));
        }
        return serving(guestPoll())(url);
      }),
    );
    const unranked = await screen.findByRole('list', { name: 'Not ranked yet' });
    const fri = within(unranked)
      .getByText(/Fri, Dec 6/, { selector: 'p' })
      .closest('li') as HTMLElement;
    fireEvent.click(within(fri).getByRole('button', { name: 'Rank' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    expect(await screen.findByText('Keep this poll and its event in your own calendar')).toBeTruthy();
    expect(sent).toEqual([{ ranked: ['s1'], cannot: [] }]);
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe('/sign-up?invite=tok');
  });

  test('a guest paints a trip with no prefill, and saves through their link', async () => {
    const sent: unknown[] = [];
    const unexpected: string[] = [];
    const trip = guestPoll({
      mode: 'trip',
      durationMinutes: 1440,
      window: { from: '2031-08-01', to: '2031-08-03' },
      trip: { minNights: 1, maxNights: 1, startDays: null, weekend: false },
      slots: [],
    });
    renderApp(
      '/p/tok',
      guestApi(async (url, req) => {
        if (url.pathname === '/api/guest/polls/tok/marks') {
          sent.push(await req.json());
          return json(trip);
        }
        return serving(trip)(url);
      }, unexpected),
    );
    fireEvent.click(await screen.findByRole('gridcell', { name: 'Fri 1 Aug: not set' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    await waitFor(() => expect(sent).toEqual([{ marks: [{ at: '2031-07-31T23:00:00.000Z', level: 'free' }] }]));
    expect(screen.getAllByRole('gridcell')).toHaveLength(3);
    expect(unexpected).toEqual([]);
  });

  test('no account card when the guest may not register', async () => {
    renderApp(
      '/p/tok',
      guestApi(
        serving(
          guestPoll({
            participants: [{ ...cy, responded: true }],
            guest: { name: 'Cy', email: null, canRegister: false },
          }),
        ),
      ),
    );
    await screen.findByRole('button', { name: 'Save my answer' });
    expect(screen.queryByText('Keep this poll and its event in your own calendar')).toBeNull();
  });

  test('guests see the results and everyone’s answers, without any signed-in call', async () => {
    const unexpected: string[] = [];
    const ben = { ...cy, id: 'pb', guest: false, name: 'Ben', responded: true };
    renderApp(
      '/p/tok',
      guestApi(
        serving(
          guestPoll({
            participants: [cy, ben],
            answers: [{ participantId: 'pb', ranked: ['s2'], cannot: ['s1'] }],
            results: [
              {
                slotId: 's2',
                points: 2,
                canMake: ['pb'],
                cannot: [],
                unranked: ['pg'],
                eligible: true,
                requiredCannot: [],
                needed: 1,
              },
              {
                slotId: 's1',
                points: 0,
                canMake: [],
                cannot: ['pb'],
                unranked: ['pg'],
                eligible: false,
                requiredCannot: [],
                needed: 1,
              },
            ],
          }),
        ),
        unexpected,
      ),
    );
    expect(await screen.findByRole('heading', { level: 2, name: 'Results' })).toBeTruthy();
    expect(screen.getByText(/Recommended: Sat, Dec 7/)).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: /Ben/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Pick/ })).toBeNull();
    expect(unexpected).toEqual([]);
  });

  test('a guest sees the same view tabs, opened by the view search param', async () => {
    renderApp('/p/tok?view=people', guestApi(serving(guestPoll({ status: 'closed' }))));
    const people = await screen.findByRole('tab', { name: 'People' });
    expect(people.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Best times' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Calendar' })).toBeTruthy();
  });

  test('a closed poll says answers are closed, with no ballot', async () => {
    renderApp('/p/tok', guestApi(serving(guestPoll({ status: 'closed' }))));
    expect(await screen.findByText('Answers are closed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save my answer' })).toBeNull();
  });

  test('a cancelled poll says so, with no ballot', async () => {
    renderApp('/p/tok', guestApi(serving(guestPoll({ status: 'cancelled' }))));
    expect(await screen.findByText('This poll was cancelled.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save my answer' })).toBeNull();
  });

  test('a finalized poll shows its time and the .ics link', async () => {
    renderApp(
      '/p/tok',
      guestApi(
        serving(
          guestPoll({
            status: 'finalized',
            finalSlotId: 's1',
            finalStart: '2030-12-06T19:00:00Z',
            finalEnd: '2030-12-06T20:30:00Z',
          }),
        ),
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
});

describe('join poll page', () => {
  const info = (status = 'open'): Response => json({ title: 'Book club', organizer: 'Ada', status });
  /** The share link `jt`: GET answers `get`, POST records the body and answers `post`. */
  const joinApi =
    (get: () => Response, post: (body: unknown) => Response = () => json({ error: 'no' }, 500)) =>
    async (url: URL, req: Request): Promise<Response | undefined> =>
      url.pathname === '/api/guest/join/jt'
        ? req.method === 'GET'
          ? get()
          : post(await req.json())
        : url.pathname === '/api/guest/polls/tok2'
          ? json(guestPoll())
          : undefined;

  test('joining with an email that was sent goes to the new personal link, focused, and says it was emailed', async () => {
    const joined: unknown[] = [];
    renderApp(
      '/p/join/jt',
      guestApi(
        joinApi(info, (body) => {
          joined.push(body);
          return json({ token: 'tok2', emailed: true });
        }),
      ),
    );
    expect(await screen.findByRole('heading', { name: 'Join Book club' })).toBeTruthy();
    expect(screen.getByText('Ada asks when you can do this')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Email (optional)' }), {
      target: { value: 'cy@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const note = await screen.findByRole('status');
    expect(note.textContent).toContain('Bookmark this page to change your answer later.');
    expect(note.textContent).toContain('We emailed you this link too.');
    expect(joined).toEqual([{ name: 'Cy', email: 'cy@example.com' }]);
    const title = await screen.findByRole('heading', { level: 1, name: 'Book club' });
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  test('an email that wasn’t sent only asks to bookmark', async () => {
    renderApp('/p/join/jt', guestApi(joinApi(info, () => json({ token: 'tok2', emailed: false }))));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Email (optional)' }), {
      target: { value: 'cy@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Bookmark this page to change your answer later.')).toBeTruthy();
    expect(screen.queryByText(/We emailed you/)).toBeNull();
  });

  test.each([
    ['closed', 'Answers are closed.'],
    ['finalized', 'This poll is already set.'],
    ['cancelled', 'This poll was cancelled.'],
  ])('a %s poll says so and shows no form', async (status, text) => {
    renderApp('/p/join/jt', guestApi(joinApi(() => info(status))));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Book club' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  test('a dead share link says so up front', async () => {
    renderApp('/p/join/jt', guestApi(joinApi(() => json({ error: 'nope' }, 404))));
    expect(
      await screen.findByText("This link doesn't work any more. Ask the person who sent it for a new one."),
    ).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  test('a link that dies before joining, and too many tries, say so', async () => {
    let status = 404;
    renderApp('/p/join/jt', guestApi(joinApi(info, () => json({ error: 'nope' }, status))));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'Cy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText("This link doesn't work any more. Ask the person who sent it for a new one."),
    ).toBeTruthy();
    status = 429;
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Too many tries. Wait a little and try again.')).toBeTruthy();
  });

  test('a guest sees a map only when the place has coordinates', async () => {
    renderApp('/p/tok', guestApi(serving(guestPoll({ location: 'The library' }))));
    expect(await screen.findByText('The library')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open in maps' })).toBeNull();
  });

  test('a guest sees Open in maps when coordinates are stored', async () => {
    renderApp(
      '/p/tok',
      guestApi(serving(guestPoll({ location: 'The library', locationLat: 51.5, locationLng: -0.12 }))),
    );
    expect(await screen.findByRole('button', { name: 'Open in maps' })).toBeTruthy();
  });
});
