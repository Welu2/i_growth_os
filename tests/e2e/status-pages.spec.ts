import { expect, test, type Page } from '@playwright/test';

async function onboard(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Ada');
  await page.getByLabel('One thing you want to grow toward').fill('Learn to draw');
  await page.getByLabel('A small daily habit to help you get there').fill('Sketch one object');
  await page.getByRole('button', { name: 'Meet your companion' }).click();
  await page.getByRole('button', { name: 'Start growing' }).click();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
}
async function tab(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();
}

test('missing links show a compact accessible 404 and Home opens the welcome page', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.locator('.status-art')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeVisible();
  await page.goto('/missing/lesson');
  await expect(page.getByRole('heading', { name: 'A little off the path.' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found · Growth OS');
  await expect(page.getByText('404', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue as guest' })).toHaveCount(0);
  await page.screenshot({ path: `test-results/status-404-${test.info().project.name}.png`, animations: 'disabled' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.status-sprout')).toHaveCSS('animation-name', 'none');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Continue as guest' })).toBeVisible();
  // Authentication callbacks still belong to the app, not the missing-page screen.
  await page.goto('/?recovery=1');
  await expect(page.getByRole('region', { name: 'Page not found' })).toHaveCount(0);
});

test.describe('static fallback', () => {
  test.use({ javaScriptEnabled: false });
  test('built 404 remains usable without JavaScript', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.getByRole('heading', { name: 'A little off the path.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(page.locator('.status-screen')).toHaveCSS('display', 'grid');
  });
});

test('offline missing links return Home without losing saved progress', async ({ page, context }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Complete Sketch one object', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Complete Sketch one object', exact: true })).toBeDisabled();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await context.setOffline(true);
  await page.goto('/lost-offline');
  await expect(page.getByRole('heading', { name: 'A little off the path.' })).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete Sketch one object', exact: true })).toBeDisabled();
});

test.describe('unavailable page bundles', () => {
  // A service worker normally precaches these bundles. Block it only for fault injection.
  test.use({ serviceWorkers: 'block' });

  test('failed imports have offline recovery, working navigation and safe reload', async ({ page, context }) => {
    await onboard(page);
    await page.getByRole('button', { name: 'Complete Sketch one object', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Complete Sketch one object', exact: true })).toBeDisabled();
    await context.setOffline(true);
    await tab(page, 'Learn');
    await expect(page.getByRole('heading', { name: 'Waiting for a connection.' })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole('heading', { name: 'Let’s try that again.' })).toBeVisible();
    await page.screenshot({ path: `test-results/status-error-${test.info().project.name}.png`, animations: 'disabled' });
    await tab(page, 'Today');
    await expect(page.getByRole('button', { name: 'Complete Sketch one object', exact: true })).toBeDisabled();
    await tab(page, 'Learn');
    await page.getByRole('button', { name: 'Reload', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Complete Sketch one object', exact: true })).toBeDisabled();
    await tab(page, 'Learn');
    await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  });

  test('slow pages show loading artwork and honor saved reduced motion', async ({ page }) => {
    await onboard(page);
    await tab(page, 'Settings');
    await page.getByText('Comfort and privacy', { exact: true }).click();
    await page.getByLabel('Use gentle, reduced motion').click();
    await expect(page.getByLabel('Use gentle, reduced motion')).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/reduce-motion/);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/assets/Learn-*.js', async (route) => { await gate; await route.continue(); });
    try {
      await tab(page, 'Learn');
      await expect(page.getByRole('region', { name: 'Loading', exact: true }).getByRole('status')).toContainText('Opening your space…');
      await expect(page.locator('.status-sprout')).toHaveCSS('animation-name', 'none');
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(page.locator('.status-page')).toHaveAttribute('data-paused', 'true');
      await page.screenshot({ path: `test-results/status-loading-${test.info().project.name}.png`, animations: 'disabled' });
      await page.evaluate(() => {
        Reflect.deleteProperty(document, 'hidden');
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } finally { release(); }
    await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
    await expect(page.locator('.page-enter')).toHaveCSS('animation-name', 'none');
  });
});
