import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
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
  marks: [],
  candidates: [],
  busy: null,
  me: { participantId: 'pa', organizer: true },
  createdAt: '2030-11-01T00:00:00Z',
};

type Call = { method: string; path: string; body?: unknown };

/** Opens the editor on `p`; `api` answers first, then the poll and the signed-in defaults. */
async function openEditor(p: Poll, api: FakeApi = () => json({ error: 'no' }, 404)): Promise<Call[]> {
  const calls: Call[] = [];
  renderApp('/polls/p1', async (url, req) => {
    if (url.pathname.startsWith('/api/polls/p1')) {
      calls.push({
        method: req.method,
        path: url.pathname,
        body: req.method === 'PATCH' ? await req.json() : undefined,
      });
      if (url.pathname === '/api/polls/p1') return json(p);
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

  test('a removed guest is sent in removeGuests, not just left out', async () => {
    const calls = await openEditor(poll);
    const d = await drawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Remove Cy' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
        people: [{ userId: 'u-bob', required: false }],
        removeGuests: ['pc'],
      }),
    );
  });

  test('saving without removing anyone sends no removeGuests', async () => {
    const calls = await openEditor(poll);
    const d = await drawer();
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).not.toHaveProperty('removeGuests');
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

const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Opens the editor for a new poll; `bodies` collects what is POSTed to /polls. */
async function newEditor(): Promise<unknown[]> {
  const bodies: unknown[] = [];
  renderApp('/polls', async (url, req) => {
    if (url.pathname === '/api/polls' && req.method === 'POST') {
      bodies.push(await req.json());
      return json({ error: 'stop' }, 400);
    }
    return url.pathname.startsWith('/api/polls') ? json([]) : user(url, req);
  });
  fireEvent.click(await screen.findByRole('button', { name: 'New poll' }));
  return bodies;
}
const newDrawer = (): Promise<HTMLElement> => screen.findByRole('dialog', { name: 'New poll' });
const kind = (d: HTMLElement, name: string): void => {
  fireEvent.click(within(d).getByRole('radio', { name }));
};

describe('poll editor kinds', () => {
  test('Trip hides the times and shows the trip fields', async () => {
    await newEditor();
    const d = await newDrawer();
    expect(within(d).getByRole('radiogroup', { name: 'Kind of poll' })).toBeTruthy();
    expect(within(d).getByLabelText('Add a time')).toBeTruthy();
    kind(d, 'Trip');
    expect(within(d).queryByLabelText('Add a time')).toBeNull();
    expect(within(d).queryByRole('button', { name: 'Suggest times' })).toBeNull();
    for (const l of ['First day', 'Last day', 'Nights from', 'Nights to'])
      expect(within(d).getByLabelText(new RegExp(`^${l}\\b`))).toBeTruthy();
    expect(within(d).getAllByRole('checkbox', { checked: true }).length).toBeGreaterThanOrEqual(7);
    expect(within(d).getByRole('switch', { name: 'Must include a weekend' })).toBeTruthy();
    expect(within(d).queryByRole('checkbox', { name: /Hold these times/ })).toBeNull();
  });

  test('saving a trip poll sends its window and rules', async () => {
    const bodies = await newEditor();
    const d = await newDrawer();
    kind(d, 'Trip');
    fireEvent.change(within(d).getByLabelText(/^Title\b/), { target: { value: 'Summer' } });
    fireEvent.click(within(d).getByRole('switch', { name: 'Must include a weekend' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(bodies.length).toBe(1));
    expect(bodies[0]).toMatchObject({
      mode: 'trip',
      window: { from: day(7), to: day(37) },
      trip: { minNights: 2, maxNights: 4, startDays: null, weekend: true },
      day: null,
      slots: [],
      holds: false,
      durationMinutes: 1440,
    });
  });

  test('a window poll sends daily hours; a window past 31 days is refused', async () => {
    const bodies = await newEditor();
    const d = await newDrawer();
    kind(d, 'Window');
    expect(within(d).getByRole('button', { name: /Length/ })).toBeTruthy();
    expect((within(d).getByRole('combobox', { name: /^From\b/ }) as HTMLInputElement).value).toBe('07:00');
    expect((within(d).getByRole('combobox', { name: /^To\b/ }) as HTMLInputElement).value).toBe('23:00');
    fireEvent.change(within(d).getByLabelText(/^Title\b/), { target: { value: 'Dinner' } });
    fireEvent.change(within(d).getByLabelText(/^Last day\b/), { target: { value: day(60) } });
    fireEvent.click(within(d).getByRole('button', { name: 'Save draft' }));
    expect(await within(d).findByText('At most 31 days.')).toBeTruthy();
    expect(bodies.length).toBe(0);
    fireEvent.change(within(d).getByLabelText(/^Last day\b/), { target: { value: day(14) } });
    fireEvent.click(within(d).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(bodies.length).toBe(1));
    expect(bodies[0]).toMatchObject({
      mode: 'window',
      window: { from: day(7), to: day(14) },
      day: { from: 420, to: 1380 },
      trip: null,
      slots: [],
      holds: false,
      durationMinutes: 60,
    });
  });

  test('the daily hours are half-hour choices that can end at 24:00', async () => {
    const bodies = await newEditor();
    const d = await newDrawer();
    kind(d, 'Window');
    fireEvent.click(within(d).getByRole('combobox', { name: /^From\b/ }));
    expect(within(d).getByRole('option', { name: '23:30' })).toBeTruthy();
    expect(within(d).queryByRole('option', { name: '24:00' })).toBeNull();
    fireEvent.click(within(d).getByRole('combobox', { name: /^To\b/ }));
    expect(within(d).queryByRole('option', { name: '00:00' })).toBeNull();
    fireEvent.click(within(d).getByRole('option', { name: '24:00' }));
    fireEvent.change(within(d).getByLabelText(/^Title\b/), { target: { value: 'Dinner' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(bodies.length).toBe(1));
    expect(bodies[0]).toMatchObject({ day: { from: 420, to: 1440 } });
  });

  test('a trip with no start day says so once, by the weekday chips', async () => {
    const bodies = await newEditor();
    const d = await newDrawer();
    kind(d, 'Trip');
    fireEvent.change(within(d).getByLabelText(/^Title\b/), { target: { value: 'Summer' } });
    for (const box of within(d).getAllByRole('checkbox', { checked: true })) fireEvent.click(box);
    fireEvent.click(within(d).getByRole('button', { name: 'Save draft' }));
    expect(await within(d).findAllByText('Pick at least one start day.')).toHaveLength(1);
    expect(
      within(d)
        .getByLabelText(/^Nights from\b/)
        .getAttribute('aria-invalid'),
    ).not.toBe('true');
    expect(bodies.length).toBe(0);
  });

  const sentTrip: Poll = {
    ...poll,
    mode: 'trip',
    durationMinutes: 1440,
    window: { from: '2031-08-01', to: '2031-09-01' },
    trip: { minNights: 2, maxNights: 4, startDays: null, weekend: false },
    slots: [],
  };

  test('an open poll cannot change kind or days, and says so', async () => {
    await openEditor(sentTrip);
    const d = await drawer();
    expect((within(d).getByRole('radio', { name: 'Times' }) as HTMLInputElement).disabled).toBe(true);
    expect((within(d).getByLabelText(/^First day\b/) as HTMLInputElement).disabled).toBe(true);
    expect((within(d).getByLabelText(/^Nights to\b/) as HTMLInputElement).disabled).toBe(true);
    expect(within(d).getByText('The kind and the days can’t change once the poll is sent')).toBeTruthy();
  });

  test('editing an open trip poll sends no mode, window, trip, day or length', async () => {
    const calls = await openEditor(sentTrip);
    const d = await drawer();
    fireEvent.change(within(d).getByLabelText(/^Title\b/), { target: { value: 'Summer 2' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH')?.body as Record<string, unknown>;
    expect(body).toMatchObject({ title: 'Summer 2' });
    for (const k of ['mode', 'window', 'trip', 'day', 'durationMinutes', 'tz', 'slots'])
      expect(body).not.toHaveProperty(k);
  });
});
