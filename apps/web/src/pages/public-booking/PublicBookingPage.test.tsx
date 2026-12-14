import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { type FakeApi, json, renderApp, setUpInstance } from '@/testing/renderApp';

const BASE = '/api/public/booking/ada/intro';
const info = {
  title: 'Intro call',
  description: 'A first chat',
  location: null as string | null,
  locationLat: null as number | null,
  locationLng: null as number | null,
  durationMinutes: 30,
  ownerName: 'Ada Lovelace',
  requiresApproval: false,
};

/** A guest: no session. Free times on the 15th of whatever month is asked for, at 10:00 and 10:30 UTC. */
const guestApi =
  (over: { info?: typeof info; book?: (body: unknown) => Response } = {}): FakeApi =>
  async (url, req) => {
    if (url.pathname === '/api/instance') return json(setUpInstance);
    if (url.pathname === '/api/auth/get-session') return json(null);
    if (url.pathname === '/api/places/geocode') return json({ error: 'Not found' }, 404);
    if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
    if (url.pathname === BASE) return json(over.info ?? info);
    if (url.pathname === `${BASE}/slots`) {
      const day = `${url.searchParams.get('from')?.slice(0, 8)}15`;
      return json({
        tz: url.searchParams.get('tz'),
        days: [{ date: day, slots: [`${day}T10:00:00.000Z`, `${day}T10:30:00.000Z`] }],
      });
    }
    if (url.pathname === `${BASE}/book` && req.method === 'POST')
      return (over.book ?? ((): Response => json({ status: 'confirmed', start: '', end: '' })))(await req.json());
    return json({ error: `unexpected ${url.pathname}` }, 404);
  };

/** Picks the 15th, its first time, and fills in the form. */
async function pickAndFill(): Promise<void> {
  const tz = (await screen.findByRole('combobox', { name: 'Time zone' })) as HTMLSelectElement;
  fireEvent.change(tz, { target: { value: 'UTC' } });
  const day = await screen.findByRole('button', { name: /15.*2 times free/ });
  expect(screen.getByRole('button', { name: /14.*no free times/ }).hasAttribute('disabled')).toBe(true);
  fireEvent.click(day);
  expect(day.getAttribute('aria-pressed')).toBe('true');
  const times = await screen.findByRole('region', { name: /Times on/ });
  fireEvent.click(within(times).getByRole('button', { name: /^10:00/ }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Your name' }), { target: { value: 'Sara' } });
  fireEvent.change(screen.getByRole('textbox', { name: /Your email/ }), { target: { value: 'sara@example.com' } });
}

describe('public booking page', () => {
  test('shows the type, then books a day’s time for a guest without signing in', async () => {
    const posted: unknown[] = [];
    renderApp(
      '/b/ada/intro',
      guestApi({
        book: (body): Response => {
          posted.push(body);
          const b = body as { start: string };
          return json({ status: 'confirmed', start: b.start, end: b.start }, 201);
        },
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Intro call' })).toBeTruthy();
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('A first chat')).toBeTruthy();
    await pickAndFill();
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    expect(await screen.findByRole('heading', { name: 'Booked' })).toBeTruthy();
    expect(posted).toEqual([
      { start: expect.stringMatching(/-15T10:00:00.000Z$/), name: 'Sara', email: 'sara@example.com', tz: 'UTC' },
    ]);
  });

  test('a time someone just took says so; approval types end on Requested', async () => {
    let taken = true;
    renderApp(
      '/b/ada/intro',
      guestApi({
        info: { ...info, requiresApproval: true },
        book: (body): Response =>
          taken
            ? json({ error: 'That time was just taken. Pick another.' }, 409)
            : json(
                { status: 'pending', start: (body as { start: string }).start, end: (body as { start: string }).start },
                201,
              ),
      }),
    );
    expect(await screen.findByText(/wait for approval/)).toBeTruthy();
    await pickAndFill();
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    const alert = await screen.findByText(/Someone just booked that time/);
    expect(alert.closest('[role="alert"]')).toBeTruthy();
    taken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    expect(await screen.findByRole('heading', { name: 'Requested' })).toBeTruthy();
  });

  test('a public booking page shows a map only with coordinates', async () => {
    renderApp('/b/ada/intro', guestApi({ info: { ...info, location: 'The library' } }));
    expect(await screen.findByText('The library')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open in maps' })).toBeNull();
    renderApp(
      '/b/ada/intro',
      guestApi({ info: { ...info, location: 'The library', locationLat: 51.5, locationLng: -0.12 } }),
    );
    expect(await screen.findByRole('button', { name: 'Open in maps' })).toBeTruthy();
  });

  test('a missing or turned-off link says there is nothing to book', async () => {
    renderApp('/b/ada/gone', (url, req) =>
      url.pathname.startsWith('/api/public/booking') ? json({ error: 'Not found' }, 404) : guestApi()(url, req),
    );
    expect(await screen.findByRole('heading', { name: 'Nothing to book here' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Time zone' })).toBeNull());
  });
});
