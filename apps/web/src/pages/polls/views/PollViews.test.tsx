import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { Poll } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const user = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' });
const person = (id: string, name: string, userId: string): Poll['participants'][number] => ({
  id,
  userId,
  guest: false,
  name,
  email: null,
  required: false,
  responded: true,
  holds: false,
});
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
  slots: [{ id: 's1', start: '2030-12-06T19:00:00Z', end: '2030-12-06T20:30:00Z' }],
  participants: [person('pa', 'Ada Lovelace', 'u-ada'), person('pb', 'Bob', 'u-bob')],
  answers: [],
  results: [],
  marks: [],
  candidates: [],
  busy: null,
  me: { participantId: null, organizer: true },
  createdAt: '2030-11-01T00:00:00Z',
};
const serve = (p: Poll) => (url: URL, req: Request) => (url.pathname === '/api/polls/p1' ? json(p) : user(url, req));

describe('poll views', () => {
  test('tabs: Best times first, and People opens through the URL', async () => {
    renderApp('/polls/p1', serve(poll));
    const best = await screen.findByRole('tab', { name: 'Best times' });
    expect(best.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'People' }));
    // The tab is driven by the route's search, so People selected means the URL now says view=people.
    await waitFor(() => expect(screen.getByRole('tab', { name: 'People' }).getAttribute('aria-selected')).toBe('true'));
    expect(screen.queryByRole('tab', { name: 'Best times' })?.getAttribute('aria-selected')).toBe('false');
  });

  test('Show on a Best times row outlines that trip in People, and again clears it', async () => {
    const trip: Poll = {
      ...poll,
      mode: 'trip',
      slots: [],
      window: { from: '2031-08-01', to: '2031-08-03' },
      trip: { minNights: 1, maxNights: 1, startDays: null, weekend: false },
      marks: [{ participantId: 'pa', levels: 'ff-' }],
      candidates: [
        {
          start: '2031-07-31T23:00:00Z',
          end: '2031-08-02T23:00:00Z',
          nights: 1,
          points: 2,
          free: ['pa'],
          maybe: [],
          cannot: [],
          unknown: ['pb'],
          eligible: true,
          requiredCannot: [],
          needed: 1,
        },
      ],
    };
    renderApp('/polls/p1', serve(trip));
    const show = await screen.findByRole('button', { name: /^Show .* in People and Calendar$/ });
    expect(show.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(show);
    expect(show.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'People' }));
    const cell = await screen.findByRole('cell', { name: /^Ada Lovelace, Fri 1 Aug/ });
    expect(cell.getAttribute('data-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Best times' }));
    const again = await screen.findByRole('button', { name: /^Show .* in People and Calendar$/ });
    expect(again.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(again);
    expect(again.getAttribute('aria-pressed')).toBe('false');
  });

  test('Show on a time row outlines that slot in People', async () => {
    const slots: Poll = {
      ...poll,
      answers: [{ participantId: 'pa', ranked: ['s1'], cannot: [] }],
      results: [
        {
          slotId: 's1',
          points: 1,
          canMake: ['pa'],
          cannot: [],
          unranked: ['pb'],
          eligible: false,
          requiredCannot: [],
          needed: 2,
        },
      ],
    };
    renderApp('/polls/p1', serve(slots));
    const show = await screen.findByRole('button', { name: /^Show .* in People and Calendar$/ });
    expect(show.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(show);
    expect(show.getAttribute('aria-pressed')).toBe('true');
    expect(useAnnouncer.getState().message).toMatch(/^Showing /);
    fireEvent.click(screen.getByRole('tab', { name: 'People' }));
    const cell = await screen.findByRole('cell', { name: /^Ada Lovelace, .*: Ranked 1$/ });
    expect(cell.getAttribute('data-selected')).toBe('true');
  });

  test('?view=calendar opens Calendar', async () => {
    renderApp('/polls/p1?view=calendar', serve(poll));
    const cal = await screen.findByRole('tab', { name: 'Calendar' });
    expect(cal.getAttribute('aria-selected')).toBe('true');
  });

  test('a bad view falls back to Best times', async () => {
    renderApp('/polls/p1?view=nope', serve(poll));
    expect((await screen.findByRole('tab', { name: 'Best times' })).getAttribute('aria-selected')).toBe('true');
  });

  test('the legend lists people with initials; focus previews and a click pins the highlight', async () => {
    renderApp('/polls/p1?view=calendar', serve(poll));
    const chip = await screen.findByRole('button', { name: /Bob/ });
    const panel = (): string | null =>
      document.querySelector('[data-highlight]')?.getAttribute('data-highlight') ?? null;
    expect(screen.getByRole('button', { name: /Ada Lovelace/ }).textContent).toContain('AL');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.focus(chip);
    expect(panel()).toBe('pb');
    fireEvent.blur(chip);
    expect(panel()).toBe('');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(panel()).toBe('pb');
    fireEvent.click(chip);
    expect(panel()).toBe('');
  });

  test('People: selecting in the Everyone row is announced politely', async () => {
    const trip: Poll = {
      ...poll,
      mode: 'trip',
      slots: [],
      window: { from: '2030-12-06', to: '2030-12-07' },
      trip: { minNights: 1, maxNights: 1, startDays: null, weekend: false },
      marks: [
        { participantId: 'pa', levels: 'ff' },
        { participantId: 'pb', levels: 'ff' },
      ],
      candidates: [
        {
          start: '2030-12-06T00:00:00Z',
          end: '2030-12-08T00:00:00Z',
          nights: 1,
          points: 4,
          free: ['pa', 'pb'],
          maybe: [],
          cannot: [],
          unknown: [],
          eligible: true,
          requiredCannot: [],
          needed: 2,
        },
      ],
    };
    renderApp('/polls/p1?view=people', serve(trip));
    fireEvent.click(await screen.findByRole('button', { name: /^Select Fri 6 Dec/ }));
    const { message, toast } = useAnnouncer.getState();
    expect(message).toMatch(/^Showing Fri 6 Dec/);
    expect(toast).toBe(false);
  });

  test('a draft shows no tabs', async () => {
    renderApp('/polls/p1', serve({ ...poll, status: 'draft' }));
    expect(await screen.findByRole('heading', { name: 'Book club' })).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
  });
});
