import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { json, renderApp, signedInWith } from '@/testing/renderApp';

const admin = signedInWith({ homeTz: 'Europe/London', secondaryCalendar: 'none' }, 'admin');

describe('admin: people', () => {
  test('lists accounts and deletes one after its email is typed', async () => {
    const removed: unknown[] = [];
    renderApp('/admin?tab=users', async (url, req) => {
      if (url.pathname === '/api/auth/admin/list-users')
        return json({
          users: [
            { id: 'u-bob', name: 'Bob', email: 'bob@example.com', role: 'user', createdAt: '2030-01-01T00:00:00Z' },
          ],
          total: 1,
        });
      if (url.pathname === '/api/auth/admin/remove-user') {
        removed.push(await req.json());
        return json({ success: true });
      }
      return admin(url, req);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete bob@example.com' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this account?' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete account' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Type their email/), { target: { value: 'Bob@example.com' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(removed).toEqual([{ userId: 'u-bob' }]));
  });
});
