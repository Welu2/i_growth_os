import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// Serve the production build with changing SW bytes. Real worker requests cannot
// reliably be intercepted by Playwright on WebKit.
async function updateServer() {
  let version = 'A';
  let unavailable = false;
  let workerDelay = 0;
  const root = resolve('dist');
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (path === '/sw.js' && workerDelay) await new Promise((done) => setTimeout(done, workerDelay));
    if (path === '/sw.js' && unavailable) { response.writeHead(503); response.end(); return; }
    const file = resolve(root, `.${path === '/' ? '/index.html' : path}`);
    if (!file.startsWith(root + sep)) { response.writeHead(404); response.end(); return; }
    try {
      let body: Buffer | string = await readFile(file);
      if (path === '/sw.js') body = `const fixtureVersion = ${JSON.stringify(version)};\n${body.toString()}\nself.addEventListener('message', e => { if(e.data === 'fixture-version') e.ports[0].postMessage(fixtureVersion); });`;
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(body);
    } catch { response.writeHead(404); response.end(); }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture port');
  return {
    url: `http://127.0.0.1:${address.port}/`,
    publish: (next: string) => { version = next; },
    fail: () => { unavailable = true; },
    recover: () => { unavailable = false; },
    delayWorker: (ms: number) => { workerDelay = ms; },
    close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
  };
}

async function version(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new Promise<string>((done) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => { channel.port1.close(); done(event.data); };
      registration.active!.postMessage('fixture-version', [channel.port2]);
    });
  });
}
const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('fixture-loads')));

test('welcome prepares offline before sign-in and recovers a failed download automatically', async ({ page, context }) => {
  const server = await updateServer();
  server.fail();
  try {
    await page.goto(server.url);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByText('Offline setup will retry', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Install app', exact: true }).click();
    await expect(page.locator('.pwa-install-help')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.screenshot({ path: `/tmp/growth-install-${test.info().project.name}.png`, fullPage: true });
    server.recover();
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('Ready offline', { exact: true })).toBeVisible({ timeout: 20000 });
    await expect.poll(() => version(page)).toBe('A');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByText('Ready offline', { exact: true })).toBeVisible();
  } finally { await context.setOffline(false); await server.close(); }
});

test('uses a captured browser install prompt once and hides installation after success', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Install app', exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => { sessionStorage.setItem('install-prompts', String(Number(sessionStorage.getItem('install-prompts') ?? 0) + 1)); return Promise.resolve(); },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await button.click();
  expect(await page.evaluate(() => sessionStorage.getItem('install-prompts'))).toBe('1');
  await expect(page.locator('.pwa-install-help')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(button).toHaveCount(0);
});

test('slow updates preserve open forms and downloaded updates apply on offline refresh', async ({ page, context }) => {
  test.setTimeout(60000);
  const server = await updateServer();
  try {
    await page.goto(server.url);
    await expect(page.getByText('Ready offline', { exact: true })).toBeVisible();
    server.publish('B'); server.delayWorker(8000);
    await page.reload();
    await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
    await page.getByLabel('What should we call you?').fill('Keep this draft');
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).waiting)), { timeout: 20000 }).toBe(true);
    await expect(page.getByLabel('What should we call you?')).toHaveValue('Keep this draft');
    expect(await version(page)).toBe('A');
    server.delayWorker(0);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByLabel('What should we call you?')).toBeVisible();
    await expect.poll(() => version(page)).toBe('B');
  } finally { await context.setOffline(false); await server.close(); }
});

test('refresh applies ready and newly discovered updates, preserves data and leaves other drafts open', async ({ page, context }) => {
  test.setTimeout(90000);
  const server = await updateServer();
  const other = await context.newPage();
  await page.addInitScript(() => sessionStorage.setItem('fixture-loads', String(Number(sessionStorage.getItem('fixture-loads') ?? 0) + 1)));
  try {
    await page.goto(server.url);
    await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
    await page.getByLabel('What should we call you?').fill('Ada');
    await page.getByLabel('One thing you want to grow toward').fill('Learn to draw');
    await page.getByLabel('A small daily habit to help you get there').fill('Sketch');
    await page.getByRole('button', { name: 'Meet your companion' }).click();
    await page.getByRole('button', { name: 'Start growing' }).click();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    await expect.poll(() => version(page)).toBe('A');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    // A saved account outbox item must survive even while using the guest view.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('i-growth-os'); r.onsuccess = () => done(r.result); });
      await new Promise<void>((done) => {
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').put({ owner: 'fixture-account', id: 'pending', command: { id: 'pending', at: Date.now(), action: { type: 'goal.add', id: 'pending-goal', title: 'Keep my queued goal' } } });
        tx.oncomplete = () => { db.close(); done(); };
      });
    });
    await other.goto(server.url);
    await other.getByRole('button', { name: 'Continue as guest', exact: true }).click();
    await other.getByRole('button', { name: 'Learn', exact: true }).filter({ visible: true }).first().click();
    await other.getByRole('button', { name: /^Library / }).click();
    await other.getByRole('button', { name: 'Save a resource', exact: true }).click();
    await other.getByLabel('Give it a name').fill('My unsaved draft');

    server.publish('B');
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).waiting))).toBe(true);
    await expect(page.getByText('Update downloaded. Applies next time you open or refresh.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload and update' })).toHaveCount(0);
    const before = await loads(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    await expect.poll(() => version(page)).toBe('B');
    await expect.poll(() => loads(page)).toBe(before + 2);
    await expect(other.getByLabel('Give it a name')).toHaveValue('My unsaved draft');

    server.publish('C');
    const beforeNext = await loads(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    await expect.poll(() => version(page)).toBe('C');
    await expect.poll(() => loads(page)).toBe(beforeNext + 2);
    await expect(other.getByLabel('Give it a name')).toHaveValue('My unsaved draft');

    server.fail();
    const beforeFailure = await loads(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    expect(await loads(page)).toBe(beforeFailure + 1);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
    expect(await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('i-growth-os'); r.onsuccess = () => done(r.result); });
      return new Promise<number>((done) => { const r = db.transaction('outbox').objectStore('outbox').count(); r.onsuccess = () => { db.close(); done(r.result); }; });
    })).toBe(1);
  } finally { await other.close(); await server.close(); }
});
