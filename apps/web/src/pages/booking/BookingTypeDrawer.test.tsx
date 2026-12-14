// Kept apart from BookingPage.test.tsx: opening and closing drawers in one file has crashed Bun.
import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ownCalendar, sharedCalendar } from '@/testing/calendars';
import { json, renderApp, signedIn } from '@/testing/renderApp';
import { bookingType } from './fixtures';

describe('booking type drawer', () => {
  test('makes a type: the link follows the title, and only your own writable calendars are offered', async () => {
    const posted: unknown[] = [];
    renderApp('/booking', async (url, req) => {
      if (url.pathname === '/api/settings')
        return json({ homeTz: 'Europe/London', secondaryCalendar: 'none', username: 'ada' });
      if (url.pathname === '/api/booking-types' && req.method === 'POST') {
        posted.push(await req.json());
        return json(bookingType(), 201);
      }
      if (url.pathname === '/api/booking-types') return json([]);
      if (url.pathname === '/api/bookings') return json([]);
      if (url.pathname === '/api/calendars')
        return json([
          ownCalendar({ id: 'c1', name: 'Personal' }),
          ownCalendar({ id: 'c2', name: 'Holidays', readOnly: true }),
          sharedCalendar({ id: 'c3', name: 'Team', access: 'edit', owner: { id: 'u2', name: 'Bob' } }),
        ]);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'New booking type' }));
    const dialog = await screen.findByRole('dialog', { name: 'New booking type' });
    const ui = within(dialog);
    fireEvent.change(ui.getByRole('textbox', { name: 'Title' }), { target: { value: 'Coffee Chat!' } });
    expect((ui.getByRole('textbox', { name: /Link name/ }) as HTMLInputElement).value).toBe('coffee-chat');
    const calendar = ui.getByRole('combobox', { name: /Calendar/ }) as HTMLSelectElement;
    await waitFor(() => expect([...calendar.options].map((o) => o.textContent)).toEqual(['Personal']));
    fireEvent.click(ui.getByRole('switch', { name: /Ask me to approve/ }));
    fireEvent.click(ui.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      title: 'Coffee Chat!',
      slug: 'coffee-chat',
      durationMinutes: 30,
      calendarId: 'c1',
      tz: 'Europe/London',
      requiresApproval: true,
      enabled: true,
      minNoticeMinutes: 240,
      maxDaysAhead: 30,
      hours: { from: 540, to: 1080, days: 62 },
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New booking type' })).toBeNull());
  });

  test('a booking type can save a location', async () => {
    const posted: unknown[] = [];
    renderApp('/booking', async (url, req) => {
      if (url.pathname === '/api/settings')
        return json({ homeTz: 'Europe/London', secondaryCalendar: 'none', username: 'ada' });
      if (url.pathname === '/api/booking-types' && req.method === 'POST') {
        posted.push(await req.json());
        return json(bookingType({ location: 'Room 4' }), 201);
      }
      if (url.pathname === '/api/booking-types') return json([]);
      if (url.pathname === '/api/bookings') return json([]);
      if (url.pathname === '/api/calendars') return json([ownCalendar({ id: 'c1', name: 'Personal' })]);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'New booking type' }));
    const dialog = await screen.findByRole('dialog', { name: 'New booking type' });
    const ui = within(dialog);
    fireEvent.change(ui.getByRole('textbox', { name: 'Title' }), { target: { value: 'Chat' } });
    fireEvent.change(ui.getByRole('combobox', { name: 'Location' }), { target: { value: 'Room 4' } });
    fireEvent.click(ui.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ location: 'Room 4', locationLat: null, locationLng: null });
  });

  test('a bad link name is flagged and Save stays off', async () => {
    renderApp('/booking', (url, req) => {
      if (url.pathname === '/api/booking-types') return json([]);
      if (url.pathname === '/api/bookings') return json([]);
      if (url.pathname === '/api/calendars') return json([ownCalendar({ id: 'c1', name: 'Personal' })]);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'New booking type' }));
    const ui = within(await screen.findByRole('dialog', { name: 'New booking type' }));
    fireEvent.change(ui.getByRole('textbox', { name: 'Title' }), { target: { value: 'Chat' } });
    fireEvent.change(ui.getByRole('textbox', { name: /Link name/ }), { target: { value: 'chat now' } });
    expect(ui.getByText('Use only a-z, 0-9 and dashes.')).toBeTruthy();
    expect((ui.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
