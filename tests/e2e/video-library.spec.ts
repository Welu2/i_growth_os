import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function tab(page: Page, name: string) { await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click(); }
async function library(page: Page) { await tab(page, 'Learn'); await page.getByRole('button', { name: /^Library / }).click(); }
async function setup(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Ada');
  await page.getByLabel('One thing you want to grow toward').fill('Learn from videos');
  await page.getByLabel('A small daily habit to help you get there').fill('Practice a concept');
  await page.getByRole('button', { name: 'Meet your companion' }).click();
  await page.getByRole('button', { name: 'Start growing' }).click();
  await library(page);
  await page.getByRole('button', { name: 'Save a resource', exact: true }).click();
  await page.getByLabel('Give it a name').fill('Chess basics');
  await page.getByLabel('Video link').fill('https://youtu.be/dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Save resource', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function openImport(page: Page) {
  await page.getByText('Transcript and local search', { exact: true }).click();
  await page.getByRole('button', { name: 'Add transcript', exact: true }).click();
  return page.getByRole('dialog', { name: 'Add a transcript' });
}
async function saveText(page: Page, original: string) {
  const dialog = await openImport(page);
  await dialog.getByLabel('Transcript text', { exact: true }).fill(original);
  await dialog.getByRole('button', { name: 'Preview transcript' }).click();
  await dialog.getByLabel('I may use this text and want to save it locally.').check();
  await dialog.getByRole('button', { name: 'Save local transcript', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test('library imports timed text, prevents duplicates, filters collections and survives offline reload', async ({ page, context }) => {
  await setup(page);
  await page.getByLabel('Collection', { exact: true }).fill('Chess');
  await page.getByRole('button', { name: 'Save collection', exact: true }).click();
  await page.getByRole('button', { name: 'Filter library', exact: true }).click();
  await page.getByLabel('Filter by collection').selectOption('Chess');
  const dialog = await openImport(page);
  await dialog.getByLabel('Choose transcript file').setInputFiles({ name: 'lesson.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:01,250 --> 00:00:05,000\nA rook moves in straight lines.\n\n2\n00:00:06,000 --> 00:00:08,000\nሰላም ዓለም') });
  await expect(dialog.getByLabel('Text format')).toHaveValue('srt');
  await dialog.getByRole('button', { name: 'Preview transcript' }).click();
  await expect(dialog.getByRole('button', { name: 'Save local transcript', exact: true })).toBeDisabled();
  await dialog.getByLabel('I may use this text and want to save it locally.').check();
  await dialog.getByRole('button', { name: 'Save local transcript', exact: true }).click();
  await expect(page.getByText('Local text ready', { exact: true })).toBeVisible();
  await page.getByLabel('Search transcript', { exact: true }).fill('rook');
  await expect(page.getByRole('link', { name: /Open moment/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1s');
  await page.getByRole('button', { name: 'Save a resource', exact: true }).click();
  await page.getByLabel('Give it a name').fill('Same video');
  await page.getByLabel('Video link').fill('https://youtube.com/shorts/dQw4w9WgXcQ');
  await expect(page.getByRole('button', { name: 'Save resource', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Show saved video' }).click();
  await expect(page.locator('.resource-card')).toHaveCount(1);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload(); await library(page);
  await expect(page.getByLabel('Collection', { exact: true })).toHaveValue('Chess');
  await page.getByText('Transcript and local search', { exact: true }).click();
  await page.getByLabel('Search transcript', { exact: true }).fill('ሰላም');
  await expect(page.locator('.transcript-passages')).toContainText('ሰላም ዓለም');
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/library-${test.info().project.name}.png`, fullPage: true });
});

test('imports are reviewed, backed up, restored and removed with their resource', async ({ page }) => {
  await setup(page);
  const dialog = await openImport(page);
  await dialog.getByLabel('Text format').selectOption('srt');
  await dialog.getByLabel('Transcript text', { exact: true }).fill('1\n00:00:09,000 --> 00:00:01,000\nBad timing');
  await dialog.getByRole('button', { name: 'Preview transcript' }).click();
  await expect(dialog.getByRole('alert')).toContainText('end after');
  await expect(dialog.getByRole('button', { name: 'Save local transcript', exact: true })).toHaveCount(0);
  await dialog.getByLabel('Text format').selectOption('text');
  await dialog.getByLabel('Transcript text', { exact: true }).fill('<b>Keep this source</b>\n\n<script>alert("untrusted")</script>');
  await dialog.getByRole('button', { name: 'Preview transcript' }).click();
  await dialog.getByLabel('I may use this text and want to save it locally.').check();
  await dialog.getByRole('button', { name: 'Save local transcript', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel('My notes').fill('Keep my notes too');
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await tab(page, 'Settings');
  await page.locator('summary').filter({ hasText: 'Your data stays yours' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup', exact: true }).click();
  const download = await downloadPromise;
  const backup = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(backup.version).toBe(2); expect(backup.sources).toHaveLength(1);
  expect(backup.sources[0]).not.toHaveProperty('owner');
  await library(page);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Remove Chess basics' }).click();
  await expect(page.locator('.resource-card')).toHaveCount(0);
  await tab(page, 'Settings');
  await page.locator('summary').filter({ hasText: 'Your data stays yours' }).click();
  await page.getByLabel('Restore guest backup').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await library(page);
  await expect(page.getByLabel('My notes')).toHaveValue('Keep my notes too');
  await expect(page.getByText('Local text ready', { exact: true })).toBeVisible();
  await page.getByText('Transcript and local search', { exact: true }).click();
  await page.getByLabel('Search transcript', { exact: true }).fill('Keep');
  await expect(page.locator('.transcript-passages')).toContainText('Keep this source');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Remove transcript', exact: true }).click();
  await expect(page.getByText('Link saved · content needed', { exact: true })).toBeVisible();
  await expect(page.getByLabel('My notes')).toHaveValue('Keep my notes too');
});

test('library drafts survive filters, learning views and a remote notes conflict', async ({ page, context }) => {
  await setup(page);
  await page.getByLabel('My notes').fill('My unsaved notes');
  await page.getByLabel('Collection', { exact: true }).fill('My draft collection');
  await page.getByLabel('Search your library').fill('No matching resource');
  await expect(page.getByText('No matches', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await page.getByRole('button', { name: /^Courses / }).click();
  await page.getByRole('button', { name: /^Library / }).click();
  await expect(page.getByLabel('My notes')).toHaveValue('My unsaved notes');
  await expect(page.getByLabel('Collection', { exact: true })).toHaveValue('My draft collection');

  await page.getByRole('button', { name: 'Save a resource', exact: true }).click();
  await page.getByLabel('Give it a name').fill('Another video draft');
  await page.getByLabel('Video link').fill('https://youtu.be/aqz-KE-bpKQ');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Videos', exact: true }).click();
  await page.getByRole('button', { name: /^Library / }).click();
  await page.getByRole('button', { name: 'Save a resource', exact: true }).click();
  await expect(page.getByLabel('Give it a name')).toHaveValue('Another video draft');
  await expect(page.getByLabel('Video link')).toHaveValue('https://youtu.be/aqz-KE-bpKQ');
  await page.getByRole('button', { name: 'Close dialog' }).click();

  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await library(other);
  await other.getByLabel('My notes').fill('Notes saved in another tab');
  await other.getByRole('button', { name: 'Save notes', exact: true }).click();
  await expect(other.getByText('Notes saved.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load latest notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed');
  await expect(page.getByLabel('My notes')).toHaveValue('My unsaved notes');
  await expect(page.getByLabel('Collection', { exact: true })).toHaveValue('My draft collection');
  await page.getByRole('button', { name: 'Load latest notes' }).click();
  await expect(page.getByLabel('My notes')).toHaveValue('Notes saved in another tab');
  await other.close();
});

test('a replacement conflict retains the losing tab draft', async ({ page, context }) => {
  await setup(page); await saveText(page, 'Original source');
  await page.getByRole('button', { name: 'Replace transcript', exact: true }).click();
  const first = page.getByRole('dialog', { name: 'Replace imported transcript' });
  await first.getByLabel('Transcript text', { exact: true }).fill('My unsaved draft');
  const other = await context.newPage(); await other.goto('/');
  await other.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await library(other);
  await other.getByText('Transcript and local search', { exact: true }).click();
  await other.getByRole('button', { name: 'Replace transcript', exact: true }).click();
  const second = other.getByRole('dialog', { name: 'Replace imported transcript' });
  await second.getByLabel('Transcript text', { exact: true }).fill('Another tab saved this');
  await second.getByRole('button', { name: 'Preview transcript' }).click();
  await second.getByLabel('I may use this text and want to save it locally.').check();
  await second.getByRole('button', { name: 'Replace local transcript' }).click();
  await expect(second).toHaveCount(0);
  await first.getByRole('button', { name: 'Preview transcript' }).click();
  await first.getByLabel('I may use this text and want to save it locally.').check();
  await first.getByRole('button', { name: 'Replace local transcript' }).click();
  await expect(first.getByRole('alert')).toContainText('changed in another tab');
  await expect(first.getByLabel('Transcript text', { exact: true })).toHaveValue('My unsaved draft');
  await other.close();
});
