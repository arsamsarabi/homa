import { expect, type Page, test } from '@playwright/test';
import { finishWelcome } from './nav';

// Bob shows Ada his free/busy; Ada follows him, gets a feed link and reads it; Bob removes her and the link dies.
const stamp = Date.now();
const adaName = 'Ada Follow';
const bobName = 'Bob Follow';
const password = 'correct horse battery';

async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await finishWelcome(page);
}

const toastsGone = async (page: Page): Promise<void> => {
  await page.mouse.move(0, 0);
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
};

test('follow a person and read their feed until they remove you @smoke', async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  // Ada signs up first so Bob can pick her.
  await signUp(page, adaName, `follow-ada-${stamp}@example.com`);
  const bobContext = await browser.newContext();
  const bobPage = await bobContext.newPage();
  await signUp(bobPage, bobName, `follow-bob-${stamp}@example.com`);

  // Bob shows Ada his free/busy, and adds an event.
  await bobPage.goto('/settings?tab=sharing');
  await bobPage.getByLabel('Add a person').selectOption({ label: adaName });
  await bobPage.getByLabel('Level for new person').selectOption({ label: 'Free/busy' });
  await bobPage.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(bobPage.getByLabel(`Level for ${adaName}`)).toHaveValue(/freebusy/);
  await bobPage.goto('/');
  await expect(bobPage.getByRole('region', { name: 'Week', exact: true })).toBeVisible();
  await bobPage.keyboard.press('q');
  const box = bobPage.getByRole('textbox', { name: 'Quick add' });
  await box.fill('Secret dentist tomorrow 3pm 45m');
  await box.press('Enter');
  await expect(box).toHaveValue('');
  await expect(
    bobPage
      .getByRole('region', { name: 'Week', exact: true })
      .getByRole('button')
      .filter({ hasText: 'Secret dentist' }),
  ).toBeVisible();

  // Ada follows Bob from Settings → People.
  await page.goto('/settings?tab=people');
  await page.getByLabel('Name or email').fill(bobName);
  const people = page.getByRole('list', { name: 'Follow someone' });
  await toastsGone(page);
  await people.getByRole('button', { name: `Follow ${bobName}` }).click();
  await expect(people.getByRole('button', { name: `Follow ${bobName}` })).toHaveAttribute('aria-pressed', 'true');

  // His row shows in the calendar filter.
  await page.goto('/');
  await toastsGone(page);
  await page.getByRole('button', { name: 'Calendars' }).click();
  const group = page.getByRole('group', { name: 'People' });
  await expect(group.getByRole('checkbox', { name: `Show ${bobName}'s calendars` })).toBeChecked();

  // Ada makes a feed link.
  await group.getByRole('button', { name: `Actions for ${bobName}` }).click();
  await page.getByRole('menuitem', { name: `Get feed link for ${bobName}` }).click();
  const dialog = page.getByRole('dialog', { name: `Feed link for ${bobName}` });
  await dialog.getByRole('button', { name: 'Get link' }).click();
  const link = await dialog.getByRole('textbox', { name: 'Feed link' }).inputValue();
  expect(link).toMatch(/\/feeds\/.+\.ics$/);

  // The link is the server's HOMA_URL, which may differ from the address the test reaches; use the path on baseURL.
  const feed = new URL(new URL(link).pathname, baseURL).toString();
  const ok = await request.get(feed);
  expect(ok.status()).toBe(200);
  const body = await ok.text();
  expect(body).toContain('SUMMARY:Busy');
  expect(body).not.toContain('Secret dentist');

  // Bob removes Ada as a follower, and the link stops.
  await bobPage.goto('/settings?tab=sharing');
  await toastsGone(bobPage);
  const followers = bobPage.getByRole('list', { name: 'Who follows you' });
  await followers.getByRole('button', { name: `Remove ${adaName} as a follower` }).click();
  await bobPage
    .getByRole('dialog', { name: `Remove ${adaName} as a follower?` })
    .getByRole('button', { name: 'Remove', exact: true })
    .click();
  await expect(bobPage.getByText('Nobody follows you yet.')).toBeVisible();
  expect((await request.get(feed)).status()).toBe(404);
  await bobContext.close();
});
