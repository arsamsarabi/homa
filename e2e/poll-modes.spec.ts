import { expect, type Page, test } from '@playwright/test';
import { goTo } from './nav';

// Own accounts: Ada plans a trip, both paint, Ada picks the days and they land in Bob's calendar.
const stamp = Date.now();
const ada = `modes-ada-${stamp}@example.com`;
const bob = `modes-bob-${stamp}@example.com`;
const title = `Lake trip ${stamp}`;

async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();
}

async function paintAndSave(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Mark the rest free' }).click();
  await page.getByRole('button', { name: 'Save my answer' }).click();
  await expect(page.getByText('Answer saved').first()).toBeAttached();
}

test('a trip poll from paint to calendar @smoke', async ({ page, browser }) => {
  const other = await browser.newContext();
  const bobPage = await other.newPage();
  await signUp(bobPage, 'Bob Modes', bob);
  await signUp(page, 'Ada Modes', ada);

  await goTo(page, 'Polls');
  await page.getByRole('button', { name: 'New poll' }).first().click();
  const editor = page.getByRole('dialog', { name: 'New poll' });
  await editor.getByLabel('Title').fill(title);
  await editor.getByRole('radiogroup', { name: 'Kind of poll' }).getByText('Trip', { exact: true }).click();
  await editor.getByLabel('First day').fill('2030-08-01');
  await editor.getByLabel('Last day').fill('2030-08-07');
  await editor.getByLabel('Nights from').fill('2');
  await editor.getByLabel('Nights to').fill('2');
  const people = editor.getByPlaceholder('Search people or circles');
  await people.fill(bob);
  await expect(page.getByRole('option', { name: new RegExp(bob) })).toBeVisible({ timeout: 15_000 });
  await people.press('ArrowDown');
  await people.press('Enter');
  await expect(editor.getByText('Bob Modes').first()).toBeVisible();
  await editor.getByRole('button', { name: 'Send to people' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  await bobPage.goto('/polls');
  await bobPage.getByRole('link', { name: new RegExp(title) }).click();
  await paintAndSave(bobPage);

  // The organizer is required, so Ada answers too.
  await page.reload();
  await paintAndSave(page);
  // Let the toast clear before the next pointer action (homa-e2e-overlay-flake). The text itself
  // stays in the screen-reader announcer, so wait on the toast element, not the words.
  await page.mouse.move(0, 0);
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 15_000 });
  // The People tab shows everyone's rows and where they overlap; Best times has the Pick buttons.
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('rowheader', { name: /Bob Modes/ })).toBeVisible();
  await expect(page.getByRole('cell', { name: /everyone needed can come/ }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Best times' }).click();
  await page
    .getByRole('button', { name: /^Pick / })
    .first()
    .click();
  await page.getByRole('dialog', { name: 'Set the time' }).getByRole('button', { name: 'Set the time' }).click();
  await expect(page.getByText(/The time is set/).first()).toBeVisible();

  await bobPage.goto('/?view=agenda&date=2030-08-01');
  await expect(bobPage.getByText(title).first()).toBeVisible();
  await other.close();
});
