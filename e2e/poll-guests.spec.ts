import { expect, type Page, test } from '@playwright/test';

// Ada asks a guest by email and shares a link; Lee answers from the link with no account, then makes one.
const stamp = Date.now();
const ada = `guests-ada-${stamp}@example.com`;
const lee = `guests-lee-${stamp}@example.com`;
const guest = `guest-${stamp}@example.com`;
const title = `Picnic ${stamp}`;

async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();
}

const toastsGone = async (page: Page): Promise<void> => {
  await page.mouse.move(0, 0);
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
};

async function rankFirstAndSave(page: Page): Promise<void> {
  const unranked = page.getByRole('list', { name: 'Not ranked yet' });
  await expect(unranked.getByRole('listitem')).toHaveCount(2);
  await unranked.getByRole('listitem').first().getByRole('button', { name: 'Rank' }).click();
  await page.getByRole('button', { name: 'Save my answer' }).click();
  await expect(page.getByText('Answer saved').first()).toBeAttached();
}

test('guests answer from a link and make an account @smoke', async ({ page, browser }) => {
  await page.goto('/sign-up');
  await signUp(page, 'Ada Guests', ada);

  // Ada asks a guest by email about two afternoons.
  await page.getByRole('link', { name: 'Polls' }).click();
  await page.getByRole('button', { name: 'New poll' }).first().click();
  const editor = page.getByRole('dialog', { name: 'New poll' });
  await editor.getByLabel('Title').fill(title);
  const people = editor.getByPlaceholder('Search people or circles');
  await people.fill(guest);
  // The drawer header can cover the dropdown, so pick it with the keyboard as polls.spec does.
  await expect(page.getByRole('option', { name: `Invite ${guest} by email` })).toBeVisible();
  await people.press('ArrowDown');
  await people.press('Enter');
  await expect(editor.getByText(guest, { exact: true })).toBeVisible();
  for (const at of ['2030-12-13T14:00', '2030-12-14T15:00']) {
    await editor.getByLabel(/^Add a time/).fill(at);
    await editor.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await expect(editor.getByRole('list', { name: 'Times' }).getByRole('listitem')).toHaveCount(2);
  await editor.getByRole('button', { name: 'Send to people' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  // The organizer is a required participant, so Ada answers too.
  await rankFirstAndSave(page);

  // Ada turns on the share link.
  await toastsGone(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit poll' });
  // Mantine's switch input is visually hidden behind its track.
  await edit.getByRole('switch', { name: /^Share link/ }).dispatchEvent('click');
  const address = edit.getByLabel('Share link address');
  await expect(address).not.toHaveValue('');
  // The link is absolute on the server's URL; open its path on the tested one.
  const shareLink = new URL(await address.inputValue()).pathname;

  // Lee, with no account, joins from the share link and answers.
  const other = await browser.newContext();
  const leePage = await other.newPage();
  await leePage.goto(shareLink);
  await expect(leePage.getByRole('heading', { name: `Join ${title}` })).toBeVisible();
  await leePage.getByLabel('Name').fill('Lee');
  await leePage.getByRole('button', { name: 'Continue' }).click();
  await expect(leePage.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await rankFirstAndSave(leePage);

  // Lee makes an account from the link; Lee gave no email, so the field starts empty.
  await expect(leePage.getByText('Keep this poll and its event in your own calendar')).toBeVisible();
  await toastsGone(leePage);
  await leePage.getByRole('link', { name: 'Create an account' }).click();
  await expect(leePage).toHaveURL(/\/sign-up\?invite=/);
  await expect(leePage.getByLabel('Email')).toHaveValue('');
  await signUp(leePage, 'Lee', lee);
  await leePage.goto('/polls?tab=answer');
  await expect(leePage.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await other.close();

  // Ada sees Lee's answer.
  await page.reload();
  await expect(page.getByRole('rowheader', { name: /^Lee/ })).toBeVisible();
});
