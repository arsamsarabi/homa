import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';
import { booking, bookingType } from './fixtures';

const settings = { homeTz: 'Europe/London', secondaryCalendar: 'none', username: 'ada' };

// happy-dom's real clipboard crashed bun later in the run; a fake records what was copied.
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

describe('booking page', () => {
  test('lists booking types with their public link to copy', async () => {
    renderApp('/booking', (url, req) => {
      if (url.pathname === '/api/settings') return json(settings);
      if (url.pathname === '/api/booking-types') return json([bookingType({ requiresApproval: true })]);
      if (url.pathname === '/api/bookings') return json([]);
      return signedIn(url, req);
    });
    const types = await screen.findByRole('region', { name: 'Booking types' });
    const ui = within(types);
    expect(await ui.findByText(/Intro call/)).toBeTruthy();
    expect(ui.getByText('Asks for approval')).toBeTruthy();
    const link = `${window.location.origin}/b/ada/intro`;
    expect(ui.getByText(link)).toBeTruthy();
    fireEvent.click(ui.getByRole('button', { name: 'Copy the link for Intro call' }));
    expect(await ui.findByText('Link copied')).toBeTruthy();
    expect(written).toEqual([link]);
    expect(screen.getByText('No bookings coming up.')).toBeTruthy();
  });

  test('without a username, it says to pick one and shows no links', async () => {
    renderApp('/booking', (url, req) => {
      if (url.pathname === '/api/settings') return json({ ...settings, username: null });
      if (url.pathname === '/api/booking-types') return json([bookingType()]);
      if (url.pathname === '/api/bookings') return json([]);
      return signedIn(url, req);
    });
    expect(await screen.findByText(/Pick a username in Settings/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy the link/ })).toBeNull();
  });

  test('approves a pending booking, and cancels a confirmed one after asking', async () => {
    const posted: string[] = [];
    renderApp('/booking', (url, req) => {
      if (url.pathname === '/api/settings') return json(settings);
      if (url.pathname === '/api/booking-types') return json([bookingType()]);
      if (url.pathname === '/api/bookings')
        return json([
          booking({ id: 'b1', status: 'pending', guestName: 'Sara' }),
          booking({ id: 'b2', status: 'confirmed', guestName: 'Omid', start: '2030-01-08T10:00:00.000Z' }),
        ]);
      const m = url.pathname.match(/^\/api\/bookings\/(b\d)\/(approve|decline|cancel)$/);
      if (m && req.method === 'POST') {
        posted.push(`${m[1]} ${m[2]}`);
        return json(booking({ id: m[1], status: m[2] === 'approve' ? 'confirmed' : 'cancelled' }));
      }
      return signedIn(url, req);
    });
    const section = await screen.findByRole('region', { name: 'Upcoming bookings' });
    const ui = within(section);
    expect(await ui.findByText('Waiting for you')).toBeTruthy();
    expect(ui.queryByRole('button', { name: 'Cancel Intro call with Sara' })).toBeNull();
    fireEvent.click(ui.getByRole('button', { name: 'Approve Intro call with Sara' }));
    await waitFor(() => expect(posted).toEqual(['b1 approve']));

    fireEvent.click(ui.getByRole('button', { name: 'Cancel Intro call with Omid' }));
    expect(ui.getByText('Cancel it? Omid gets an email.')).toBeTruthy();
    expect(posted).toEqual(['b1 approve']);
    fireEvent.click(ui.getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(posted).toEqual(['b1 approve', 'b2 cancel']));
  });
});
