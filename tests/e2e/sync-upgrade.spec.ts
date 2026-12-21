import { createServer } from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { applyCommand, initialState, type Command } from '../../src/domain/model';
const config = loadEnv('production', process.cwd(), 'VITE_');
const configured = Boolean(config.VITE_SUPABASE_URL && config.VITE_SUPABASE_ANON_KEY && config.VITE_API_URL);
const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
async function signIn(page: Page) {
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString('base64url') + '.fixture';
  const key = `sb-${new URL(config.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  await page.addInitScript(({ key, session }) => { if (!sessionStorage.getItem('fixture-session')) { localStorage.setItem(key, JSON.stringify(session)); sessionStorage.setItem('fixture-session', 'yes'); } }, { key, session: { access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiry, user } });
  await page.route('**/auth/v1/**', (route) => route.fulfill({ json: user }));
}
async function queued(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('i-growth-os'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try { return await new Promise<number>((resolve, reject) => { const r = db.transaction('outbox').objectStore('outbox').count(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); } finally { db.close(); }
  });
}

// WebKit cannot route service-worker-owned fetches through Playwright. Use a real
// loopback fixture for sync so reload is exercised with the production SW active.
async function localSyncApi(page: Page, reply: (body: { commands: Command[] }) => { status?: number; json: unknown }) {
  const server = createServer(async (request, response) => {
    response.setHeader('Access-Control-Allow-Origin', 'http://localhost:4173');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
    try {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const result = reply(JSON.parse(Buffer.concat(chunks).toString()));
      response.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(result.json));
    } catch { response.writeHead(500); response.end('Sync fixture failed'); }
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('No fixture port');
  await page.addInitScript(({ endpoint, fixture }) => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => original(typeof input === 'string' && input === endpoint ? fixture : input, init);
  }, { endpoint: `${config.VITE_API_URL.replace(/\/$/, '')}/sync`, fixture: `http://127.0.0.1:${address.port}/sync` });
  return () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
}

test('426 pauses automatic sync and explicit reload preserves pending account changes', async ({ page, context }) => {
  test.skip(!configured, 'Public config needed for simulated auth.');
  test.setTimeout(60000);
  await signIn(page);
  let compatible = false, syncs = 0;
  const goalId = crypto.randomUUID();
  const pending: Command = { id: crypto.randomUUID(), at: Date.now(), action: { type: 'goal.add', id: goalId, title: 'My unsynced learning goal' } };
  let remote = applyCommand(initialState(), { id: crypto.randomUUID(), at: Date.now(), action: { type: 'onboard', profile: { name: 'Ada', companionName: 'Babu', companionType: 'panda', timezone: 'UTC' }, goal: 'Learn chess', habit: 'Try one move' } });
  const close = await localSyncApi(page, ({ commands }) => {
    syncs++;
    if (!compatible) return { status: 426, json: { error: 'Update Growth OS before syncing.', requiredProtocol: 10 } };
    for (const command of commands) remote = applyCommand(remote, command);
    return { json: { protocol: 9, state: remote, revision: 1, accepted: commands.map((c) => c.id), rejected: [] } };
  });
  try {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Update Growth OS to reconnect' })).toBeVisible();
  // Seed the already-saved local account and an unsent command, then reopen it.
  await page.evaluate(async ({ owner, state, pending }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('i-growth-os'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try { await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['documents', 'outbox'], 'readwrite');
      tx.objectStore('documents').put({ owner, state, revision: 0, lastSynced: Date.now() });
      tx.objectStore('outbox').put({ owner, id: pending.id, command: pending });
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    }); } finally { db.close(); }
  }, { owner: user.id, state: applyCommand(remote, pending), pending });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  const recovery = page.getByRole('alert').filter({ has: page.getByRole('heading', { name: 'Update Growth OS to reconnect' }) });
  await expect(recovery).toBeVisible();
  await expect(page.getByText('Sync paused · update needed', { exact: true })).toBeVisible();
  expect(await queued(page)).toBe(1);
  const stoppedAt = syncs; await page.clock.install(); await page.clock.fastForward(65000); expect(syncs).toBe(stoppedAt);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  page.once('dialog', (dialog) => dialog.dismiss());
  await recovery.getByRole('button', { name: 'Update and reload' }).click();
  await expect(recovery).toBeVisible(); expect(await queued(page)).toBe(1);
  await context.setOffline(true); await expect(recovery.getByRole('button', { name: 'Update and reload' })).toBeDisabled(); await context.setOffline(false);
  compatible = true;
  page.once('dialog', (dialog) => dialog.accept());
  await recovery.getByRole('button', { name: 'Update and reload' }).click();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Update Growth OS to reconnect' })).toHaveCount(0);
  await expect.poll(() => queued(page)).toBe(0);
  expect(remote.goals.filter((goal) => goal.id === goalId)).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Account', exact: true })).toBeVisible();
  } finally { await close(); }
});

test('an older backend is explained before first account sync and manual retry recovers', async ({ page }) => {
  test.skip(!configured, 'Public config needed for simulated auth.');
  await signIn(page); let recovered = false;
  await page.context().route('**/sync', (route) => route.fulfill({ json: { protocol: recovered ? 9 : 8, state: initialState(), revision: 0, accepted: [], rejected: [] } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'The account service needs an update' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Update and reload' })).toHaveCount(0);
  await expect(page.getByText('This app is newer than the account service.', { exact: false })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 850 }); await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/sync-upgrade-${test.info().project.name}.png`, fullPage: true });
  recovered = true; await page.getByRole('button', { name: 'Retry sync' }).click();
  await expect(page.getByLabel('What should we call you?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The account service needs an update' })).toHaveCount(0);
});
