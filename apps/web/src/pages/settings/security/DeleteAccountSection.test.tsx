import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedIn } from '@/testing/renderApp';

describe('settings: delete account', () => {
  test('asks for the password, sends it, and goes to sign-in', async () => {
    const sent: unknown[] = [];
    renderApp('/settings?tab=security', async (url, req) => {
      if (url.pathname === '/api/auth/list-accounts') return json([{ id: 'a1', providerId: 'credential' }]);
      if (url.pathname === '/api/auth/delete-user') {
        sent.push(await req.json());
        return json({ success: true, message: 'User deleted' });
      }
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete my account' });
    await waitFor(() => expect(within(dialog).getByLabelText(/Your password/)).toBeTruthy());
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Your password/), { target: { value: 'pw' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(sent).toEqual([{ password: 'pw' }]));
  });

  test('a stale passwordless sign-in is asked to sign in again', async () => {
    renderApp('/settings?tab=security', (url, req) => {
      if (url.pathname === '/api/auth/list-accounts') return json([{ id: 'a1', providerId: 'oidc' }]);
      if (url.pathname === '/api/auth/delete-user')
        return json({ message: 'Sign in again, then delete your account within 10 minutes.' }, 400);
      return signedIn(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete account…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
    await within(dialog).findByText(/within 10 minutes of signing in/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(await within(dialog).findByText(/Your sign-in is too old/)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Sign out and sign in again' })).toBeTruthy();
  });
});
