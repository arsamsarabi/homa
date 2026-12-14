import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Routine, RoutineRun } from '@/schemas';
import { browserTimeZone } from '@/services/zones';
import { ownCalendar, sharedCalendar } from '@/testing/calendars';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const HOUR = 3_600_000;
const NOW = Date.now();
const at = (hours: number): string => new Date(NOW + hours * HOUR).toISOString();
const weeks = Array.from({ length: 12 }, (_, i) => ({
  start: `2026-09-${String(10 + i).padStart(2, '0')}`,
  done: i % 4,
  skipped: i === 11 ? 1 : 0,
  missed: 0,
}));

const routine = (id: string, extra: Partial<Routine> = {}): Routine => ({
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
  stats: { thisWeek: { done: 2, target: 3 }, currentStreak: 3, bestStreak: 5, weeks },
  nextRun: null,
  unplacedThisWeek: 0,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  ...extra,
});

const run = (id: string, startHours: number, extra: Partial<RoutineRun> = {}): RoutineRun => ({
  id,
  routineId: 'Gym',
  eventId: `e-${id}`,
  start: at(startHours),
  end: at(startHours + 1),
  status: 'open',
  missed: false,
  checkedAt: null,
  completionNote: null,
  ...extra,
});

type Sent = { method: string; path: string; query: string; body: unknown };

/** A routines API over in-memory lists; records every write. */
function fakeRoutines(list: Routine[], runs: RoutineRun[] = []) {
  const sent: Sent[] = [];
  const user = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' });
  const api = async (url: URL, req: Request): Promise<Response> => {
    const p = url.pathname;
    if (p === '/api/calendars')
      return json([
        ownCalendar({ id: 'c1', name: 'Personal' }),
        sharedCalendar({ id: 'c2', name: 'Shared gym', access: 'edit', owner: { id: 'u2', name: 'Bob' } }),
      ]);
    if (!p.startsWith('/api/routine')) return user(url, req);
    const id = decodeURIComponent(p.split('/')[3] ?? '');
    if (req.method === 'GET') {
      if (p === '/api/routines') return json(list);
      if (p.endsWith('/runs')) return json(runs);
      return json(list.find((r) => r.id === id) ?? { error: 'Not found' }, list.some((r) => r.id === id) ? 200 : 404);
    }
    const body = req.method === 'DELETE' ? undefined : await req.json().catch(() => undefined);
    sent.push({ method: req.method, path: p, query: url.search, body });
    if (p === '/api/routines') {
      const created = routine('new', body as Partial<Routine>);
      return json(created, 201);
    }
    if (p.startsWith('/api/routine-runs')) return json(req.method === 'DELETE' ? { placed: true } : {});
    if (req.method === 'DELETE' || p.endsWith('/replace')) return json({});
    const updated = { ...(list.find((r) => r.id === id) as Routine), ...(body as Partial<Routine>) };
    return json(updated);
  };
  return { api, sent };
}

describe('routines page', () => {
  test('lists active routines with progress, streak, next session and a note when sessions did not fit', async () => {
    const { api } = fakeRoutines([
      routine('Gym', { nextRun: run('n', 5), unplacedThisWeek: 1 }),
      routine('Piano', { pausedAt: '2026-11-20T00:00:00Z' }),
    ]);
    renderApp('/routines', api);
    const row = (await screen.findByRole('link', { name: /Gym/ })).closest('li') as HTMLElement;
    expect(within(row).getByText('2 of 3 sessions this week')).toBeTruthy();
    expect(within(row).getByText(/^3-week streak · Next session: /)).toBeTruthy();
    expect(within(row).getByText("Couldn't fit 1 session this week")).toBeTruthy();
    expect(screen.queryByText('Piano')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Paused' }));
    const paused = (await screen.findByRole('link', { name: /Piano/ })).closest('li') as HTMLElement;
    expect(within(paused).getByText('Paused')).toBeTruthy();
    expect(screen.queryByText('Gym')).toBeNull();
  });

  test('the empty state offers New routine; the drawer checks fields, then creates in the browser zone', async () => {
    const { api, sent } = fakeRoutines([]);
    renderApp('/routines', api);
    expect(await screen.findByText(/No routines yet/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'New routine' })[0] as HTMLElement);
    const drawer = await screen.findByRole('dialog', { name: 'New routine' });

    // Only your own calendars: never one shared with you, even at edit.
    const calendar = within(drawer).getByRole('combobox', { name: 'Calendar' });
    expect(within(calendar).getByRole('option', { name: 'Personal' })).toBeTruthy();
    expect(within(calendar).queryByRole('option', { name: 'Shared gym' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('checkbox', { name: 'Sunday' }));
    fireEvent.change(within(drawer).getByRole('combobox', { name: 'Time of day' }), { target: { value: 'custom' } });
    fireEvent.change(within(drawer).getByRole('combobox', { name: 'From' }), { target: { value: '600' } });
    fireEvent.change(within(drawer).getByRole('combobox', { name: 'To' }), { target: { value: '630' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save routine' }));
    expect(await within(drawer).findByText('Enter a title.')).toBeTruthy();
    expect(within(drawer).getByText(/doesn't fit in this time of day/)).toBeTruthy();
    expect(sent).toEqual([]);

    fireEvent.change(within(drawer).getByRole('textbox', { name: 'Title' }), { target: { value: 'Gym' } });
    fireEvent.change(within(drawer).getByRole('combobox', { name: 'To' }), { target: { value: '720' } });
    fireEvent.change(within(drawer).getByRole('textbox', { name: 'Sessions a week' }), { target: { value: '2' } });
    expect(within(drawer).getByRole('switch', { name: /^Ask me after each session/ })).toHaveProperty('checked', true);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save routine' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        method: 'POST',
        path: '/api/routines',
        body: {
          title: 'Gym',
          durationMinutes: 60,
          perWeek: 2,
          days: 126,
          timeOfDay: 'custom',
          windowFrom: 600,
          windowTo: 720,
          calendarId: 'c1',
          nudge: true,
          tz: browserTimeZone(),
        },
      }),
    );
  });

  test('the routine page shows stats, the 12-week chart and sessions you can tick, skip or delete', async () => {
    const { api, sent } = fakeRoutines(
      [routine('Gym')],
      [run('past', -50, { status: 'done' }), run('late', -30, { missed: true }), run('soon', 20)],
    );
    renderApp('/routines/Gym', api);
    expect(await screen.findByRole('heading', { level: 1, name: 'Gym' })).toBeTruthy();
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(screen.getByText('5 weeks')).toBeTruthy();
    const chart = screen.getByRole('table', { name: /Sessions done each week/ });
    expect(within(chart).getAllByRole('row')).toHaveLength(13);

    const upcoming = await screen.findByRole('region', { name: 'Upcoming sessions' });
    const past = screen.getByRole('region', { name: 'Past sessions' });
    expect(within(past).getByText('Missed')).toBeTruthy();
    expect(within(past).getByText('✓ Done')).toBeTruthy();
    const done = within(upcoming).getByRole('button', { name: /^Done, / });
    expect(done.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(done);
    await waitFor(() =>
      expect(sent[0]).toEqual({ method: 'PATCH', path: '/api/routine-runs/soon', query: '', body: { status: 'done' } }),
    );
    const upcomingAfter = await screen.findByRole('region', { name: 'Upcoming sessions' });
    expect(within(upcomingAfter).getByLabelText('How did it go?')).toBeTruthy();
    // Pressing Done again on a done session opens it again.
    const doneRow = within(past).getByText('✓ Done').closest('li') as HTMLElement;
    expect(within(doneRow).getByLabelText('How did it go?')).toBeTruthy();
    expect(
      within(doneRow)
        .getByRole('button', { name: /^Done, / })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(doneRow).getByRole('button', { name: /^Done, / }));
    await waitFor(() => expect(sent[1]).toMatchObject({ path: '/api/routine-runs/past', body: { status: 'open' } }));

    fireEvent.click(within(upcoming).getByRole('button', { name: /^Delete session, / }));
    const ask = await screen.findByRole('dialog', { name: 'Find another time this week?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Find another time' }));
    await waitFor(() =>
      expect(sent[2]).toMatchObject({ method: 'DELETE', path: '/api/routine-runs/soon', query: '?refill=true' }),
    );
    expect((await screen.findAllByText('Found another time this week.')).length).toBeGreaterThan(0);
  });

  test('routine actions: pause, re-place with a confirm, and delete with a confirm', async () => {
    const { api, sent } = fakeRoutines([routine('Gym')]);
    renderApp('/routines/Gym', api);
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({ method: 'PATCH', path: '/api/routines/Gym', body: { paused: true } }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Re-place upcoming sessions' }));
    const replace = await screen.findByRole('dialog', { name: 'Re-place upcoming sessions?' });
    expect(within(replace).getByText(/Open upcoming sessions get new times/)).toBeTruthy();
    fireEvent.click(within(replace).getByRole('button', { name: 'Re-place' }));
    await waitFor(() => expect(sent[1]).toMatchObject({ method: 'POST', path: '/api/routines/Gym/replace' }));

    fireEvent.click(screen.getByRole('button', { name: 'Delete routine' }));
    const del = await screen.findByRole('dialog', { name: 'Delete Gym?' });
    expect(within(del).getByText(/Past sessions stay in your calendar as plain events/)).toBeTruthy();
    fireEvent.click(within(del).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(sent[2]).toMatchObject({ method: 'DELETE', path: '/api/routines/Gym' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Routines' })).toBeTruthy();
  });

  test('a failed load says so and offers a retry', async () => {
    const user = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' });
    renderApp('/routines', (url: URL, req: Request) =>
      url.pathname === '/api/routines' ? json({ error: 'boom' }, 500) : user(url, req),
    );
    expect(await screen.findByText("Couldn't load routines")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
