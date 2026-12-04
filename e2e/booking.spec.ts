import { expect, type Locator, type Page, test } from '@playwright/test';

// The owner makes booking types; a guest with no account books them in a separate browser context.
const stamp = Date.now();
const username = `owner-${stamp}`;

const toastsGone = async (page: Page): Promise<void> => {
  await page.mouse.move(0, 0);
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
};

/** A booking type open all day, every day, with no notice, so a free time exists whatever the CI clock says. */
async function newBookingType(page: Page, title: string, approval: boolean): Promise<void> {
  await page.goto('/booking');
  await page.getByRole('button', { name: 'New booking type' }).click();
  const drawer = page.getByRole('dialog', { name: 'New booking type' });
  await drawer.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await drawer.getByRole('combobox', { name: 'Plan between' }).selectOption('0');
  // Exact: "and" alone is a substring of other labels.
  await drawer.getByRole('combobox', { name: 'and', exact: true }).selectOption('1440');
  // Mantine's Chip input is 0×0, so check() can't click it: dispatch the click instead.
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    const box = drawer.getByRole('checkbox', { name: day });
    if (!(await box.isChecked())) await box.dispatchEvent('click');
    await expect(box).toBeChecked();
  }
  await drawer.getByRole('combobox', { name: 'Minimum notice' }).selectOption('0');
  if (approval) {
    // Mantine's switch input is visually hidden behind its track.
    const ask = drawer.getByRole('switch', { name: 'Ask me to approve' });
    await ask.dispatchEvent('click');
    await expect(ask).toBeChecked();
  }
  await drawer.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(drawer).toBeHidden();
}

/** The guest picks the first day with free times (this month, else the next) and its first time. */
async function pickFirstTime(guest: Page): Promise<void> {
  const month = guest.locator('section[aria-labelledby="booking-month"]');
  await expect(month).toHaveAttribute('aria-busy', 'false');
  // Days with times are named "…, 3 times free"; the rest "…, no free times" and disabled.
  const free: Locator = month.getByRole('button', { name: /\d+ times? free$/ });
  // On the month's last evening the free times may all be next month.
  if ((await free.count()) === 0) await guest.getByRole('button', { name: 'Next month' }).click();
  await free.first().click();
  await guest
    .getByRole('region', { name: /^Times on / })
    .getByRole('button')
    .first()
    .click();
}

async function book(guest: Page, name: string): Promise<void> {
  await guest.getByLabel('Your name').fill(name);
  await guest.getByLabel('Your email').fill(`guest-${stamp}@example.com`);
  await guest.getByRole('button', { name: 'Book', exact: true }).click();
}

test('booking: a guest books a time, and asks for one the owner approves @smoke', async ({ page, browser }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Booking Owner');
  await page.getByLabel('Email').fill(`booking-${stamp}@example.com`);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();

  // Booking links need a username (Settings → General).
  await page.goto('/settings');
  await page.getByRole('textbox', { name: 'Username', exact: true }).fill(username);
  await page.getByRole('button', { name: 'Save username' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await newBookingType(page, 'Quick chat', false);
  // The type's public link is on the page to copy.
  await expect(page.getByText(`/b/${username}/quick-chat`)).toBeVisible();

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/b/${username}/quick-chat`);
  await expect(guest.getByRole('heading', { name: 'Quick chat', level: 1 })).toBeVisible();
  await pickFirstTime(guest);
  await book(guest, 'Guest Ann');
  await expect(guest.getByRole('heading', { name: 'Booked' })).toBeVisible();

  await page.goto('/booking');
  await expect(page.getByText('Quick chat with Guest Ann')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel Quick chat with Guest Ann' })).toBeVisible();

  // Ask me to approve: the guest's booking is a request until the owner approves it.
  await newBookingType(page, 'Approval chat', true);
  await guest.goto(`/b/${username}/approval-chat`);
  await expect(guest.getByText('Bookings here wait for approval.', { exact: false })).toBeVisible();
  await pickFirstTime(guest);
  await book(guest, 'Guest Bo');
  await expect(guest.getByRole('heading', { name: 'Requested' })).toBeVisible();

  await page.goto('/booking');
  await expect(page.getByText('Waiting for you')).toBeVisible();
  await toastsGone(page);
  await page.getByRole('button', { name: 'Approve Approval chat with Guest Bo' }).click();
  await expect(page.getByRole('button', { name: 'Cancel Approval chat with Guest Bo' })).toBeVisible();
  await expect(page.getByText('Waiting for you')).toHaveCount(0);
  await guestContext.close();
});
