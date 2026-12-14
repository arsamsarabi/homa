import { beforeEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';

/** Ada, just signed up: settings saves are recorded; `connections` is what she has connected. */
function newAccount(connections: unknown[] = []) {
  const sent: unknown[] = [];
  const api = async (url: URL, req: Request): Promise<Response> => {
    if (url.pathname === '/api/settings' && req.method === 'PATCH') {
      const body = await req.json();
      sent.push(body);
      return json({
        homeTz: null,
        secondaryCalendar: 'none',
        sharingPreset: 'private',
        palette: 'homa-light',
        ...body,
      });
    }
    if (url.pathname === '/api/settings')
      return json({ homeTz: null, secondaryCalendar: 'none', sharingPreset: 'private', palette: 'homa-light' });
    if (url.pathname === '/api/calendars') return json([]);
    if (url.pathname === '/api/connections') return json(connections);
    return signedIn(url, req);
  };
  return { api, sent };
}

describe('onboarding', () => {
  beforeEach(() => localStorage.clear()); // the welcome remembers its step

  test('a new account goes through You, Sharing and Calendars, saving each', async () => {
    const { api, sent } = newAccount();
    renderApp('/onboarding', api);

    expect(await screen.findByRole('heading', { name: 'Welcome to Homa, Ada' })).toBeTruthy();
    await screen.findByText(/Where you are and how your week looks/);
    // The first step a new account sees has nothing to go back to.
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Second calendar' }));
    fireEvent.click(
      await screen.findByRole('option', { name: 'Jalali (Solar Hijri), with Persian occasions', hidden: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    fireEvent.click(await screen.findByLabelText('Only me'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText("You're all set.")).toBeTruthy();
    expect(sent).toEqual([{ secondaryCalendar: 'jalali' }, { sharingPreset: 'private' }]);
  });

  test('with a calendar already connected, the Calendars step says Continue', async () => {
    const connection = {
      id: 'k1',
      provider: 'caldav',
      label: 'ada on caldav.icloud.com',
      status: 'ok',
      lastSyncedAt: null,
      lastError: null,
      notice: null,
      noticeAt: null,
      createdAt: '2026-11-02T00:00:00Z',
      calendars: [],
    };
    const { api } = newAccount([connection]);
    renderApp('/onboarding', api);

    await screen.findByText(/Where you are and how your week looks/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByLabelText('Only me');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText(/Bring in the calendars you already use/);
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull();
  });

  test('a reload carries on from the step it was on, until the welcome is done', async () => {
    const { api } = newAccount();
    renderApp('/onboarding', api);
    await screen.findByText(/Where you are and how your week looks/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByLabelText('Only me');

    cleanup(); // the reload
    renderApp('/onboarding', api);
    expect(await screen.findByLabelText('Only me')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Go to my calendar' }));

    cleanup();
    renderApp('/onboarding', api);
    expect(await screen.findByText(/Where you are and how your week looks/)).toBeTruthy();
  });
});
