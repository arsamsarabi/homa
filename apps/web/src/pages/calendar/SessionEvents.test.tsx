// Routine sessions in the calendar: marks on the blocks, the card's Done/Skip, and the delete question.
import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ownCalendar, sharedCalendar } from '@/testing/calendars';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const today = new Date();
const at = (h: number): string => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h).toISOString();
const session = (id: string, status: 'open' | 'done' | 'skipped', h: number) => ({
  eventId: `e-${id}`,
  calendarId: 'c1',
  recurrenceId: at(h),
  start: at(h),
  end: at(h + 1),
  summary: 'Gym',
  description: null,
  location: null,
  allDay: false,
  tz: 'UTC',
  recurring: false,
  overridden: false,
  routineRun: { id: id, routineId: 'r1', status },
});
const routine = { id: 'r1', title: 'Gym' };

function setup(occurrences: unknown[]) {
  const sent: { method: string; path: string; query: string; body: unknown }[] = [];
  renderApp('/?view=agenda', async (url, req) => {
    const p = url.pathname;
    if (p === '/api/calendars') return json([ownCalendar({ id: 'c1', name: 'Personal' })]);
    if (p === '/api/occurrences') return json(occurrences);
    if (p === '/api/routines') return json([routine]);
    if (p.startsWith('/api/events/'))
      return json({ id: 'e', calendarId: 'c1', reminders: [], exdates: [], rrule: null });
    if (p.startsWith('/api/routine-runs/')) {
      const body = req.method === 'DELETE' ? undefined : await req.json().catch(() => undefined);
      sent.push({ method: req.method, path: p, query: url.search, body });
      return json(req.method === 'DELETE' ? { placed: false } : {});
    }
    return signedIn(url, req);
  });
  return sent;
}

describe('sessions in the calendar', () => {
  test('done sessions read as done, skipped ones as skipped, and open ones plainly', async () => {
    setup([session('a', 'done', 9), session('b', 'skipped', 11), session('c', 'open', 13)]);
    const done = await screen.findByRole('button', { name: /Gym done/ });
    expect(within(done).getByText('✓', { exact: false })).toBeTruthy();
    const skipped = screen.getByRole('button', { name: /Gym skipped/ });
    expect(skipped.querySelector('s')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Gym/ })).toHaveLength(3);
  });

  test('the card links to the routine and Done toggles', async () => {
    const sent = setup([session('a', 'open', 9)]);
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    const link = within(card).getByRole('link', { name: 'Session of Gym' });
    expect(link.getAttribute('href')).toBe('/routines/r1');
    const doneBtn = within(card).getByRole('button', { name: 'Done' });
    expect(doneBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(doneBtn);
    await waitFor(() => expect(sent[0]).toMatchObject({ method: 'PATCH', body: { status: 'done' } }));
    expect(within(card).getByLabelText('How did it go?')).toBeTruthy();
  });

  test('a saved session note shows on the card, and a shared details view can read it', async () => {
    setup([{ ...session('a', 'done', 9), completionNote: 'Went well' }]);
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(within(card).getByText('Went well')).toBeTruthy();
  });

  test('a read-access viewer sees the session note on the event card', async () => {
    renderApp('/?view=agenda', async (url, req) => {
      const p = url.pathname;
      if (p === '/api/calendars')
        return json([
          sharedCalendar({
            id: 'c1',
            name: 'Ada gym',
            access: 'read',
            owner: { id: 'u2', name: 'Ada' },
          }),
        ]);
      if (p === '/api/occurrences')
        return json([{ ...session('a', 'done', 9), completionNote: 'Went well', routineRun: null }]);
      if (p.startsWith('/api/events/'))
        return json({ id: 'e-a', calendarId: 'c1', reminders: [], exdates: [], rrule: null });
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(within(card).getByText('Went well')).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Done' })).toBeNull();
  });

  test('a free/busy card does not show a session note', async () => {
    renderApp('/?view=agenda', async (url, req) => {
      const p = url.pathname;
      if (p === '/api/calendars')
        return json([
          {
            id: 'c1',
            name: 'Bob',
            color: '#336699',
            connectionId: null,
            readOnly: false,
            hidden: false,
            remoteMissing: false,
            access: 'freebusy',
            owner: { id: 'u2', name: 'Bob' },
            createdAt: '2026-11-01T00:00:00Z',
            updatedAt: '2026-11-01T00:00:00Z',
          },
        ]);
      if (p === '/api/occurrences')
        return json([{ ...session('a', 'done', 9), summary: '', completionNote: 'Went well' }]);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: /Busy|Gym/ }));
    const card = await screen.findByRole('dialog');
    expect(within(card).queryByText('Went well')).toBeNull();
    expect(within(card).getByText('Busy')).toBeTruthy();
  });

  test('a session has no Repeat', async () => {
    setup([session('a', 'open', 9)]);
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(within(card).getByRole('link', { name: 'Session of Gym' })).toBeTruthy();
    expect(within(card).queryByText('Repeat')).toBeNull();
  });

  test('deleting an ended session does not ask and never refills', async () => {
    // From midnight until a moment ago: over, and on one day.
    const sent = setup([{ ...session('a', 'done', 0), end: new Date(Date.now() - 1000).toISOString() }]);
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    fireEvent.click(within(card).getByRole('button', { name: 'More actions' }));
    fireEvent.click(await within(card).findByRole('menuitem', { name: 'Delete' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({ method: 'DELETE', path: '/api/routine-runs/a', query: '?refill=false' }),
    );
    expect(screen.queryByRole('dialog', { name: 'Find another time this week?' })).toBeNull();
  });

  test('deleting a session asks to find another time and uses the run endpoint', async () => {
    // Tomorrow at 10:00: still to come, and on one day.
    const sent = setup([{ ...session('a', 'open', 34), recurrenceId: at(34) }]);
    fireEvent.click(await screen.findByRole('button', { name: /Gym/ }));
    const card = await screen.findByRole('dialog', { name: 'Edit event' });
    fireEvent.click(within(card).getByRole('button', { name: 'More actions' }));
    fireEvent.click(await within(card).findByRole('menuitem', { name: 'Delete' }));
    const ask = await screen.findByRole('dialog', { name: 'Find another time this week?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Find another time' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({ method: 'DELETE', path: '/api/routine-runs/a', query: '?refill=true' }),
    );
    expect((await screen.findAllByText(/no room left this week/)).length).toBeGreaterThan(0);
  });
});
