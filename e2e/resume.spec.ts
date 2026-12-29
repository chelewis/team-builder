import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const file = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Team', exact: true }).getByRole('status')).toHaveText('Saved');
}

for (const name of ['resume.pdf', 'resume.docx']) {
  test(`fills the form from ${name}, then saves a private person`, async ({ page }) => {
    await open(page);
    await page.getByLabel('Add from resume').setInputFiles(file(name));
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Added 3 attributes. 1 needs checking.');
    await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Jordan Okafor');
    await expect(dialog.getByRole('checkbox', { name: 'This is a private person' })).toBeChecked();
    await expect(dialog).toContainText('From the resume: “Skills: SQL, Python”');
    await expect(dialog).toContainText('Calculated from the job dates');
    await dialog.getByRole('button', { name: 'Save entity' }).click();
    await expect(page.getByRole('article', { name: 'Jordan Okafor' })).toContainText('Private person');
  });
}

test('never overwrites what the user already has', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New entity' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('My own name');
  await dialog.getByRole('combobox', { name: 'Attribute 1 name' }).fill('top skills');
  await dialog.getByRole('textbox', { name: 'Attribute 1 value' }).fill('Juggling');
  await dialog.getByLabel('Fill from a resume').setInputFiles(file('resume.pdf'));
  await expect(dialog).toContainText('Kept your existing Top skills.');
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('My own name');
  await expect(dialog.getByRole('textbox', { name: 'Attribute 1 value' })).toHaveValue('Juggling');
});

for (const [name, message] of [
  ['scan.pdf', 'may be a scan'],
  ['locked.pdf', 'has a password'],
  ['shopping.txt', 'doesn’t look like a resume'],
] as const) {
  test(`explains ${name}`, async ({ page }) => {
    await open(page);
    await page.getByLabel('Add from resume').setInputFiles(file(name));
    await expect(page.getByRole('dialog')).toContainText(message);
  });
}
