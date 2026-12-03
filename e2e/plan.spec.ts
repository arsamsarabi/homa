import { expect, test } from '@playwright/test';

// Uses its own account, so it runs on an instance that already has users and tasks.
const stamp = Date.now();
const email = `plan-${stamp}@example.com`;
const pad = (n: number): string => String(n).padStart(2, '0');
const localDay = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

test('plan: two tasks due tomorrow get time blocks from the wizard @smoke', async ({ page }) => {
  const titles = [`Plan alpha ${stamp}`, `Plan beta ${stamp}`];
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Planner');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name=password]').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Go to my calendar' }).click();
  await page.getByRole('link', { name: 'Tasks' }).click();

  const add = page.getByRole('textbox', { name: 'Add a task' });
  for (const title of titles) {
    await add.fill(`${title} tomorrow`);
    await add.press('Enter');
    await expect(add).toHaveValue('');
  }

  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Plan your tasks' });
  await expect(dialog.getByRole('heading', { name: 'When do you want to plan?' })).toBeVisible();

  // "Custom dates" today..today+6 rather than "This week": on the last day of the week,
  // tomorrow falls outside it. A custom range always holds tomorrow.
  await dialog.getByRole('radio', { name: 'Custom dates' }).check();
  // Exact: "To" alone also matches "Today" and "Custom dates".
  await dialog.getByLabel('From', { exact: true }).fill(localDay(0));
  await dialog.getByLabel('To', { exact: true }).fill(localDay(6));
  // Whole days, every day, so the clock of the CI run doesn't matter.
  await dialog.getByRole('combobox', { name: 'Plan between' }).selectOption('0');
  await dialog.getByRole('combobox', { name: 'and', exact: true }).selectOption('1440');
  // Mantine's Chip input is 0×0, so check() can't click it: dispatch the click instead.
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    const box = dialog.getByRole('checkbox', { name: day });
    if (!(await box.isChecked())) await box.dispatchEvent('click');
    await expect(box).toBeChecked();
  }
  await dialog.getByRole('button', { name: 'Next' }).click();

  // Both are due in the range, so both start ticked.
  await expect(dialog.getByRole('heading', { name: 'Which tasks?' })).toBeVisible();
  for (const title of titles) await expect(dialog.getByRole('checkbox', { name: title })).toBeChecked();
  await dialog.getByRole('button', { name: 'Next' }).click();

  await expect(dialog.getByRole('heading', { name: 'Check the times' })).toBeVisible();
  const preview = dialog.getByRole('region', { name: 'Your calendar with the proposed times' });
  for (const title of titles) await expect(preview.getByText(title).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Next' }).click();

  await expect(dialog.getByRole('heading', { name: 'Add to your calendar' })).toBeVisible();
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Add to calendar' }).click();
  await expect(page.locator('.mantine-Notification-root').getByText('2 tasks added to your calendar')).toBeVisible();
  await expect(dialog).toBeHidden();

  // Confirm goes to the calendar; back to Tasks, where each row now says it's blocked
  // (5b row text "Blocked {when}").
  await page.getByRole('link', { name: 'Tasks', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Task lists' })
    .getByRole('link', { name: /Upcoming/ })
    .click();
  const upcoming = page.getByRole('region', { name: 'Upcoming' });
  for (const title of titles) await expect(upcoming.getByText(title)).toBeVisible();
  await expect(upcoming.getByText(/Blocked/)).toHaveCount(2);
});
