import { beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { json, renderApp, sessionBody, setUpInstance } from '@/testing/renderApp';

const defaults = {
  name: 'Homa',
  signUps: 'open',
  invites: 'admins',
  defaultLanguage: 'en',
  defaultHomeTz: null,
  defaultSecondaryCalendar: 'none',
};

/** A new instance: nobody signed in until the sign-up call, then Ada is its admin. */
function newInstance(adminInstance: () => Response | Promise<Response> = () => json(defaults)) {
  const sent: { path: string; body: unknown }[] = [];
  const codes: (string | null)[] = [];
  let admin = false;
  const api = async (url: URL, req: Request): Promise<Response> => {
    const record = async (): Promise<unknown> => {
      const body = await req.json();
      sent.push({ path: url.pathname, body });
      if (url.pathname === '/api/auth/sign-up/email') codes.push(req.headers.get('x-homa-setup-code'));
      return body;
    };
    switch (url.pathname) {
      case '/api/instance':
        return json(admin ? setUpInstance : { ...setUpInstance, needsSetup: true });
      case '/api/auth/get-session':
        return json(admin ? sessionBody('admin') : null);
      case '/api/auth/sign-up/email':
        await record();
        admin = true;
        return json({ token: 't', user: (sessionBody('admin') as { user: unknown }).user });
      case '/api/admin/instance':
        return req.method === 'PATCH' ? json({ ...defaults, ...((await record()) as object) }) : adminInstance();
      case '/api/settings':
        return req.method === 'PATCH'
          ? json({ homeTz: null, secondaryCalendar: 'none', palette: 'homa-light', ...((await record()) as object) })
          : json({ homeTz: null, secondaryCalendar: 'none', sharingPreset: 'private', palette: 'homa-light' });
      case '/api/calendars':
      case '/api/connections':
        return json([]);
      default:
        return json({ error: `unexpected ${url.pathname}` }, 404);
    }
  };
  return { api, sent, codes };
}

describe('setup journey', () => {
  beforeEach(() => localStorage.clear()); // the welcome remembers its step

  test('a new instance sends signed-out visitors to setup', async () => {
    renderApp('/sign-in', newInstance().api);
    expect(await screen.findByRole('heading', { name: 'Set up your Homa' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create admin account' })).toBeTruthy();
  });

  test('creates the admin, saves the instance, then goes through the welcome steps', async () => {
    const { api, sent, codes } = newInstance();
    renderApp('/', api);

    fireEvent.change(await screen.findByLabelText(/^Setup code/), { target: { value: '4321' } });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'correct horse battery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create admin account' }));

    const name = await screen.findByRole('textbox', { name: /Instance name/ });
    expect((name as HTMLInputElement).value).toBe('Homa');
    fireEvent.change(name, { target: { value: 'Family' } });
    fireEvent.click(screen.getByLabelText('Only people with an invite'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // You: only the day-one settings, not working days or the default reminder.
    await screen.findByText(/Where you are and how your week looks/);
    expect(screen.queryByText('Default reminder')).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Second calendar' }));
    fireEvent.click(
      await screen.findByRole('option', { name: 'Jalali (Solar Hijri), with Persian occasions', hidden: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Sharing: free/busy suggested for a new (private) account.
    const freeBusy = await screen.findByLabelText('People I share with see free or busy');
    expect((freeBusy as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Calendars: nothing connected, so it can be skipped.
    await screen.findByText(/Bring in the calendars you already use/);
    expect(screen.getByRole('button', { name: 'Add calendar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));

    expect(await screen.findByText("You're all set.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to my calendar' }).getAttribute('href')).toBe('/');
    expect(sent).toEqual([
      { path: '/api/auth/sign-up/email', body: expect.objectContaining({ email: 'ada@example.com', name: 'Ada' }) },
      { path: '/api/admin/instance', body: { name: 'Family', signUps: 'closed' } },
      { path: '/api/settings', body: { secondaryCalendar: 'jalali' } },
      { path: '/api/settings', body: { sharingPreset: 'freebusy' } },
    ]);

    // Back goes to the previous step, but never to the admin account, which already exists.
    for (const step of [/Bring in the calendars/, /Who can see when you're busy/, /Where you are/]) {
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(await screen.findByText(step)).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('textbox', { name: /Instance name/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(codes).toEqual(['4321']);
  });

  test('the instance step shows a loading state, then a failure with a retry', async () => {
    let fail = true;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const { api } = newInstance(async () => {
      await gate;
      return fail ? json({ error: 'database is down' }, 500) : json(defaults);
    });
    renderApp('/', api);

    fireEvent.change(await screen.findByLabelText(/^Setup code/), { target: { value: '4321' } });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'correct horse battery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create admin account' }));

    expect(await screen.findByLabelText('Loading the instance settings')).toBeTruthy();
    release();
    expect(await screen.findByText('database is down')).toBeTruthy();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Instance name/ })).toBeTruthy());
  });
});
