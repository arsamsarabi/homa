import { expect, test } from '@playwright/test';

// Uses its own account, so search only sees this test's event.
const email = `search-${Date.now()}@example.com`;

test('search: the palette finds an event and opens its editor @smoke', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Searcher');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();
  await expect(page.getByRole('region', { name: 'Week', exact: true })).toBeVisible();

  await page.keyboard.press('q');
  const box = page.getByRole('textbox', { name: 'Quick add' });
  await box.fill('Zephyr harbour review tomorrow 3pm');
  await box.press('Enter');
  await expect(box).toHaveValue('');

  // A partial word: search matches prefixes. The palette shortcut is ignored inside text fields,
  // and quick add keeps focus after Enter, so leave the field first.
  await box.blur();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search or type a command…').fill('zephyr harb');
  // Spotlight draws a group's label from a CSS variable, not text, so the group is found by it.
  // "Search for “zephyr harb”" sits in its own group, so scoping keeps the match to one button.
  const events = page.locator(`.mantine-Spotlight-actionsGroup[style*="'Events'"]`);
  const hit = events.getByRole('button', { name: /Zephyr harbour review/ });
  await expect(hit).toBeVisible();
  await hit.click();

  // The hit opens the day view with the event's editor.
  await expect(page).toHaveURL(/view=day/);
  await expect(page.getByRole('dialog', { name: 'Edit event' })).toBeVisible();
  await expect(page.getByPlaceholder('Add a title')).toHaveValue(/Zephyr harbour review/);
});
