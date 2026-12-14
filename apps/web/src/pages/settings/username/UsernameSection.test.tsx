import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';

describe('settings: username', () => {
  test('checks the shape, says when it is taken, and saves a free one', async () => {
    const patched: unknown[] = [];
    renderApp('/settings', async (url, req) => {
      if (url.pathname === '/api/settings' && req.method === 'PATCH') {
        const body = (await req.json()) as { username: string };
        patched.push(body);
        if (body.username === 'bob') return json({ error: 'That username is taken' }, 409);
        return json({ homeTz: null, secondaryCalendar: 'none', palette: 'homa-light', username: body.username });
      }
      if (url.pathname === '/api/settings')
        return json({ homeTz: null, secondaryCalendar: 'none', palette: 'homa-light', username: 'ada' });
      return signedIn(url, req);
    });
    const ui = within(await screen.findByRole('region', { name: 'Username' }));
    const input = (await ui.findByDisplayValue('ada')) as HTMLInputElement;
    const save = ui.getByRole('button', { name: 'Save username' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'a!' } });
    expect(ui.getByText('Use 3 to 30 of a-z, 0-9 and dashes.')).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'bob' } });
    fireEvent.click(save);
    expect(await ui.findByText('That username is taken.')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'ada-l' } });
    fireEvent.click(save);
    await waitFor(() => expect(patched).toEqual([{ username: 'bob' }, { username: 'ada-l' }]));
    expect(await ui.findByText('Saved')).toBeTruthy();
  });
});
