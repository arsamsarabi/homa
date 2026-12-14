import { describe, expect, test } from 'bun:test';
import { spotlight } from '@mantine/spotlight';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { SearchHit } from '@/schemas';
import { ownCalendar } from '@/testing/calendars';
import { json, renderApp, signedIn } from '@/testing/renderApp';

const today = new Date();
const at = (h: number): string => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h).toISOString();
const dentist = {
  eventId: 'e1',
  calendarId: 'c1',
  recurrenceId: at(15),
  start: at(15),
  end: at(16),
  summary: 'Dentist',
  description: null,
  location: 'Harley Street',
  allDay: false,
  tz: 'Europe/London',
  recurring: false,
  overridden: false,
};
const task = {
  id: 't1',
  uid: 't1',
  title: 'Buy dental floss',
  notes: null,
  projectId: null,
  parentId: null,
  priority: 0,
  dueDate: null,
  dueTime: null,
  estimateMinutes: null,
  tz: 'Europe/London',
  rrule: null,
  tags: [],
  block: null,
  completedAt: null,
  completionNote: null,
  reminders: [],
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};
const hits: SearchHit[] = [
  {
    type: 'event',
    id: 'e1',
    title: 'Dentist',
    snippet: 'Harley Street',
    when: at(15),
    allDay: false,
    calendarId: 'c1',
    start: at(15),
  },
  {
    type: 'task',
    id: 't1',
    title: 'Buy dental floss',
    snippet: null,
    when: '2030-03-01T00:00:00.000Z',
    allDay: true,
    projectId: null,
    done: false,
  },
  { type: 'routine', id: 'r1', title: 'Dentist hygiene', snippet: 'floss daily', when: null, allDay: false },
];

/** Search answers `results` (a function of the request URL); records each search request. */
function fakeApi(results: (url: URL) => Response | Promise<Response> = () => json({ results: hits })) {
  const searches: URL[] = [];
  const paths: string[] = [];
  const api = (url: URL, req: Request): Response | Promise<Response> => {
    paths.push(url.pathname);
    if (url.pathname === '/api/search') {
      searches.push(url);
      return results(url);
    }
    if (url.pathname === '/api/calendars') return json([ownCalendar({ id: 'c1', name: 'Personal' })]);
    if (url.pathname === '/api/occurrences') return json([dentist]);
    if (url.pathname === '/api/tasks') return json(url.searchParams.get('completed') ? [] : [task]);
    if (url.pathname === '/api/projects' || url.pathname === '/api/tags') return json([]);
    if (url.pathname.startsWith('/api/routines')) return new Promise<Response>(() => {});
    return signedIn(url, req);
  };
  return { api, searches, paths };
}

describe('search page', () => {
  test('a short query asks for more and sends nothing', async () => {
    const fake = fakeApi();
    renderApp('/search?q=d', fake.api);
    expect(await screen.findByText('Type at least 2 letters to search.')).toBeTruthy();
    expect(fake.searches).toHaveLength(0);
  });

  test('lists results with their type and date; type chips narrow the search', async () => {
    const fake = fakeApi();
    renderApp('/search?q=dent', fake.api);
    const list = await screen.findByRole('list', { name: 'Search' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.querySelector('bdi')?.textContent),
    ).toEqual(['Dentist', 'Buy dental floss', 'Dentist hygiene']);
    expect(list.textContent).toContain('Tasks · Friday, 1 March 2030');
    expect(fake.searches[0]?.searchParams.get('q')).toBe('dent');
    expect(fake.searches[0]?.searchParams.get('types')).toBe('events,tasks,routines');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Routines' }));
    await waitFor(() => expect(fake.searches.at(-1)?.searchParams.get('types')).toBe('events,tasks'));
  });

  test('typing searches after a pause', async () => {
    const fake = fakeApi();
    renderApp('/search', fake.api);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search your events, tasks and routines' }), {
      target: { value: 'floss' },
    });
    await waitFor(() => expect(fake.searches.at(-1)?.searchParams.get('q')).toBe('floss'));
  });

  test('says when nothing matches', async () => {
    renderApp('/search?q=zebra', fakeApi(() => json({ results: [] })).api);
    expect(await screen.findByText('Nothing matches “zebra”.')).toBeTruthy();
  });

  test('a failed search shows the reason and retries', async () => {
    let calls = 0;
    renderApp(
      '/search?q=dent',
      fakeApi(() => (++calls === 1 ? json({ error: 'database is down' }, 500) : json({ results: hits }))).api,
    );
    expect(await screen.findByText("Search didn't work")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Search' })).toBeTruthy();
  });

  test('an event opens in the day view with its editor open', async () => {
    renderApp('/search?q=dent', fakeApi().api);
    fireEvent.click(await screen.findByRole('button', { name: /^Dentist Events/ }));
    const editor = await screen.findByRole('dialog', { name: 'Edit event' });
    expect((within(editor).getByLabelText('Title') as HTMLInputElement).value).toBe('Dentist');
    expect(screen.getByRole('region', { name: 'Day' })).toBeTruthy();
  });

  test('a task opens in the task drawer', async () => {
    const fake = fakeApi();
    renderApp('/search?q=dent', fake.api);
    fireEvent.click(await screen.findByRole('button', { name: /^Buy dental floss/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Edit task' });
    expect(within(drawer).getByDisplayValue('Buy dental floss')).toBeTruthy();
  });

  test('a routine opens its page', async () => {
    const fake = fakeApi();
    renderApp('/search?q=dent', fake.api);
    fireEvent.click(await screen.findByRole('button', { name: /^Dentist hygiene/ }));
    await waitFor(() => expect(fake.paths).toContain('/api/routines/r1'));
  });
});

describe('command palette search', () => {
  test('shows results by type as you type, and offers the search page', async () => {
    const fake = fakeApi();
    renderApp('/?view=agenda', fake.api);
    await screen.findByText('Dentist');
    act(() => spotlight.open());
    fireEvent.change(await screen.findByPlaceholderText('Search or type a command…'), { target: { value: 'dent' } });
    // Spotlight highlights the query inside labels, so match each action by its whole text.
    const action = (text: string): Promise<HTMLElement> =>
      screen.findByText((_, el) => el?.tagName === 'BUTTON' && Boolean(el.textContent?.startsWith(text)));
    const searchFor = await action('Search for “dent”');
    expect(await action('Buy dental floss')).toBeTruthy();
    expect(await action('Dentist hygiene')).toBeTruthy();
    expect(fake.searches).toHaveLength(1);

    fireEvent.click(searchFor);
    expect(await screen.findByRole('list', { name: 'Search' })).toBeTruthy();
  });
});
