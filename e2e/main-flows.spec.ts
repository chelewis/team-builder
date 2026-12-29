import { expect, test, type Page } from '@playwright/test';

const board = (page: Page) => page.getByRole('region', { name: 'Team', exact: true });
const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true });

async function open(page: Page) {
  await page.goto('/');
  await expect(board(page).getByRole('status')).toHaveText('Saved');
}

test('a guest builds a team, reloads and finds it intact', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New team' }).click();
  const teamName = page.getByRole('textbox', { name: 'Team name' });
  await expect(teamName).toHaveValue('New team');
  await teamName.fill('Night shift');
  await teamName.press('Enter');
  await expect(board(page).getByRole('status')).toHaveText('Saved');

  await page.getByRole('button', { name: 'New entity' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Lighthouse');
  await dialog.getByRole('combobox', { name: 'Attribute 1 name' }).fill('Height');
  await dialog.getByRole('combobox', { name: 'Attribute 1 type' }).selectOption('number');
  await dialog.getByRole('spinbutton', { name: 'Attribute 1 value' }).fill('30');
  await dialog.getByRole('textbox', { name: 'Attribute 1 unit, optional' }).fill('m');
  await dialog.getByRole('button', { name: 'Save entity' }).click();
  await expect(dialog).toBeHidden();

  for (const name of ['Lighthouse', 'Jazz']) await card(page, name).getByRole('button', { name: 'Add to team' }).click();
  await expect(board(page).getByRole('button', { name: /^Remove / })).toHaveCount(2);

  await page.reload();
  await expect(board(page).getByRole('status')).toHaveText('Saved');
  await expect(teamName).toHaveValue('Night shift');
  await expect(board(page).getByRole('button', { name: /^Remove / })).toHaveCount(2);
  await expect(page.getByRole('cell', { name: '30 m' })).toBeVisible();
});

test('delete can be undone', async ({ page }) => {
  await open(page);
  await card(page, 'Jazz').getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, 'Jazz')).toBeHidden();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Jazz')).toBeVisible();
  await expect(board(page).getByRole('button', { name: 'Remove Jazz' })).toBeVisible();
});

test('import and errors', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Import or export JSON' }).click();
  const dialog = page.getByRole('dialog');
  const box = dialog.getByRole('textbox', { name: 'Entities as JSON' });
  await box.fill('{oops');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(dialog.getByRole('alert')).toContainText('isn’t valid JSON');
  await box.fill(`'Rubber duck': {'Skill': 'Listens'}`);
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(card(page, 'Rubber duck')).toBeVisible();
});

test('another visitor can’t see or change a guest’s data', async ({ browser }) => {
  const one = await browser.newContext();
  const two = await browser.newContext();
  const headers = { origin: 'http://localhost:3100' };
  const mine = await (await one.request.post('/api/state', { headers })).json();
  const theirs = await (await two.request.post('/api/state', { headers })).json();
  expect(theirs.entities[0].id).not.toBe(mine.entities[0].id);

  const attack = await two.request.delete(`/api/entities/${mine.entities[0].id}`, { headers });
  expect(attack.status()).toBe(404);
  const nobody = await (await browser.newContext()).request.delete(`/api/entities/${mine.entities[0].id}`, { headers });
  expect(nobody.status()).toBe(401);
  const crossSite = await one.request.delete(`/api/entities/${mine.entities[0].id}`, { headers: { origin: 'http://evil.test' } });
  expect(crossSite.status()).toBe(403);
});

test('fits a 360px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
