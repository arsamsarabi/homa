// What a free account sees on each screen with a limit. Paid and billing-off behaviour is each screen's own test.
import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { bookingType } from '@/pages/booking/fixtures';
import { billingBody } from './billing';
import { type FakeApi, json, renderApp, signedIn } from './renderApp';

/** A free account whose lists are `data`, by path. */
const free =
  (data: Record<string, unknown> = {}): FakeApi =>
  (url, req) => {
    if (url.pathname === '/api/billing') return json(billingBody());
    return url.pathname in data ? json(data[url.pathname]) : signedIn(url, req);
  };

const poll = (id: string): object => ({
  id,
  title: id,
  status: 'open',
  deadline: null,
  organizer: { id: 'u1', name: 'Ada' },
  slots: 1,
  participants: 1,
  responded: 0,
  meResponded: false,
  organizing: true,
  finalStart: null,
  finalEnd: null,
  mode: 'slots',
});

const disabled = (name: string): boolean => screen.getByRole('button', { name }).hasAttribute('disabled');

describe('a free account at its limits', () => {
  test('polls: no fourth poll', async () => {
    renderApp('/polls', free({ '/api/polls': [poll('a'), poll('b'), poll('c')] }));
    expect(await screen.findByText('Free accounts run 3 polls at a time.')).toBeTruthy();
    expect(disabled('New poll')).toBe(true);
  });

  test('booking: no second page', async () => {
    renderApp('/booking', free({ '/api/booking-types': [bookingType()], '/api/bookings': [] }));
    expect(await screen.findByText('Free accounts have 1 booking page.')).toBeTruthy();
    expect(disabled('New booking type')).toBe(true);
  });

  test('calendars: at two accounts only subscriptions are offered', async () => {
    const connection = (id: string): object => ({
      id,
      provider: 'caldav',
      label: id,
      status: 'ok',
      lastError: null,
      lastSyncedAt: null,
      notice: null,
      noticeAt: null,
      calendars: [],
      createdAt: '2030-01-01T00:00:00Z',
    });
    renderApp(
      '/settings?tab=calendars',
      free({
        '/api/connections': [connection('a'), connection('b')],
        '/api/calendars': [],
        '/api/holiday-calendars': [],
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add calendar' }));
    const picker = within(await screen.findByRole('dialog', { name: 'Add a calendar' }));
    await waitFor(() => expect(picker.getByText(/Free accounts connect 2/)).toBeTruthy());
    expect(picker.queryByRole('button', { name: /iCloud/ })).toBeNull();
    expect(picker.getByRole('button', { name: /Holiday/ })).toBeTruthy();
  });

  test('routines: no fourth active routine', async () => {
    const week = { start: '2030-01-05', done: 0, skipped: 0, missed: 0 };
    const routine = (id: string): object => ({
      id,
      title: id,
      color: '#7d7fa3',
      notes: null,
      durationMinutes: 60,
      perWeek: 3,
      days: 127,
      timeOfDay: 'morning',
      windowFrom: null,
      windowTo: null,
      calendarId: 'c1',
      reminderMinutes: null,
      participants: [],
      nudge: true,
      tz: 'Europe/London',
      pausedAt: null,
      archivedAt: null,
      stats: { thisWeek: { done: 0, target: 3 }, currentStreak: 0, bestStreak: 0, weeks: [week] },
      nextRun: null,
      unplacedThisWeek: 0,
      createdAt: '2030-01-01T00:00:00Z',
      updatedAt: '2030-01-01T00:00:00Z',
    });
    renderApp('/routines', free({ '/api/routines': [routine('a'), routine('b'), routine('c')] }));
    expect(await screen.findByText('Free accounts keep 3 active routines.')).toBeTruthy();
    expect(disabled('New routine')).toBe(true);
  });

  test('channels: only email is offered', async () => {
    renderApp('/settings?tab=notifications', free({ '/api/notification-channels': { items: [], email: true } }));
    fireEvent.click(await screen.findByRole('button', { name: /Add channel|New channel/ }));
    const kind = within(await screen.findByRole('dialog')).getByRole('combobox');
    await waitFor(() => expect(within(kind).queryByRole('option', { name: /ntfy/i })).toBeNull());
    expect(within(kind).getByRole('option', { name: 'Email' })).toBeTruthy();
  });
});
