import { expect, type Page } from '@playwright/test';

/** Opens a page from the account menu's first group (Tasks, Routines, Polls, Booking, Reminders). */
export async function goTo(page: Page, name: 'Tasks' | 'Routines' | 'Polls' | 'Booking' | 'Reminders'): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Goes through the welcome (You, Sharing, Calendars) with its suggestions, then on to the calendar. */
export async function finishWelcome(page: Page): Promise<void> {
  await expect(page.getByText(/Where you are and how your week looks/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/Who can see when you're busy/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('link', { name: 'Go to my calendar' }).click();
}
