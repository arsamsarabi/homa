import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const saved = { homeTz: 'Asia/Tehran', secondaryCalendar: 'none' };

describe('settings page', () => {
  test('shows the saved settings and saves a change', async () => {
    const sent: unknown[] = [];
    const user = signedInWith(saved);
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await req.json();
        sent.push(body);
        return json({ ...saved, palette: 'homa-light', ...body });
      }
      return user(url, req);
    });
    expect(((await screen.findByRole('combobox', { name: 'Home time zone' })) as HTMLInputElement).value).toBe(
      'Asia/Tehran',
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Second calendar' }));
    fireEvent.click(
      await screen.findByRole('option', { name: 'Jalali (Solar Hijri), with Persian occasions', hidden: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toEqual([{ secondaryCalendar: 'jalali' }]));
  });

  test('the script choice shows once a second calendar is chosen, and saves with it', async () => {
    const sent: unknown[] = [];
    const user = signedInWith(saved);
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await req.json();
        sent.push(body);
        return json({ ...saved, palette: 'homa-light', ...body });
      }
      return user(url, req);
    });
    fireEvent.click(await screen.findByRole('combobox', { name: 'Second calendar' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Hebrew, with Jewish holidays', hidden: true }));
    expect(screen.queryByText('Second calendar dates in')).toBeTruthy();
    fireEvent.click(screen.getByLabelText("The calendar's own script"));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toEqual([{ secondaryCalendar: 'hebrew', secondaryCalendarScript: 'native' }]));
  });

  test('a failed save shows why', async () => {
    const user = signedInWith(saved);
    renderApp('/settings', (url, req) =>
      url.pathname === '/api/settings' && req.method === 'PATCH'
        ? json({ error: 'database is down' }, 500)
        : user(url, req),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Couldn't save your settings: database is down")).toBeTruthy();
  });
});

describe('settings page: planning', () => {
  test('hours, days and the suggestion switch save; reset restores the default', async () => {
    const sent: Record<string, unknown>[] = [];
    const user = signedInWith(saved);
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await req.json();
        sent.push(body);
        return json({ ...saved, palette: 'homa-light', ...body });
      }
      return user(url, req);
    });
    const from = (await screen.findByRole('combobox', { name: 'Plan between' })) as HTMLSelectElement;
    expect(from.value).toBe('540');
    fireEvent.change(from, { target: { value: '480' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'and' }), { target: { value: '1020' } });
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Planning' })).getByRole('checkbox', { name: 'Saturday' }),
    );
    // The label sits in a div that happy-dom doesn't associate, so go through the label text.
    fireEvent.click(screen.getByText('Suggest tasks without a due date when planning'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent[0]).toEqual({
        planningHours: { from: 480, to: 1020, days: 126 },
        planSuggestUndated: false,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent[1]).toEqual({ planningHours: { from: 540, to: 1080, days: 62 } }));
  });

  test('a start after the end blocks saving', async () => {
    renderApp('/settings', signedInWith(saved));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Plan between' }), { target: { value: '1110' } });
    expect(screen.getByText('Start must be before the end.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('settings page: work week and papers', () => {
  test('day boxes toggle, and the last selected day stays on', async () => {
    renderApp('/settings', signedInWith(saved));
    const week = await screen.findByRole('group', { name: 'Work week' });
    const monday = within(week).getByRole('checkbox', { name: 'Monday' }) as HTMLInputElement;
    const friday = within(week).getByRole('checkbox', { name: 'Friday' }) as HTMLInputElement;
    expect(within(week).getByText('Mon')).toBeTruthy();
    expect(within(week).queryByText('M', { exact: true })).toBeNull();
    expect(monday.checked).toBe(true);
    fireEvent.click(monday);
    expect(monday.checked).toBe(false);
    fireEvent.click(within(week).getByRole('checkbox', { name: 'Tuesday' }));
    fireEvent.click(within(week).getByRole('checkbox', { name: 'Wednesday' }));
    fireEvent.click(within(week).getByRole('checkbox', { name: 'Thursday' }));
    expect(friday.checked).toBe(true);
    expect(friday.disabled).toBe(true);
    fireEvent.click(friday);
    expect(friday.checked).toBe(true);
  });

  test('each tab’s titled sections sit in papers', async () => {
    renderApp('/settings', signedInWith(saved));
    const inPaper = (name: string): void => {
      expect(screen.getByRole('heading', { name }).closest('.mantine-Paper-root')).toBeTruthy();
    };
    expect(await screen.findByRole('heading', { name: 'Appearance' })).toBeTruthy();
    inPaper('Appearance');
    inPaper('Planning');
    inPaper('Username');
    expect(screen.getByRole('button', { name: 'Save' }).closest('.mantine-Paper-root')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Calendars' }));
    await screen.findByRole('heading', { name: 'Calendars' });
    inPaper('Calendars');
    fireEvent.click(screen.getByRole('tab', { name: 'Notifications' }));
    await screen.findByRole('heading', { name: 'Notifications on this device' });
    inPaper('Notifications on this device');
    fireEvent.click(screen.getByRole('tab', { name: 'People' }));
    await screen.findByRole('heading', { name: 'People' });
    inPaper('People');
    fireEvent.click(screen.getByRole('tab', { name: 'Sharing' }));
    await screen.findByRole('heading', { name: 'Sharing' });
    inPaper('Sharing');
    fireEvent.click(screen.getByRole('tab', { name: 'Security' }));
    await screen.findByRole('heading', { name: 'Security' });
    inPaper('Security');
    fireEvent.click(screen.getByRole('tab', { name: 'Developer' }));
    await screen.findByRole('heading', { name: 'API keys' });
    inPaper('API keys');
    fireEvent.click(screen.getByRole('tab', { name: 'Import and export' }));
    await screen.findByRole('heading', { name: 'Import and export' });
    inPaper('Import and export');
  });
});

describe('settings page: reminders', () => {
  test('the default reminder saves, and push says when this browser can’t', async () => {
    const sent: unknown[] = [];
    const user = signedInWith(saved);
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = await req.json();
        sent.push(body);
        return json({ ...saved, palette: 'homa-light', ...body });
      }
      return user(url, req);
    });
    const select = (await screen.findByRole('combobox', { name: /^Default reminder/ })) as HTMLSelectElement;
    expect(select.value).toBe('10');
    fireEvent.change(select, { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toEqual([{ defaultReminderMinutes: 60 }]));
    fireEvent.change(select, { target: { value: 'none' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent[1]).toEqual({ defaultReminderMinutes: null }));
    // happy-dom has no PushManager.
    fireEvent.click(screen.getByRole('tab', { name: 'Notifications' }));
    expect(await screen.findByText(/This browser can't receive push notifications/)).toBeTruthy();
  });

  test('breadcrumbs lead back to the calendar and name the open tab', async () => {
    renderApp('/settings?tab=people', signedInWith(saved));
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Calendar' }).getAttribute('href')).toBe('/');
    expect(within(trail).getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings');
    expect(within(trail).getByText('People').getAttribute('aria-current')).toBe('page');
  });
});
