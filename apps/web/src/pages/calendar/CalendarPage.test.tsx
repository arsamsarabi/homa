import { describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ownCalendar, sharedCalendar } from '@/testing/calendars';
import { type FakeApi, json, renderApp, signedIn, signedInWith } from '@/testing/renderApp';

const calendars = [
  ownCalendar({ id: 'c1', name: 'Personal', color: '#4a4e69' }),
  ownCalendar({
    id: 'c2',
    name: 'UK holidays',
    color: '#336699',
    connectionId: 'k1',
    readOnly: true,
    createdAt: '2026-11-02T00:00:00Z',
    updatedAt: '2026-11-02T00:00:00Z',
  }),
];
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
  location: 'High Street',
  allDay: false,
  tz: 'Europe/London',
  recurring: false,
  overridden: false,
};

const api =
  (occurrences: () => Response | Promise<Response>, user: FakeApi = signedIn) =>
  (url: URL, req: Request): Response | Promise<Response> => {
    if (url.pathname === '/api/calendars') return json(calendars);
    if (url.pathname === '/api/occurrences') return occurrences();
    return user(url, req);
  };

describe('calendar page', () => {
  test('shows a loader while events load', async () => {
    renderApp(
      '/?view=agenda',
      api(() => new Promise<Response>(() => {})),
    );
    expect(await screen.findByLabelText('Loading events')).toBeTruthy();
  });

  test('shows the error with a retry that loads the events', async () => {
    let calls = 0;
    renderApp(
      '/?view=agenda',
      api(() => (++calls === 1 ? json({ error: 'database is down' }, 500) : json([dentist]))),
    );
    expect(await screen.findByText("Couldn't load your events")).toBeTruthy();
    expect(screen.getByText('database is down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Dentist')).toBeTruthy();
  });

  test('lists the events in the agenda', async () => {
    renderApp(
      '/?view=agenda',
      api(() => json([dentist])),
    );
    expect(await screen.findByText('Dentist')).toBeTruthy();
    expect(screen.getByText('High Street')).toBeTruthy();
  });

  test('tentative holds from open polls show in the agenda and week, and open their poll', async () => {
    const hold = { pollId: 'p1', title: 'Book club', start: at(19), end: at(20) };
    const withHolds = (url: URL, req: Request): Response | Promise<Response> =>
      url.pathname === '/api/holds' ? json([hold]) : api(() => json([]))(url, req);
    renderApp('/?view=agenda', withHolds);
    const link = await screen.findByRole('link', { name: /Tentative hold for Book club/ });
    expect(link.getAttribute('href')).toBe('/polls/p1');
    expect(link.textContent).toContain('Tentative: Book club');
    cleanup();
    renderApp('/?view=week', withHolds);
    expect((await screen.findByRole('link', { name: /Tentative hold for Book club/ })).getAttribute('href')).toBe(
      '/polls/p1',
    );
  });

  test('overlapping events, holds and the open event each get their own lane in the day view', async () => {
    const past = (h: number, m: number): string => new Date(new Date(at(h)).getTime() + m * 60_000).toISOString();
    const standup = { ...dentist, eventId: 'e3', recurrenceId: at(15), summary: 'Standup', end: past(15, 30) };
    const hold = { pollId: 'p1', title: 'Book club', start: past(15, 15), end: at(17) };
    renderApp('/?view=day', (url, req) =>
      url.pathname === '/api/holds' ? json([hold]) : api(() => json([dentist, standup]))(url, req),
    );
    const lane = (el: HTMLElement): string => el.style.insetInlineStart;
    const block = async (name: RegExp): Promise<HTMLElement> => screen.findByRole('button', { name });
    const holdLink = await screen.findByRole('link', { name: /Tentative hold for Book club/ });
    const lanes = [lane(await block(/^Dentist/)), lane(await block(/^Standup/)), lane(holdLink)];
    expect(lanes).toEqual(['0%', `${(1 / 3) * 100}%`, `${(2 / 3) * 100}%`]);
    // The open event's placeholder keeps a lane of its own instead of covering its neighbours.
    fireEvent.click(await block(/^Standup/));
    await screen.findByRole('dialog', { name: 'Edit event' });
    const draft = document.querySelector<HTMLElement>('[data-draft]');
    expect(draft).toBeTruthy();
    expect(new Set([lane(draft as HTMLElement), lane(await block(/^Dentist/)), lane(holdLink)]).size).toBe(3);
  });

  test('hiding a calendar from the filter announces success', async () => {
    const stamp = '2026-11-01T00:00:00Z';
    const [mine, holidays] = calendars;
    expect(mine).toBeDefined();
    expect(holidays).toBeDefined();
    const personal = { ...mine, hidden: false, updatedAt: stamp };
    renderApp('/?view=agenda', async (url, req) => {
      if (url.pathname === '/api/calendars' && req.method === 'GET') return json([personal, holidays]);
      if (url.pathname === '/api/calendars/c1' && req.method === 'PATCH') {
        const body = (await req.json()) as { hidden?: boolean };
        return json({ ...personal, ...body, updatedAt: stamp });
      }
      if (url.pathname === '/api/occurrences') return json([]);
      if (url.pathname === '/api/connections') return json([]);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Calendars' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Personal' }));
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((el) => el.textContent?.includes('Personal hidden'))).toBe(true);
    });
  });

  test('the calendar filter names CalDAV accounts after their service', async () => {
    const hosts = [
      { id: 'k3', label: 'ada on dav.mailbox.org', service: 'mailbox.org' },
      { id: 'k4', label: 'ada on posteo.de', service: 'Posteo' },
      { id: 'k5', label: 'ada on calendar.zoho.eu', service: 'Zoho Calendar' },
    ];
    const stamp = '2026-11-02T00:00:00Z';
    const mine = hosts.map((h) =>
      ownCalendar({
        id: `c-${h.id}`,
        name: `${h.service} calendar`,
        color: '#336699',
        connectionId: h.id,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    );
    const accounts = hosts.map((h) => ({
      id: h.id,
      provider: 'caldav',
      label: h.label,
      status: 'ok',
      lastError: null,
      lastSyncedAt: stamp,
      notice: null,
      noticeAt: null,
      createdAt: stamp,
      calendars: [],
    }));
    const fallback = api(() => json([]));
    renderApp('/?view=agenda', (url, req) => {
      if (url.pathname === '/api/calendars') return json(mine);
      if (url.pathname === '/api/connections') return json(accounts);
      return fallback(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Calendars' }));
    for (const h of hosts) {
      expect(
        await screen.findByRole('group', { name: (name) => name.startsWith(h.service), hidden: true }),
      ).toBeTruthy();
    }
  });

  test('a response that breaks the schema is an error, not a broken page', async () => {
    renderApp(
      '/?view=agenda',
      api(() => json([{ eventId: 'e1' }])),
    );
    expect(await screen.findByText("Couldn't load your events")).toBeTruthy();
  });

  test('the calendar filter groups shared calendars by owner', async () => {
    const bob = sharedCalendar({
      id: 'c-bob',
      name: 'Bob home',
      access: 'read',
      owner: { id: 'u2', name: 'Bob' },
    });
    const busy = {
      ...dentist,
      eventId: 'e-busy',
      calendarId: 'c-busy',
      summary: '',
      description: null,
      location: null,
    };
    const busyCal = sharedCalendar({
      id: 'c-busy',
      name: 'Bob work',
      access: 'freebusy',
      owner: { id: 'u2', name: 'Bob' },
      color: '#aa5500',
    });
    renderApp('/?view=agenda', async (url, req) => {
      if (url.pathname === '/api/calendars') return json([calendars[0], bob, busyCal]);
      if (url.pathname === '/api/occurrences') return json([busy]);
      if (url.pathname === '/api/connections') return json([]);
      return signedIn(url, req);
    });
    expect(await screen.findByText('Busy')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Calendars' }));
    expect(
      await screen.findByRole('group', { name: (name) => name.includes('Shared by Bob'), hidden: true }),
    ).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Bob home', hidden: true })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Bob work', hidden: true })).toBeTruthy();
  });

  test('the toolbar has no time zone control', async () => {
    renderApp('/', signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' }));
    await screen.findByRole('button', { name: 'Today' });
    expect(screen.queryByLabelText(/time zone/i)).toBeNull();
  });

  test('shows times in the home zone, ignoring any tz in the URL', async () => {
    // 10:00 UTC on 19 November 2026: 13:30 in Tehran (not 05:00 New York).
    const meeting = {
      ...dentist,
      start: '2026-11-19T10:00:00Z',
      end: '2026-11-19T11:00:00Z',
      recurrenceId: '2026-11-19T10:00:00Z',
    };
    const tehran = signedInWith({ homeTz: 'Asia/Tehran', secondaryCalendar: 'none' });
    renderApp(
      '/?view=agenda&date=2026-11-19&tz=America/New_York',
      api(() => json([meeting]), tehran),
    );
    expect(await screen.findByText(/13:30/)).toBeTruthy();
    expect(screen.queryByText(/\b0?5:00/)).toBeNull();
  });

  test('the week starts on the day chosen in settings', async () => {
    const sunday = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none', weekStart: 0 });
    renderApp(
      '/?view=week&date=2026-11-19',
      api(() => json([]), sunday),
    );
    const week = await screen.findByRole('region', { name: /^Week$/ });
    await waitFor(() => expect(week.textContent).toMatch(/^Sun 15.*Sat 21/));
  });

  test('shows Jalali dates and Persian occasions when that calendar is on', async () => {
    const yalda = {
      ...dentist,
      start: '2026-12-21T08:00:00Z',
      end: '2026-12-21T09:00:00Z',
      recurrenceId: '2026-12-21T08:00:00Z',
    };
    const jalali = signedInWith({ homeTz: 'Asia/Tehran', secondaryCalendar: 'jalali' });
    renderApp(
      '/?view=agenda&date=2026-12-21',
      api(() => json([yalda]), jalali),
    );
    expect(await screen.findByText('Yalda Night')).toBeTruthy();
    expect(screen.getByText('30 Azar')).toBeTruthy();
  });

  test('shows Hebrew dates and Hanukkah when the Hebrew calendar is on', async () => {
    const hebrew = signedInWith({ homeTz: 'UTC', secondaryCalendar: 'hebrew' });
    renderApp(
      '/?view=agenda&date=2026-12-05',
      api(
        () =>
          json([
            {
              ...dentist,
              start: '2026-12-05T08:00:00Z',
              end: '2026-12-05T09:00:00Z',
              recurrenceId: '2026-12-05T08:00:00Z',
            },
          ]),
        hebrew,
      ),
    );
    expect((await screen.findAllByText('Hanukkah')).length).toBeGreaterThan(0);
    expect(screen.getByText('25 Kislev')).toBeTruthy();
  });

  test('a year-only calendar shows its year in the title and no day labels', async () => {
    const japanese = signedInWith({ homeTz: 'UTC', secondaryCalendar: 'japanese' });
    renderApp(
      '/?view=month&date=2026-12-05',
      api(() => json([]), japanese),
    );
    expect(await screen.findByText(/^(Reiwa 8|8 Reiwa)$/)).toBeTruthy();
    expect(screen.queryByText('Dec 5')).toBeNull();
  });

  test('travel time shows in the agenda and the day view, and only timed events can have it', async () => {
    const drive = { ...dentist, travelMinutes: 30 };
    renderApp(
      '/?view=agenda',
      api(() => json([drive])),
    );
    expect(await screen.findByText('30 min travel time')).toBeTruthy();
    fireEvent.click(screen.getByText('Dentist'));
    const form = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(within(form).getByRole('button', { name: 'Travel time' }).textContent).toBe('30 min travel time');
    fireEvent.click(within(form).getByRole('switch', { name: 'All day' }));
    expect(within(form).queryByRole('button', { name: 'Travel time' })).toBeNull();
  });

  test('the travel time hint shows only on calendars whose provider has no travel time', async () => {
    const stamp = '2026-11-02T00:00:00Z';
    const accounts = [
      { id: 'k6', label: 'ada on caldav.icloud.com', syncsTravel: true },
      { id: 'k7', label: 'ada on caldav.fastmail.com', syncsTravel: false },
    ].map((a) => ({
      ...a,
      provider: 'caldav',
      status: 'ok',
      lastError: null,
      lastSyncedAt: stamp,
      notice: null,
      noticeAt: null,
      createdAt: stamp,
      calendars: [],
    }));
    const synced = accounts.map((a) =>
      ownCalendar({
        id: `c-${a.id}`,
        name: a.label,
        color: '#336699',
        connectionId: a.id,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    );
    const events = synced.map((c, i) => ({ ...dentist, eventId: `e-${c.id}`, calendarId: c.id, summary: `Trip ${i}` }));
    const fallback = api(() => json(events));
    renderApp('/?view=agenda', (url, req) => {
      if (url.pathname === '/api/calendars') return json(synced);
      if (url.pathname === '/api/connections') return json(accounts);
      return fallback(url, req);
    });
    fireEvent.click(await screen.findByText('Trip 1'));
    const fastmail = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(await within(fastmail).findByText('Only in Homa, not synced')).toBeTruthy();
    cleanup();
    renderApp('/?view=agenda', (url, req) => {
      if (url.pathname === '/api/calendars') return json(synced);
      if (url.pathname === '/api/connections') return json(accounts);
      return fallback(url, req);
    });
    fireEvent.click(await screen.findByText('Trip 0'));
    const icloud = await screen.findByRole('dialog', { name: 'Edit event' });
    await screen.findByText('Travel time');
    expect(within(icloud).queryByText('Only in Homa, not synced')).toBeNull();
  });

  test('the day view draws travel time above the event', async () => {
    renderApp(
      '/?view=day',
      api(() => json([{ ...dentist, travelMinutes: 60 }])),
    );
    expect(await screen.findByText('1 hr travel time', { selector: 'div > span' })).toBeTruthy();
  });

  test("a subscription's event opens as details, not a form", async () => {
    const holiday = { ...dentist, eventId: 'e2', calendarId: 'c2', summary: 'Bank holiday', location: null };
    renderApp(
      '/?view=agenda',
      api(() => json([dentist, holiday])),
    );
    fireEvent.click(await screen.findByText('Bank holiday'));
    const details = await screen.findByRole('dialog', { name: 'Edit event' });
    expect(details.textContent).toContain("This event is from a read-only calendar and can't be changed here.");
    expect(details.textContent).toContain('UK holidays');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('the editor can choose Jalali for a yearly repeat', async () => {
    const posted: Record<string, unknown>[] = [];
    const jalali = signedInWith({ homeTz: 'UTC', secondaryCalendar: 'jalali' });
    renderApp('/?view=agenda', async (url, req) => {
      if (url.pathname === '/api/events' && req.method === 'POST') {
        const body = (await req.json()) as Record<string, unknown>;
        posted.push(body);
        return json(
          {
            ...body,
            id: 'e9',
            uid: 'u9',
            exdates: [],
            rdates: [],
            reminders: [],
            createdAt: '2026-12-06T00:00:00Z',
            updatedAt: '2026-12-06T00:00:00Z',
          },
          201,
        );
      }
      return api(() => json([]), jalali)(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: /New event/ }));
    const form = await screen.findByRole('dialog', { name: 'New event' });
    fireEvent.click(within(form).getByRole('button', { name: 'Repeat' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Every year' }));
    expect(await within(form).findByRole('radio', { name: 'Jalali' })).toBeTruthy();
    fireEvent.click(within(form).getByRole('radio', { name: 'Jalali' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ rrule: 'FREQ=YEARLY', repeatCalendar: 'jalali' });
  });

  test('picking a location suggestion keeps the event open', async () => {
    renderApp('/?view=week', (url, req) => {
      if (url.pathname === '/api/places/search')
        return json({
          results: [{ id: '1', name: 'The library', label: 'The library, London', lat: 51.5, lng: -0.12 }],
        });
      if (url.pathname === '/api/places/geocode') return json({ error: 'Not found' }, 404);
      if (url.pathname === '/api/maps/style') return json({ version: 8, sources: {}, layers: [] });
      return api(() => json([]))(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: /New event/ }));
    const form = await screen.findByRole('dialog', { name: 'New event' });
    const location = within(form).getByRole('combobox', { name: 'Location' });
    fireEvent.change(location, { target: { value: 'libr' } });
    const option = await screen.findByRole('option', { name: 'The library, London', hidden: true });
    fireEvent.pointerDown(option);
    fireEvent.click(option);
    expect(screen.getByRole('dialog', { name: 'New event' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Keep editing' })).toBeNull();
    await waitFor(() => expect((location as HTMLInputElement).value).toBe('The library'));
  });

  test('letter keys switch the view', async () => {
    renderApp(
      '/?view=week',
      api(() => json([dentist])),
    );
    expect(await screen.findByRole('region', { name: 'Week' })).toBeTruthy();
    fireEvent.keyDown(document.documentElement, { key: 'm', code: 'KeyM' });
    expect(await screen.findByRole('region', { name: 'Month' })).toBeTruthy();
  });

  test('shortcut hints sit beside the buttons, unless turned off in settings', async () => {
    renderApp(
      '/?view=week',
      api(() => json([])),
    );
    const newEvent = await screen.findByRole('button', { name: /New event/ });
    await waitFor(() => expect(newEvent.querySelector('kbd')?.textContent).toBe('C'));
    expect(screen.getByRole('button', { name: /Today/ }).querySelector('kbd')?.textContent).toBe('T');
    cleanup();

    const off = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none', showShortcutHints: false });
    renderApp(
      '/?view=week',
      api(() => json([]), off),
    );
    const plain = await screen.findByRole('button', { name: /New event/ });
    expect(plain.querySelector('kbd')).toBeNull();
  });

  test('work week shows five weekdays and is in the view menu', async () => {
    renderApp(
      '/?view=workWeek&date=2026-11-19',
      api(() => json([])),
    );
    const week = await screen.findByRole('region', { name: /^Work week$/ });
    await waitFor(() => expect(week.textContent).toMatch(/Mon 16/));
    expect(week.textContent).toMatch(/Fri 20/);
    expect(week.textContent ?? '').not.toMatch(/Sat /);
    expect(screen.getByRole('combobox', { name: 'View' })).toBeTruthy();
  });

  test('previous and next sit around the date title and step the week', async () => {
    renderApp(
      '/?view=week&date=2026-11-19',
      api(() => json([])),
    );
    const week = await screen.findByRole('region', { name: /^Week$/ });
    await waitFor(() => expect(week.textContent).toMatch(/Mon 16/));
    expect(screen.getByRole('button', { name: 'Previous' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await waitFor(() => expect(week.textContent).toMatch(/Mon 9/));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(week.textContent).toMatch(/Mon 16/));
  });

  test('the date title opens the picker, and a day keeps the view', async () => {
    renderApp(
      '/?view=week&date=2026-11-19',
      api(() => json([])),
    );
    const week = await screen.findByRole('region', { name: /^Week$/ });
    await waitFor(() => expect(week.textContent).toMatch(/Mon 16/));
    fireEvent.click(screen.getByRole('button', { name: /November 2026/ }));
    const picker = await screen.findByRole('dialog');
    const day = within(picker)
      .getAllByRole('button')
      .find((b) => b.textContent === '25' && !b.hasAttribute('data-outside'));
    expect(day).toBeTruthy();
    fireEvent.click(day as HTMLElement);
    await waitFor(() => expect(week.textContent).toMatch(/Mon 23/));
    expect(screen.getByRole('combobox', { name: 'View' })).toHaveProperty('value', 'Week');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('Escape closes the date picker', async () => {
    renderApp(
      '/?view=week&date=2026-11-19',
      api(() => json([])),
    );
    await screen.findByRole('region', { name: /^Week$/ });
    fireEvent.click(screen.getByRole('button', { name: /November 2026/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('Jalali day numbers appear in the date picker', async () => {
    const jalali = signedInWith({ homeTz: 'Asia/Tehran', secondaryCalendar: 'jalali' });
    renderApp(
      '/?view=week&date=2026-12-21',
      api(() => json([]), jalali),
    );
    await screen.findByRole('region', { name: /^Week$/ });
    fireEvent.click(screen.getByRole('button', { name: /December 2026/ }));
    const picker = await screen.findByRole('dialog');
    const yalda = within(picker)
      .getAllByRole('button')
      .find(
        (b) =>
          (b.textContent ?? '').includes('21') &&
          (b.textContent ?? '').includes('30') &&
          !b.hasAttribute('data-outside'),
      );
    expect(yalda).toBeTruthy();
  });
});
