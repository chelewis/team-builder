import { expect, test } from '@playwright/test';

const SECRET = /Quilla|Vance|Falconry/;

test('a private person stays out of the page, its source and its image until the owner says so', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  const status = page.getByRole('region', { name: 'Team', exact: true }).getByRole('status');
  await expect(status).toHaveText('Saved');
  await page.getByRole('button', { name: 'New entity' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill('Quilla Vance');
  await editor.getByRole('checkbox', { name: 'This is a private person' }).check();
  await editor.getByRole('combobox', { name: 'Attribute 1 name' }).fill('Hobby');
  await editor.getByRole('textbox', { name: 'Attribute 1 value' }).fill('Falconry');
  await editor.getByRole('button', { name: 'Save entity' }).click();
  await page.getByRole('article', { name: 'Quilla Vance' }).getByRole('button', { name: 'Add to team' }).click();
  await page.getByRole('button', { name: 'Analyze this team' }).click();
  await page.getByRole('button', { name: 'Share this analysis' }).click();

  const dialog = page.getByRole('dialog');
  const preview = dialog.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('Private member 1');
  await expect(preview).not.toContainText(SECRET);
  await expect(dialog.getByRole('checkbox', { name: /Quilla Vance/ })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Create public link' }).click();
  const link = dialog.getByRole('link', { name: /\/s\// });
  const url = (await link.getAttribute('href'))!;

  const visitor = await (await browser.newContext()).newPage();
  const response = await visitor.goto(url);
  await expect(visitor.getByText('Private member 1').first()).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Build your own' }).first()).toBeVisible();
  // The whole response, including the data Next.js embeds for the browser.
  expect(await response!.text()).not.toMatch(SECRET);
  expect(await visitor.content()).not.toMatch(SECRET);
  const image = await visitor.request.get(`${baseURL}${url}/image`);
  expect(image.headers()['content-type']).toBe('image/png');
  expect(image.headers()['cache-control']).toBe('no-store');
  // A visitor doesn't get a session just for looking.
  expect(await visitor.context().cookies()).toEqual([]);
  await visitor.setViewportSize({ width: 360, height: 740 });
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(dialog).toContainText('Link turned off.');
  expect((await visitor.goto(url))!.status()).toBe(404);
  await expect(visitor.getByText('This link isn’t available')).toBeVisible();
  expect((await visitor.request.get(`${baseURL}${url}/image`)).status()).toBe(404);

  // Shown only once the owner ticks the box.
  await dialog.getByRole('checkbox', { name: /Quilla Vance/ }).check();
  await expect(preview).toContainText('Quilla Vance');
});
