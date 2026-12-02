import { expect, type Page, test } from '@playwright/test';

// A routine gets sessions placed in free time; marking one done shows on its page.
const stamp = Date.now();
const password = 'correct horse battery';

const toastsGone = async (page: Page): Promise<void> => {
  await page.mouse.move(0, 0);
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
};

test('create a routine, see its sessions and mark one done @smoke', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Rita Routine');
  await page.getByLabel('Email').fill(`routine-${stamp}@example.com`);
  await page.locator('input[name=password]').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();

  await page.getByRole('link', { name: 'Routines' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Routines' })).toBeVisible();
  await page.getByRole('button', { name: 'New routine' }).first().click();

  // Defaults: 1 hour, any time of day, every weekday. Only the title and the weekly count change.
  const drawer = page.getByRole('dialog', { name: 'New routine' });
  await drawer.getByRole('textbox', { name: 'Title' }).fill('Gym');
  await drawer.getByRole('textbox', { name: 'Sessions a week' }).fill('2');
  await drawer.getByRole('combobox', { name: 'Time of day' }).selectOption('any');
  await drawer.getByRole('button', { name: 'Save routine' }).click();
  await expect(drawer).toBeHidden();

  await expect(page.getByText(/of 2 sessions this week/)).toBeVisible();
  await toastsGone(page);
  await page.getByRole('link', { name: /Gym/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gym' })).toBeVisible();

  // Late on a Sunday this week may be full, so only expect something upcoming (next week fills in).
  const upcoming = page.getByRole('region', { name: 'Upcoming sessions' });
  const done = upcoming.getByRole('button', { name: /^Done, / });
  await expect(done.first()).toBeVisible();
  await toastsGone(page);
  await done.first().click();
  await expect(done.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(upcoming.getByText('✓ Done')).toBeVisible();
});
