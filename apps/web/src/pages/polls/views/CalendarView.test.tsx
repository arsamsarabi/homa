import { describe, expect, mock, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JSX } from 'react';
import '@/lib/i18n';
import type { FinalizePick } from '@/hooks/polls';
import type { Poll, PollCandidate } from '@/schemas';
import { type PollSelection, personColors, pollHeat } from '@/services/polls';
import { useAnnouncer } from '@/stores';
import { theme } from '@/styles';
import { json } from '@/testing/renderApp';
import { CalendarView } from './CalendarView';
import { CellPanel } from './CellPanel';

const person = (id: string, name: string): Poll['participants'][number] => ({
  id,
  userId: `u-${id}`,
  guest: false,
  name,
  email: null,
  required: false,
  responded: true,
  holds: false,
});
const NAMES = ['Ada Lovelace', 'Bob Stone', 'Cy Young', 'Di Prince', 'Ed Wood', 'Flo Rida', 'Gus Grand', 'Hal Jordan'];
const people = NAMES.map((n, i) => person(`p${i}`, n));
const base: Poll = {
  id: 'p1',
  title: 'Trip',
  description: null,
  location: null,
  durationMinutes: 60,
  tz: 'Europe/London',
  status: 'open',
  mode: 'trip',
  window: { from: '2031-08-01', to: '2031-08-03' },
  trip: { minNights: 1, maxNights: 1, startDays: null, weekend: false },
  day: null,
  deadline: null,
  quorum: null,
  holds: false,
  calendarId: null,
  finalSlotId: null,
  finalStart: null,
  finalEnd: null,
  organizer: { id: 'u-p0', name: 'Ada Lovelace' },
  slots: [],
  participants: people,
  answers: [],
  results: [],
  // Day 1: everyone free but Bob (maybe). Day 2: Ada can't. Day 3: unknown.
  marks: people.map((p, i) => ({ participantId: p.id, levels: `${i === 1 ? 'm' : 'f'}${i === 0 ? 'c' : '-'}-` })),
  candidates: [],
  busy: null,
  me: { participantId: 'p0', organizer: true },
  createdAt: '2030-11-01T00:00:00Z',
};
const candidate = (start: string, end: string): PollCandidate => ({
  start,
  end,
  nights: 1,
  points: 7.5,
  free: [],
  maybe: [],
  cannot: [],
  unknown: [],
  eligible: true,
  requiredCannot: [],
  needed: 1,
});
const trip: Poll = {
  ...base,
  candidates: [candidate('2031-07-31T23:00:00Z', '2031-08-02T23:00:00Z')],
};
const windowPoll: Poll = {
  ...base,
  mode: 'window',
  participants: people.slice(0, 2),
  window: { from: '2031-08-01', to: '2031-08-10' },
  trip: null,
  day: { from: 18 * 60, to: 19 * 60 },
  // 10 days × 2 half hours; Ada free on the first.
  marks: [{ participantId: 'p0', levels: `f${'-'.repeat(19)}` }],
};
const slotPoll: Poll = {
  ...base,
  mode: 'slots',
  participants: people.slice(0, 2),
  window: null,
  trip: null,
  durationMinutes: 90,
  slots: [
    { id: 's1', start: '2031-08-01T18:00:00Z', end: '2031-08-01T19:30:00Z' },
    { id: 's2', start: '2031-08-02T18:00:00Z', end: '2031-08-02T19:30:00Z' },
  ],
  marks: [],
  answers: [{ participantId: 'p1', ranked: ['s1'], cannot: ['s2'] }],
};

type Shown = {
  onPick: ReturnType<typeof mock>;
  onSelect: ReturnType<typeof mock>;
  urls: string[];
  rerender: (poll: Poll) => void;
};
const show = (
  poll: Poll,
  { guest = false, selected = null }: { guest?: boolean; selected?: PollSelection | null } = {},
): Shown => {
  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost:3000');
    urls.push(url.pathname);
    if (url.pathname === '/api/occurrences')
      return json([
        {
          eventId: 'e1',
          calendarId: 'c1',
          recurrenceId: '2031-08-01T17:00:00Z',
          start: '2031-08-01T17:00:00Z',
          end: '2031-08-01T17:45:00Z',
          summary: 'Dentist',
          description: null,
          location: null,
          allDay: false,
          tz: 'Europe/London',
          recurring: false,
          overridden: false,
        },
      ]);
    return json({ error: 'nope' }, 404);
  }) as typeof fetch;
  const onPick = mock((_: FinalizePick) => {});
  const onSelect = mock((_: PollSelection | null) => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p: Poll): JSX.Element => (
    <MantineProvider theme={theme}>
      <QueryClientProvider client={client}>
        <CalendarView
          poll={p}
          heat={pollHeat(p)}
          tz="Europe/London"
          guest={guest}
          colors={personColors(p)}
          highlight={null}
          selected={selected}
          onSelect={onSelect}
          onPick={onPick}
        />
      </QueryClientProvider>
    </MantineProvider>
  );
  const { rerender } = render(ui(poll));
  return { onPick, onSelect, urls, rerender: (p: Poll): void => rerender(ui(p)) };
};
const cell = (name: string | RegExp): HTMLElement => screen.getByRole('gridcell', { name });

describe('CalendarView', () => {
  test('a trip: one cell per day with the count, the label and a dot per person who can come', () => {
    show(trip);
    expect(screen.getAllByRole('gridcell')).toHaveLength(3);
    const day1 = cell('Fri 1 Aug: 8 of 8 can come');
    expect(day1.textContent).toContain('8/8');
    // Six dots, then "+2".
    expect(within(day1).getAllByRole('img')).toHaveLength(6);
    expect(within(day1).getByRole('img', { name: 'AL' })).toBeTruthy();
    expect(within(day1).getByRole('img', { name: 'BS' }).getAttribute('data-maybe')).toBe('true');
    expect(day1.textContent).toContain('+2');
    expect(cell('Sat 2 Aug: 0 of 8 can come').getAttribute('data-step')).toBe('0');
    expect(day1.getAttribute('data-step')).toBe('4');
  });

  test('the heat legend reads 0 … total can come', () => {
    show(trip);
    expect(screen.getByRole('img', { name: '0 … 8 can come' })).toBeTruthy();
  });

  test('a cell opens the panel: who can come, the best trips here, and Pick', async () => {
    const { onPick, onSelect } = show(trip);
    fireEvent.click(cell('Fri 1 Aug: 8 of 8 can come'));
    const panel = await screen.findByRole('region', { name: /Fri 1 Aug/ });
    expect(within(panel).getByRole('list', { name: 'Free' }).textContent).toContain('Cy Young');
    expect(within(panel).getByRole('list', { name: 'Maybe' }).textContent).toContain('Bob Stone');
    const pick = within(panel).getByRole('button', { name: /^Pick Fri 1 Aug/ });
    fireEvent.click(pick);
    expect(onPick).toHaveBeenCalledWith({ start: '2031-07-31T23:00:00Z', nights: 1 });
    fireEvent.click(within(panel).getByRole('button', { name: /^Fri 1 Aug – Sat 2 Aug/ }));
    expect(onSelect).toHaveBeenCalledWith(trip.candidates[0] as PollCandidate);
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: /Fri 1 Aug/ })).toBeNull();
  });

  test('the selected candidate outlines the days it covers', () => {
    show(trip, { selected: trip.candidates[0] as PollCandidate });
    expect(cell(/^Fri 1 Aug/).getAttribute('data-selected')).toBe('true');
    expect(cell(/^Sat 2 Aug/).getAttribute('data-selected')).toBe('true');
    expect(cell(/^Sun 3 Aug/).getAttribute('data-selected')).toBeNull();
  });

  test('keyboard: arrows move between cells and Enter opens the panel', async () => {
    show(trip);
    const day1 = cell(/^Fri 1 Aug/);
    expect(day1.tabIndex).toBe(0);
    day1.focus();
    fireEvent.keyDown(day1, { key: 'ArrowRight' });
    const day2 = cell(/^Sat 2 Aug/);
    expect(document.activeElement).toBe(day2);
    fireEvent.keyDown(day2, { key: 'Enter' });
    expect(await screen.findByRole('region', { name: /Sat 2 Aug/ })).toBeTruthy();
  });

  test('a window: a week of half-hour rows, with ◀ ▶ between weeks', () => {
    show(windowPoll);
    expect(screen.getAllByRole('gridcell')).toHaveLength(14);
    expect(cell('Fri 1 Aug 18:00: 1 of 2 can come')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getAllByRole('gridcell')).toHaveLength(6);
    expect(cell('Fri 8 Aug 18:00: 0 of 2 can come')).toBeTruthy();
  });

  test('a time poll: a block per slot with its count and dots, and Pick picks the slot', async () => {
    const { onPick } = show(slotPoll);
    const s1 = cell(/^Fri 1 Aug, 19:00 – 20:30: 1 of 2 can come/);
    expect(s1.textContent).toContain('1/2');
    expect(within(s1).getByRole('img', { name: 'BS' })).toBeTruthy();
    expect(cell(/^Sat 2 Aug, 19:00 – 20:30: 0 of 2 can come/)).toBeTruthy();
    fireEvent.click(s1);
    const panel = await screen.findByRole('region', { name: /Fri 1 Aug/ });
    expect(within(panel).getByRole('list', { name: "Can't" }).textContent).toBe('–');
    // Ada answered but didn't rank this time; nobody is left unanswered.
    expect(within(panel).getByRole('list', { name: "Didn't pick this time" }).textContent).toContain('Ada Lovelace');
    expect(within(panel).getByRole('list', { name: 'Not answered' }).textContent).toBe('–');
    fireEvent.click(within(panel).getByRole('button', { name: /^Pick Fri 1 Aug/ }));
    expect(onPick).toHaveBeenCalledWith({ slotId: 's1' });
  });

  test('a member sees their own events in the visible week', async () => {
    const { urls } = show(windowPoll);
    await waitFor(() => expect(cell(/^Fri 1 Aug 18:00/).getAttribute('data-mine')).toBe('true'));
    expect(cell(/^Fri 1 Aug 18:00/).textContent).toContain('Dentist');
    expect(cell(/^Fri 1 Aug 18:30/).getAttribute('data-mine')).toBe('true');
    expect(cell(/^Sat 2 Aug 18:00/).getAttribute('data-mine')).toBeNull();
    expect(urls).toContain('/api/occurrences');
  });

  test('a guest page never fetches events', async () => {
    const { urls } = show(windowPoll, { guest: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(urls).not.toContain('/api/occurrences');
    expect(cell(/^Fri 1 Aug 18:00/).getAttribute('data-mine')).toBeNull();
  });

  test('a selected slot outlines only that slot', () => {
    show(slotPoll, { selected: { start: '2031-08-01T18:00:00Z', end: '2031-08-01T19:30:00Z', slotId: 's1' } });
    expect(cell(/^Fri 1 Aug, 19:00/).getAttribute('data-selected')).toBe('true');
    expect(cell(/^Sat 2 Aug, 19:00/).getAttribute('data-selected')).toBeNull();
  });

  test('the panel takes focus on open; Escape from the grid closes it and focus returns to the cell', async () => {
    show(trip);
    const day1 = cell(/^Fri 1 Aug/);
    day1.focus();
    fireEvent.keyDown(day1, { key: 'Enter' });
    const panel = await screen.findByRole('region', { name: /Fri 1 Aug/ });
    expect(document.activeElement).toBe(within(panel).getByRole('heading', { name: /Fri 1 Aug/ }));
    expect(useAnnouncer.getState().message).toBe('Fri 1 Aug: 8 of 8 can come');
    fireEvent.keyDown(day1, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: /Fri 1 Aug/ })).toBeNull();
    expect(document.activeElement).toBe(cell(/^Fri 1 Aug/));
  });

  test('the open panel follows fresh answers', async () => {
    const { rerender } = show(trip);
    fireEvent.click(cell(/^Fri 1 Aug/));
    const panel = await screen.findByRole('region', { name: /Fri 1 Aug/ });
    expect(within(panel).getByRole('list', { name: "Can't" }).textContent).toBe('–');
    rerender({ ...trip, marks: trip.marks.map((m) => (m.participantId === 'p2' ? { ...m, levels: 'c--' } : m)) });
    expect(within(panel).getByRole('list', { name: "Can't" }).textContent).toContain('Cy Young');
  });
});

describe('CellPanel on a phone', () => {
  test('Pick closes the sheet before the finalize modal opens', async () => {
    const real = window.matchMedia;
    window.matchMedia = (q: string): MediaQueryList =>
      Object.defineProperty(real.call(window, q), 'matches', { value: q.includes('max-width') });
    try {
      const calls: string[] = [];
      render(
        <MantineProvider theme={theme}>
          <CellPanel
            poll={trip}
            cell={pollHeat(trip).cells[0] as ReturnType<typeof pollHeat>['cells'][number]}
            title="Fri 1 Aug"
            colors={personColors(trip)}
            selected={null}
            onSelect={(): void => {}}
            onPick={(): void => void calls.push('pick')}
            onClose={(): void => void calls.push('close')}
          />
        </MantineProvider>,
      );
      fireEvent.click(await screen.findByRole('button', { name: /^Pick Fri 1 Aug/ }));
      expect(calls).toEqual(['close', 'pick']);
    } finally {
      window.matchMedia = real;
    }
  });
});
