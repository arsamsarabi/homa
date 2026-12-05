import type { Page } from '@playwright/test';

/** Opens a page from the account menu's "Go to" list (Tasks, Routines, Polls, Booking). */
export async function goTo(page: Page, name: 'Tasks' | 'Routines' | 'Polls' | 'Booking'): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}
