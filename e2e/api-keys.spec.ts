import { expect, test } from '@playwright/test';

// Uses its own account. The `request` fixture has no session cookie, so only the key signs in.
const email = `api-keys-${Date.now()}@example.com`;

test('api keys: a read key reads, may not write, and stops working once revoked @smoke', async ({ page, request }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Developer');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();

  await page.goto('/settings?tab=developer');
  await page.getByRole('button', { name: 'Create key' }).click();
  const drawer = page.getByRole('dialog', { name: 'Create API key' });
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('E2e script');
  // Read is ticked by default.
  await expect(drawer.getByRole('checkbox', { name: /^Read/ })).toBeChecked();
  await drawer.getByRole('button', { name: 'Create key' }).click();
  const secret = drawer.getByLabel('API key', { exact: true });
  await expect(secret).not.toHaveValue('');
  const key = await secret.inputValue();
  await drawer.getByRole('button', { name: 'Done' }).click();
  await expect(drawer).toBeHidden();

  const auth = { Authorization: `Bearer ${key}` };
  expect((await request.get('/api/calendars', { headers: auth })).status()).toBe(200);
  // Without the key there's no session here.
  expect((await request.get('/api/calendars')).status()).toBe(401);
  const write = await request.post('/api/calendars', { headers: auth, data: { name: 'Nope', color: '#22223b' } });
  expect(write.status()).toBe(403);

  await page.getByRole('button', { name: 'Revoke', exact: true }).click();
  await page.getByRole('button', { name: 'Revoke key' }).click();
  await expect(page.getByText('No API keys yet.')).toBeVisible();
  expect((await request.get('/api/calendars', { headers: auth })).status()).toBe(401);
});
