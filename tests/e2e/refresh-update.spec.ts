import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// Serve the production build with changing SW bytes. Real worker requests cannot
// reliably be intercepted by Playwright on WebKit.
async function updateServer() {
  let version = 'A';
  let unavailable = false;
  const root = resolve('dist');
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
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
    await expect(page.getByText('Update ready. Refresh to apply.', { exact: true })).toBeVisible();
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
