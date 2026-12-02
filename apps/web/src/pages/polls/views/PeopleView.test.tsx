import { describe, expect, mock, test } from 'bun:test';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@/lib/i18n';
import type { Poll, PollCandidate } from '@/schemas';
import { type PollSelection, personColors, pollHeat } from '@/services/polls';
import { theme } from '@/styles';
import { PeopleView } from './PeopleView';

const person = (id: string, name: string, required = false): Poll['participants'][number] => ({
  id,
  userId: `u-${id}`,
  guest: false,
  name,
  email: null,
  required,
  responded: true,
  holds: false,
});
const people = [person('p0', 'Ada Lovelace'), person('p1', 'Bob Stone', true), person('p2', 'Cy Young')];
const candidate = (start: string, end: string): PollCandidate => ({
  start,
  end,
  nights: 1,
  points: 2.5,
  free: [],
  maybe: [],
  cannot: [],
  unknown: [],
  eligible: true,
  requiredCannot: [],
  needed: 3,
});
// Day 1: Ada and Cy free, Bob maybe (everyone). Day 2: Ada free, Bob (required) can't. Day 3: nobody answered.
const trip: Poll = {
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
  marks: [
    { participantId: 'p0', levels: 'ff-' },
    { participantId: 'p1', levels: 'mc-' },
    { participantId: 'p2', levels: 'f--' },
  ],
  candidates: [candidate('2031-07-31T23:00:00Z', '2031-08-02T23:00:00Z')],
  busy: null,
  me: { participantId: 'p0', organizer: true },
  createdAt: '2030-11-01T00:00:00Z',
};
const windowPoll: Poll = {
  ...trip,
  mode: 'window',
  participants: people.slice(0, 2),
  window: { from: '2031-08-01', to: '2031-08-02' },
  trip: null,
  day: { from: 18 * 60, to: 19 * 60 },
  marks: [{ participantId: 'p0', levels: 'fm--' }],
  candidates: [],
};
const slotPoll: Poll = {
  ...trip,
  mode: 'slots',
  // Ada hasn't answered; Cy answered but didn't rank either time.
  participants: [
    { ...person('p0', 'Ada Lovelace'), responded: false },
    person('p1', 'Bob Stone', true),
    person('p2', 'Cy Young'),
  ],
  window: null,
  trip: null,
  durationMinutes: 90,
  slots: [
    { id: 's1', start: '2031-08-01T18:00:00Z', end: '2031-08-01T19:30:00Z' },
    { id: 's2', start: '2031-08-02T18:00:00Z', end: '2031-08-02T19:30:00Z' },
  ],
  marks: [],
  candidates: [],
  answers: [{ participantId: 'p1', ranked: ['s1'], cannot: ['s2'] }],
};

const show = (
  poll: Poll,
  { selected = null, highlight = null }: { selected?: PollSelection | null; highlight?: string | null } = {},
): ReturnType<typeof mock> => {
  const onSelect = mock((_: PollSelection | null) => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={client}>
        <PeopleView
          poll={poll}
          heat={pollHeat(poll)}
          tz="Europe/London"
          colors={personColors(poll)}
          highlight={highlight}
          selected={selected}
          onSelect={onSelect}
        />
      </QueryClientProvider>
    </MantineProvider>,
  );
  return onSelect;
};
const cell = (name: string | RegExp): HTMLElement => screen.getByRole('cell', { name });
const row = (name: RegExp): HTMLElement => screen.getByRole('rowheader', { name }).closest('tr') as HTMLElement;

describe('PeopleView', () => {
  test('rows: Everyone, then required people with an asterisk, then the rest in order', () => {
    show(trip);
    const heads = screen.getAllByRole('rowheader').map((h) => h.textContent);
    expect(heads).toEqual(['Everyone', 'BS Bob Stone*required', 'AL Ada Lovelace', 'CY Cy Young']);
    expect(screen.getByRole('region', { name: "Everyone's answers" }).tabIndex).toBe(0);
  });

  test('a trip: a cell per person per day with its level and the person colour', () => {
    show(trip);
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
    const free = cell('Ada Lovelace, Fri 1 Aug: Free');
    expect(free.getAttribute('data-level')).toBe('free');
    expect(row(/Ada Lovelace/).getAttribute('data-color')).toBe('blue');
    expect(cell('Bob Stone, Fri 1 Aug: Maybe').getAttribute('data-level')).toBe('maybe');
    expect(cell("Bob Stone, Sat 2 Aug: Can't").getAttribute('data-level')).toBe('cannot');
    expect(cell('Cy Young, Sun 3 Aug: Not answered').getAttribute('data-level')).toBe('unknown');
  });

  test('the Everyone row marks the overlap: required people can come and the quorum is met', () => {
    show(trip);
    const day1 = cell('Fri 1 Aug: everyone needed can come, 3 of 3');
    expect(day1.getAttribute('data-overlap')).toBe('true');
    expect(day1.textContent).toContain('3/3');
    expect(cell('Sat 2 Aug: 1 of 3 can come').getAttribute('data-overlap')).toBeNull();
    // Quorum 1 still fails while Bob, who is required, can't.
    again({ ...trip, quorum: 1 });
    expect(cell('Sat 2 Aug: 1 of 3 can come')).toBeTruthy();
  });

  test('clicking an Everyone cell selects the best candidate that starts there', () => {
    const onSelect = show(trip);
    fireEvent.click(screen.getByRole('button', { name: /^Select Fri 1 Aug/ }));
    expect(onSelect).toHaveBeenCalledWith(trip.candidates[0] as PollCandidate);
    // No candidate starts on day 3, so it has no button.
    expect(within(cell('Sun 3 Aug: 0 of 3 can come')).queryByRole('button')).toBeNull();
  });

  test('the selected candidate outlines its columns across every row', () => {
    show(trip, { selected: trip.candidates[0] as PollCandidate });
    for (const name of ['Ada Lovelace', 'Bob Stone', 'Cy Young']) {
      expect(cell(new RegExp(`^${name}, Fri 1 Aug`)).getAttribute('data-selected')).toBe('true');
      expect(cell(new RegExp(`^${name}, Sat 2 Aug`)).getAttribute('data-selected')).toBe('true');
      expect(cell(new RegExp(`^${name}, Sun 3 Aug`)).getAttribute('data-selected')).toBeNull();
    }
    expect(cell(/^Fri 1 Aug: everyone/).getAttribute('data-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /^Select Fri 1 Aug/ }).getAttribute('aria-pressed')).toBe('true');
  });

  test('the highlighted person stands out and the others dim', () => {
    show(trip, { highlight: 'p1' });
    expect(row(/Bob Stone/).getAttribute('data-highlight')).toBe('true');
    expect(row(/Ada Lovelace/).getAttribute('data-dim')).toBe('true');
    expect(row(/Bob Stone/).getAttribute('data-dim')).toBeNull();
  });

  test('a time poll: a column per slot showing the rank or Can’t', () => {
    show(slotPoll);
    const s1 = cell('Bob Stone, Fri 1 Aug, 19:00 – 20:30: Ranked 1');
    expect(s1.textContent).toBe('1');
    expect(cell("Bob Stone, Sat 2 Aug, 19:00 – 20:30: Can't").textContent).toBe("Can't");
    expect(cell('Ada Lovelace, Fri 1 Aug, 19:00 – 20:30: Not answered').textContent).toBe('');
    expect(cell("Cy Young, Fri 1 Aug, 19:00 – 20:30: Didn't pick this time").textContent).toBe('');
  });

  test('a time poll: an Everyone cell selects its slot, and the selected slot is outlined', () => {
    const onSelect = show(slotPoll);
    fireEvent.click(screen.getByRole('button', { name: 'Select Fri 1 Aug, 19:00 – 20:30' }));
    expect(onSelect).toHaveBeenCalledWith({ start: '2031-08-01T18:00:00Z', end: '2031-08-01T19:30:00Z', slotId: 's1' });
    again(slotPoll, { selected: { start: '2031-08-01T18:00:00Z', end: '2031-08-01T19:30:00Z', slotId: 's1' } });
    expect(cell(/^Bob Stone, Fri 1 Aug/).getAttribute('data-selected')).toBe('true');
    expect(cell(/^Bob Stone, Sat 2 Aug/).getAttribute('data-selected')).toBeNull();
    expect(screen.getByRole('button', { name: 'Select Fri 1 Aug, 19:00 – 20:30' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  test('a window: day columns with a stacked bar, zooming into half hours and back', () => {
    show(windowPoll);
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    const day = cell("Ada Lovelace, Fri 1 Aug: 1 free, 1 maybe, 0 can't, 0 not answered");
    expect(day.querySelectorAll('[data-level]')).toHaveLength(2);
    expect(cell('Fri 1 Aug: 1 of 2 can come')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fri 1 Aug: show half hours' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back to all days' }));
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(cell('Ada Lovelace, Fri 1 Aug 18:00: Free')).toBeTruthy();
    expect(cell('Ada Lovelace, Fri 1 Aug 18:30: Maybe')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to all days' }));
    expect(cell(/^Ada Lovelace, Sat 2 Aug: /)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fri 1 Aug: show half hours' }));
  });
});

function again(poll: Poll, opts?: Parameters<typeof show>[1]): void {
  cleanup();
  show(poll, opts);
}
