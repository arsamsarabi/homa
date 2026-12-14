import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Poll } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const user = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' });
const slots = [
  { id: 's1', start: '2030-12-06T19:00:00Z', end: '2030-12-06T20:30:00Z' },
  { id: 's2', start: '2030-12-07T18:00:00Z', end: '2030-12-07T19:30:00Z' },
  { id: 's3', start: '2030-12-10T19:00:00Z', end: '2030-12-10T20:30:00Z' },
];
const poll: Poll = {
  id: 'p1',
  title: 'Book club',
  description: null,
  location: null,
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
  organizer: { id: 'u-ada', name: 'Ada' },
  slots,
  participants: [
    {
      id: 'pa',
      userId: 'u-ada',
      guest: false,
      name: 'Ada',
      email: null,
      required: true,
      responded: false,
      holds: false,
    },
    {
      id: 'pb',
      userId: 'u-bob',
      guest: false,
      name: 'Bob',
      email: null,
      required: false,
      responded: false,
      holds: false,
    },
  ],
  answers: [],
  results: slots.map((s) => ({
    slotId: s.id,
    points: 0,
    canMake: [],
    cannot: [],
    unranked: ['pa', 'pb'],
    eligible: false,
    requiredCannot: [],
    needed: 2,
  })),
  marks: [],
  candidates: [],
  busy: null,
  me: { participantId: 'pb', organizer: false },
  createdAt: '2030-11-01T00:00:00Z',
};

describe('poll page', () => {
  test('shows a map only when the place has coordinates', async () => {
    renderApp('/polls/p1', (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [] });
      if (url.pathname === '/api/polls/p1') return json({ ...poll, location: 'The library' });
      return user(url, req);
    });
    expect(await screen.findByText(/The library/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open in maps' })).toBeNull();
  });

  test('shows Open in maps when coordinates are stored', async () => {
    renderApp('/polls/p1', (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [] });
      if (url.pathname === '/api/polls/p1')
        return json({ ...poll, location: 'The library', locationLat: 51.5, locationLng: -0.12 });
      return user(url, req);
    });
    expect(await screen.findByRole('button', { name: 'Open in maps' })).toBeTruthy();
  });

  test('a deleted account’s place is named "Deleted account"', async () => {
    const gone = { ...poll.participants[1], id: 'pc', userId: null, guest: true, name: '', deleted: true };
    const withGone = { ...poll, participants: [...poll.participants, gone] } as Poll;
    renderApp('/polls/p1', (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [] });
      if (url.pathname === '/api/polls/p1') return json(withGone);
      return user(url, req);
    });
    expect((await screen.findAllByText('Deleted account')).length).toBeGreaterThan(0);
  });

  test('the ballot starts with clashes under can’t, ranks with buttons and saves the answer', async () => {
    const sent: unknown[] = [];
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: ['s2'] });
      if (url.pathname === '/api/polls/p1/answers') {
        sent.push(await req.json());
        return json(poll);
      }
      if (url.pathname === '/api/polls/p1') return json(poll);
      return user(url, req);
    });
    const cannot = await screen.findByRole('list', { name: "Can't make it" });
    await waitFor(() => expect(within(cannot).getByText(/Sat, Dec 7/, { selector: 'p' })).toBeTruthy());
    expect(within(cannot).getByText('Busy in your calendar')).toBeTruthy();

    const unranked = screen.getByRole('list', { name: 'Not ranked yet' });
    const row = (d: RegExp): HTMLElement =>
      within(unranked).getByText(d, { selector: 'p' }).closest('li') as HTMLElement;
    const [tue, fri] = [row(/Tue, Dec 10/), row(/Fri, Dec 6/)];
    fireEvent.click(within(tue).getByRole('button', { name: 'Rank' }));
    fireEvent.click(within(fri).getByRole('button', { name: 'Rank' }));
    fireEvent.click(screen.getByRole('button', { name: /Move Fri, Dec 6.* up/ }));
    const order = screen.getByRole('list', { name: 'Your order' });
    expect(
      within(order)
        .getAllByRole('listitem')
        .map((li) => li.textContent?.match(/\w{3}, Dec \d+/)?.[0]),
    ).toEqual(['Fri, Dec 6', 'Tue, Dec 10']);

    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    await waitFor(() => expect(sent).toEqual([{ ranked: ['s1', 's3'], cannot: ['s2'], holds: false }]));
  });

  test('a member can hold their ranked times, and the save sends it', async () => {
    const sent: unknown[] = [];
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [] });
      if (url.pathname === '/api/polls/p1/answers') {
        sent.push(await req.json());
        return json(poll);
      }
      if (url.pathname === '/api/polls/p1') return json(poll);
      return user(url, req);
    });
    fireEvent.click(await screen.findByRole('switch', { name: 'Hold my ranked times' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    await waitFor(() => expect(sent).toEqual([{ ranked: [], cannot: [], holds: true }]));
  });

  test('the organizer sees results and picks a time', async () => {
    const sent: { path: string; body: unknown }[] = [];
    const mine: Poll = {
      ...poll,
      me: { participantId: 'pa', organizer: true },
      results: [
        {
          ...(poll.results[0] as Poll['results'][number]),
          points: 3,
          canMake: ['pa', 'pb'],
          unranked: [],
          eligible: true,
        },
        ...poll.results.slice(1),
      ],
    };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/finalize') {
        sent.push({ path: url.pathname, body: await req.json() });
        return json({
          ...mine,
          status: 'finalized',
          finalSlotId: 's1',
          finalStart: slots[0]?.start ?? null,
          finalEnd: slots[0]?.end ?? null,
        });
      }
      if (url.pathname === '/api/polls/p1') return json(mine);
      if (url.pathname === '/api/calendars')
        return json([
          {
            id: 'c1',
            name: 'Personal',
            color: '#228be6',
            connectionId: null,
            readOnly: false,
            hidden: false,
            remoteMissing: false,
            access: 'owner',
            owner: { id: 'u-ada', name: 'Ada' },
            createdAt: '2030-01-01T00:00:00Z',
            updatedAt: '2030-01-01T00:00:00Z',
          },
        ]);
      return user(url, req);
    });
    expect(await screen.findByText(/Recommended: Fri, Dec 6/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Pick Fri, Dec 6/ }));
    const modal = await screen.findByRole('dialog', { name: 'Set the time' });
    expect(within(modal).getByText('1 other person gets it in their calendar.')).toBeTruthy();
    await waitFor(() =>
      expect((within(modal).getByRole('button', { name: 'Set the time' }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(within(modal).getByRole('button', { name: 'Set the time' }));
    await waitFor(() =>
      expect(sent).toEqual([{ path: '/api/polls/p1/finalize', body: { slotId: 's1', calendarId: 'c1' } }]),
    );
  });
});

// A trip poll: 1–5 Aug 2031 in London, 2 nights. Cells are London midnights (23:00 UTC the day before).
const day = (d: number): string => new Date(Date.UTC(2031, 7, d) - 3_600_000).toISOString();
const candidate = (d: number, over: Partial<Poll['candidates'][number]> = {}): Poll['candidates'][number] => ({
  start: day(d),
  end: day(d + 3),
  nights: 2,
  points: 1,
  free: ['pa'],
  maybe: [],
  cannot: [],
  unknown: ['pb'],
  eligible: true,
  requiredCannot: [],
  needed: 2,
  ...over,
});
const trip: Poll = {
  ...poll,
  title: 'Lake trip',
  durationMinutes: 1440,
  mode: 'trip',
  window: { from: '2031-08-01', to: '2031-08-05' },
  trip: { minNights: 2, maxNights: 2, startDays: null, weekend: false },
  slots: [],
  results: [],
  participants: poll.participants.map((x) => (x.id === 'pa' ? { ...x, responded: true } : x)),
  marks: [{ participantId: 'pa', levels: 'ffm--' }],
  candidates: [candidate(1), candidate(2, { eligible: false, requiredCannot: ['pa'], cannot: ['pa'], free: [] })],
};
const calendars = [
  {
    id: 'c1',
    name: 'Personal',
    color: '#228be6',
    connectionId: null,
    readOnly: false,
    hidden: false,
    remoteMissing: false,
    access: 'owner',
    owner: { id: 'u-ada', name: 'Ada' },
    createdAt: '2030-01-01T00:00:00Z',
    updatedAt: '2030-01-01T00:00:00Z',
  },
];

describe('trip poll page', () => {
  test('you paint your days: prefill shows as can’t until you answer, and save sends every set cell', async () => {
    const sent: unknown[] = [];
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [], cells: [day(3)] });
      if (url.pathname === '/api/polls/p1/marks') {
        sent.push(await req.json());
        return json(trip);
      }
      if (url.pathname === '/api/polls/p1') return json(trip);
      return user(url, req);
    });
    const levels = await screen.findByRole('radiogroup', { name: 'Paint as' });
    for (const name of ['Free', 'Maybe', "Can't", 'Clear'])
      expect(within(levels).getByRole('radio', { name })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('gridcell', { name: "Sun 3 Aug: can't" })).toBeTruthy());
    fireEvent.click(screen.getByRole('gridcell', { name: 'Fri 1 Aug: not set' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark the rest free' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const { marks } = sent[0] as { marks: { at: string; level: string }[] };
    expect([...marks].sort((a, b) => a.at.localeCompare(b.at))).toEqual([
      { at: day(1), level: 'free' },
      { at: day(2), level: 'free' },
      { at: day(3), level: 'cannot' },
      { at: day(4), level: 'free' },
      { at: day(5), level: 'free' },
    ]);
  });

  test('clearing everything disables Save, and a level key says which level is picked', async () => {
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [], cells: [] });
      if (url.pathname === '/api/polls/p1') return json(trip);
      return user(url, req);
    });
    const save = (await screen.findByRole('button', { name: 'Save my answer' })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const first = await screen.findByRole('gridcell', { name: 'Fri 1 Aug: not set' });
    fireEvent.click(first);
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    await waitFor(() => expect(save.disabled).toBe(true));
    fireEvent.keyDown(first, { key: '2' });
    expect(useAnnouncer.getState()).toMatchObject({ message: 'Painting as Maybe', toast: false });
  });

  test('a window poll names its zone in the hint and reads results in it', async () => {
    const window: Poll = {
      ...trip,
      mode: 'window',
      durationMinutes: 60,
      tz: 'America/New_York',
      window: { from: '2031-08-01', to: '2031-08-02' },
      trip: null,
      day: { from: 9 * 60, to: 11 * 60 },
      marks: [],
      candidates: [candidate(1, { start: '2031-08-01T13:00:00Z', end: '2031-08-01T14:00:00Z', nights: null })],
    };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [], cells: [] });
      if (url.pathname === '/api/polls/p1') return json(window);
      return user(url, req);
    });
    expect(await screen.findByText(/Times are in America\/New_York/)).toBeTruthy();
    expect(await screen.findByText(/Recommended: Fri, Aug 1, 0?9:00/)).toBeTruthy();
  });

  test('your saved marks show on load, not the prefill', async () => {
    const mine: Poll = { ...trip, me: { participantId: 'pa', organizer: true } };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [], cells: [day(3)] });
      if (url.pathname === '/api/polls/p1') return json(mine);
      if (url.pathname === '/api/calendars') return json(calendars);
      return user(url, req);
    });
    expect(await screen.findByRole('gridcell', { name: 'Fri 1 Aug: free' })).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: 'Sun 3 Aug: maybe' })).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: 'Mon 4 Aug: not set' })).toBeTruthy();
  });

  test('results list the best trips, ten at a time, with who is free and why a trip is out', async () => {
    const many: Poll = {
      ...trip,
      candidates: [
        candidate(1, { free: ['pa'], maybe: ['pb'], unknown: [] }),
        candidate(2, { eligible: false, requiredCannot: ['pa'], cannot: ['pa'], free: [] }),
        ...Array.from({ length: 10 }, (_, i) => candidate(1, { nights: i + 3, end: day(i + 5) })),
      ],
    };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/prefill') return json({ cannot: [], cells: [] });
      if (url.pathname === '/api/polls/p1') return json(many);
      return user(url, req);
    });
    const table = await screen.findByRole('table', { name: 'Best times' });
    const rows = (): HTMLElement[] => within(table).getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(10);
    const first = rows()[0] as HTMLElement;
    expect(within(first).getByText('Fri 1 Aug – Sun 3 Aug · 2 nights')).toBeTruthy();
    expect(within(first).getByText('Ada (required)')).toBeTruthy();
    expect(within(first).getByText('Bob')).toBeTruthy();
    expect(within(rows()[1] as HTMLElement).getByText("Not possible: Ada can't")).toBeTruthy();
    expect(within(table).queryByRole('button', { name: /^Pick / })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(rows()).toHaveLength(12);
  });

  test('the organizer picks a trip, and the modal sends its start and nights', async () => {
    const sent: unknown[] = [];
    const mine: Poll = {
      ...trip,
      status: 'closed',
      me: { participantId: 'pa', organizer: true },
      candidates: [candidate(1, { free: ['pa'], maybe: ['pb'], unknown: [] })],
    };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1/finalize') {
        sent.push(await req.json());
        return json({
          ...mine,
          status: 'finalized',
          finalStart: '2031-08-01T00:00:00Z',
          finalEnd: '2031-08-04T00:00:00Z',
        });
      }
      if (url.pathname === '/api/polls/p1') return json(mine);
      if (url.pathname === '/api/calendars') return json(calendars);
      return user(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Pick Fri 1 Aug – Sun 3 Aug · 2 nights' }));
    const modal = await screen.findByRole('dialog', { name: 'Set the time' });
    expect(within(modal).getByText('Fri 1 Aug – Sun 3 Aug · 2 nights')).toBeTruthy();
    expect(within(modal).getByText('1 other person gets it in their calendar.')).toBeTruthy();
    await waitFor(() =>
      expect((within(modal).getByRole('button', { name: 'Set the time' }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(within(modal).getByRole('button', { name: 'Set the time' }));
    await waitFor(() => expect(sent).toEqual([{ start: day(1), nights: 2, calendarId: 'c1' }]));
  });

  test('a finalized trip shows its days, read in UTC', async () => {
    const done: Poll = {
      ...trip,
      status: 'finalized',
      finalStart: '2031-08-01T00:00:00Z',
      finalEnd: '2031-08-04T00:00:00Z',
    };
    renderApp('/polls/p1', async (url, req) => {
      if (url.pathname === '/api/polls/p1') return json(done);
      return user(url, req);
    });
    expect(await screen.findByText('Set for Fri 1 Aug – Sun 3 Aug · 2 nights')).toBeTruthy();
  });
});
