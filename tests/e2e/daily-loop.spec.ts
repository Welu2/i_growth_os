import { expect, test, type Page } from '@playwright/test';
test.use({ timezoneId: 'UTC' });
async function start(page: Page) {
  await page.clock.setFixedTime(new Date('2026-10-25T12:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Ada');
  await page.getByLabel('One thing you want to grow toward').fill('Draw from life');
  await page.getByLabel('A small daily habit to help you get there').fill('Sketch one leaf');
  await page.getByRole('button', { name: 'Meet your companion' }).click();
  await page.getByRole('button', { name: 'Start growing' }).click();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
}
async function tab(page: Page, name: string) { await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click(); }
async function returnOn(page: Page, date: string) {
  await page.clock.setFixedTime(new Date(date));
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
}
test('a saved win has an ending, an offline tomorrow and a welcome after a break', async ({ page, context }) => {
  await start(page);
  const next = page.getByRole('region', { name: 'Your next step' });
  const visit = page.getByRole('region', { name: 'Your next visit' });
  await next.getByRole('button', { name: /I did this/ }).click();
  await expect(next).toContainText('You’ve done enough for today.');
  await next.getByRole('button', { name: 'See my next visit' }).click();
  await expect(visit).toBeFocused();
  await expect(visit).toContainText('Tomorrow');
  await expect(visit).toContainText('Sketch one leaf');
  await expect(page.getByRole('progressbar', { name: 'Progress toward Finding a rhythm' })).toHaveAttribute('value', '1');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload();
  await expect(next).toContainText('You’ve done enough for today.');
  await expect(page.getByText('25 / 150 XP', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-10-26T00:00:01Z'));
  await expect(next.getByRole('button', { name: /I did this/ })).toBeEnabled();
  await expect(page.getByText('Your last small step still counts. Ready for another?')).toBeVisible();
  await expect(page.getByText('25 / 150 XP', { exact: true })).toBeVisible();
  await next.getByRole('button', { name: /I did this/ }).click();
  await expect(page.getByText('50 / 150 XP', { exact: true })).toBeVisible();
  await returnOn(page, '2026-10-29T12:00:00Z');
  await expect(page.getByText('Pick up where you left off. Your garden kept its progress.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Progress toward Finding a rhythm' })).toHaveAttribute('value', '2');
  await next.getByRole('button', { name: /I did this/ }).click();
  await expect(page.getByText('75 / 150 XP', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Progress toward Room to learn' })).toBeVisible();
  await tab(page, 'Progress');
  const reflection = page.getByRole('region', { name: 'Your last seven days' });
  await expect(reflection).toContainText('3 days of small steps.');
  await expect(reflection).toContainText('3 rewarded wins');
  await expect(reflection.getByRole('listitem')).toHaveCount(7);
  await expect(reflection).toContainText('not app visits');
  await page.screenshot({ path: `test-results/reflection-${test.info().project.name}.png`, fullPage: true });
});
test('days off and archived habits never promise a nonexistent tomorrow task', async ({ page }) => {
  await start(page);
  await page.getByText('Manage habit schedules', { exact: true }).click();
  await page.getByRole('button', { name: 'Schedule Sketch one leaf', exact: true }).click();
  for (const day of ['Sunday', 'Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday']) await page.getByLabel(day, { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Save schedule' }).click();
  const next = page.getByRole('region', { name: 'Your next step' });
  const visit = page.getByRole('region', { name: 'Your next visit' });
  await expect(next).toContainText('A little breathing room.');
  await expect(visit).toContainText('Wednesday');
  await expect(visit).toContainText('No habit is scheduled tomorrow.');
  await returnOn(page, '2026-10-28T12:00:00Z');
  await expect(next.getByRole('button', { name: /I did this/ })).toBeVisible();
  await page.getByRole('button', { name: 'Archive Sketch one leaf' }).click();
  await expect(visit).toHaveCount(0);
  await expect(next.getByRole('button', { name: 'Choose my first step' })).toBeVisible();
  await expect(page.getByText('0 / 150 XP', { exact: true })).toBeVisible();
});
test('completion and reflection fit narrow screens, large text and both themes', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /I did this/ }).click();
  await expect(page.getByText('25 / 150 XP', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  for (const name of ['Today', 'Progress']) {
    await tab(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.getByRole('button', { name: 'Switch to light appearance' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await tab(page, 'Today');
  await expect(page.getByRole('region', { name: 'Your next visit' })).toBeVisible();
  await page.screenshot({ path: `test-results/next-visit-light-${test.info().project.name}.png`, fullPage: true });
});

test('tomorrow opens the previewed habit even after choosing a different habit today', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Add habit', exact: true }).click();
  await page.getByLabel('New daily habit').fill('Read two pages');
  await page.getByRole('dialog').getByRole('button', { name: 'Add habit', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Make Read two pages my next step', exact: true }).click();
  const next = page.getByRole('region', { name: 'Your next step' });
  await expect(next).toContainText('Read two pages');
  await next.getByRole('button', { name: /I did this/ }).click();
  await expect(next).toContainText('Sketch one leaf');
  await next.getByRole('button', { name: /I did this/ }).click();
  await expect(next).toContainText('You’ve done enough for today.');
  await expect(page.getByRole('region', { name: 'Your next visit' })).toContainText('Sketch one leaf');
  await returnOn(page, '2026-10-26T12:00:00Z');
  await expect(next).toContainText('Sketch one leaf');
  await expect(page.getByText('50 / 150 XP', { exact: true })).toBeVisible();
});
