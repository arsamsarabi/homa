import { expect, type Page, test } from '@playwright/test';
import { goTo } from './nav';

// Uses its own accounts: Ada asks, Bob answers, Ada sets the time.
const stamp = Date.now();
const ada = `polls-ada-${stamp}@example.com`;
const bob = `polls-bob-${stamp}@example.com`;
const title = `Book club ${stamp}`;

async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();
}

test('ask a group, answer, and set the time @smoke', async ({ page, browser }) => {
  const other = await browser.newContext();
  const bobPage = await other.newPage();
  await signUp(bobPage, 'Bob Polls', bob);
  await signUp(page, 'Ada Polls', ada);

  // Ada asks Bob about two evenings.
  await goTo(page, 'Polls');
  await page.getByRole('button', { name: 'New poll' }).first().click();
  const editor = page.getByRole('dialog', { name: 'New poll' });
  await editor.getByLabel('Title').fill(title);
  const people = editor.getByPlaceholder('Search people or circles');
  await people.fill(bob);
  await expect(page.getByRole('option', { name: new RegExp(bob) })).toBeVisible({ timeout: 15_000 });
  await people.press('ArrowDown');
  await people.press('Enter');
  await expect(editor.getByText('Bob Polls')).toBeVisible();
  for (const at of ['2030-12-06T19:00', '2030-12-07T18:00']) {
    await editor.getByLabel(/^Add a time/).fill(at);
    await editor.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await expect(editor.getByRole('list', { name: 'Times' }).getByRole('listitem')).toHaveCount(2);
  await editor.getByRole('button', { name: 'Send to people' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  // Bob ranks the first evening and says he can't do the second.
  await bobPage.goto('/polls');
  await bobPage.getByRole('link', { name: new RegExp(title) }).click();
  const unranked = bobPage.getByRole('list', { name: 'Not ranked yet' });
  await expect(unranked.getByRole('listitem')).toHaveCount(2);
  await unranked.getByRole('listitem').first().getByRole('button', { name: 'Rank' }).click();
  await unranked.getByRole('listitem').first().getByRole('button', { name: "Can't" }).click();
  await expect(bobPage.getByRole('list', { name: 'Your order' }).getByRole('listitem')).toHaveCount(1);
  await bobPage.getByRole('button', { name: 'Save my answer' }).click();
  await expect(bobPage.getByText('Answer saved').first()).toBeAttached();

  // Ada sees it recommended and sets it; it lands in both calendars.
  // The organizer is a required participant, so Ada answers too.
  await page.reload();
  const adaUnranked = page.getByRole('list', { name: 'Not ranked yet' });
  await expect(adaUnranked.getByRole('listitem')).toHaveCount(2);
  await adaUnranked.getByRole('listitem').first().getByRole('button', { name: 'Rank' }).click();
  await page.getByRole('button', { name: 'Save my answer' }).click();
  await expect(page.getByText(/Recommended:/)).toBeVisible();
  await page
    .getByRole('button', { name: /^Pick / })
    .first()
    .click();
  const modal = page.getByRole('dialog', { name: 'Set the time' });
  await expect(modal.getByText('1 other person gets it in their calendar.')).toBeVisible();
  await modal.getByRole('button', { name: 'Set the time' }).click();
  await expect(page.getByText(/The time is set/).first()).toBeVisible();

  await bobPage.goto('/polls?tab=past');
  await expect(bobPage.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await bobPage.goto('/?view=agenda&date=2030-12-06');
  await expect(bobPage.getByText(title)).toBeVisible();
  await other.close();
});
