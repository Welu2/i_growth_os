import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadEnv } from 'vite';
import { applyCommand, initialState, type Command } from '../../src/domain/model';
import { zumbaStarter } from '../../src/domain/zumbaStarter';
const publicConfig = loadEnv('production', process.cwd(), 'VITE_');
const configured = Boolean(publicConfig.VITE_SUPABASE_URL && publicConfig.VITE_SUPABASE_ANON_KEY && publicConfig.VITE_API_URL);
async function tab(page: Page, name: string) { await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click(); }
async function accountFixture(page: Page, courses: ReturnType<typeof zumbaStarter>['plan'][] = []) {
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString('base64url') + '.fixture';
  const key = `sb-${new URL(publicConfig.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  await page.addInitScript(({ key, session }) => { if (!sessionStorage.getItem('fixture-session-installed')) { localStorage.setItem(key, JSON.stringify(session)); sessionStorage.setItem('fixture-session-installed', 'yes'); } }, { key, session: { access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiry, user } });
  let state = applyCommand(initialState(), { id: crypto.randomUUID(), at: Date.now(), action: { type: 'onboard', profile: { name: 'Ada', companionName: 'Babu', companionType: 'panda', timezone: 'UTC' }, goal: 'Learn chess', habit: 'Review a move' } });
  for (const curriculum of courses) state = applyCommand(state, { id: crypto.randomUUID(), at: Date.now(), action: { type: 'curriculum.save', curriculum } });
  let revision = 1;
  await page.route('**/auth/v1/**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(user) }));
  await page.route('**/sync', (route) => {
    const { commands } = route.request().postDataJSON() as { commands: Command[] };
    for (const command of commands) state = applyCommand(state, command);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ protocol: 9, state, revision: revision++, accepted: commands.map((command) => command.id), rejected: [] }) });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await tab(page, 'Learn');
}

async function openLearning(page: Page) {
  await page.getByRole('button', { name: 'Videos', exact: true }).click();
  const area = page.getByRole('region', { name: 'Video search', exact: true });
  if (!(await area.getByLabel('What do you want to learn?').inputValue())) await area.getByLabel('What do you want to learn?').fill('20 minute Zumba workout');
  return area;
}
async function practice(page: Page) { await page.getByRole('button', { name: /^Courses / }).click(); }
async function moreOptions(page: Page) { await page.getByText('More learning options', { exact: true }).click(); }


test('video feed autoplays muted on scroll, stops hidden players and respects reduced motion', async ({ page, context }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  const hosting = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] };
  const policy = hosting.headers.flatMap((entry) => entry.headers).find((header) => header.key === 'Content-Security-Policy')!.value;
  expect(readFileSync('public/_headers', 'utf8')).toContain(policy);
  // Local API fixtures use another port; image/frame permissions remain the production policy.
  const fixtureOrigin = new URL(publicConfig.VITE_API_URL, 'http://localhost:4173').origin;
  const localPolicy = policy.replace("connect-src 'self'", `connect-src 'self' ${fixtureOrigin}`);
  await page.route('http://localhost:4173/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': localPolicy } });
  });
  const { evidence } = zumbaStarter();
  await page.route('**/learning/discover', (route) => route.fulfill({ json: { evidence: evidence } }));
  await page.route('https://i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#494d35"/><circle cx="240" cy="160" r="90" fill="#747b4d"/></svg>' }));
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body style="background:#151515;color:white">Video player fixture</body></html>' }));
  await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    window.previewCalls = [];
    window.YT = { Player: class {
      constructor(iframe, options) { this.id = new URL(iframe.src).pathname.split('/').pop(); this.iframe = iframe; this.options = options; queueMicrotask(() => options.events.onReady({target: this})); }
      mute() { window.previewCalls.push(['mute', this.id]); }
      playVideo() { window.previewCalls.push(['play', this.id]); if (window.blockPreview) this.options.events.onAutoplayBlocked?.(); }
      destroy() { window.previewCalls.push(['destroy', this.id]); this.iframe.remove(); }
    } }; window.onYouTubeIframeAPIReady();
  ` }));
  await accountFixture(page); const dialog = await openLearning(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(dialog.getByLabel('Daily minutes')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Search videos' }).click();
  const cards = dialog.locator('.learning-video-card');
  await expect(cards).toHaveCount(3);
  const media = (index: number) => cards.nth(index).locator('.learning-video-media');
  await media(0).evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(dialog.locator('iframe')).toHaveCount(1);
  await expect(dialog.locator('iframe')).toHaveAttribute('title', `Preview: ${evidence[0].title}`);
  await expect.poll(() => page.evaluate(() => (window as Window & { previewCalls: string[][] }).previewCalls?.slice(0, 2))).toEqual([['mute', evidence[0].id], ['play', evidence[0].id]]);
  await expect(dialog.getByLabel('Autoplay previews')).toBeChecked();
  await dialog.getByRole('button', { name: 'Plan from selected videos', exact: true }).click();
  await dialog.getByLabel(`Choose ${evidence[0].title}`, { exact: true }).check();
  await page.screenshot({ path: `test-results/video-feed-${test.info().project.name}.png` });
  await page.setViewportSize({ width: 390, height: 850 });
  await media(1).evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(dialog.locator('iframe')).toHaveCount(1);
  await expect(dialog.locator('iframe')).toHaveAttribute('title', `Preview: ${evidence[1].title}`);
  await expect.poll(() => page.evaluate(() => (window as Window & { previewCalls: string[][] }).previewCalls)).toContainEqual(['destroy', evidence[0].id]);
  await expect(dialog.getByLabel(`Choose ${evidence[0].title}`, { exact: true })).toBeChecked();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(dialog.locator('iframe')).toHaveCount(0);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(dialog.locator('iframe')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(dialog.getByLabel('Autoplay previews')).not.toBeChecked();
  await expect(dialog.locator('iframe')).toHaveCount(0);
  await media(2).evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(cards.nth(2).locator('img')).toHaveAttribute('src', `https://i.ytimg.com/vi/${evidence[2].id}/hqdefault.jpg`);
  await expect.poll(() => cards.nth(2).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.evaluate(() => { (window as Window & { blockPreview: boolean }).blockPreview = true; });
  await dialog.getByRole('button', { name: `Play preview: ${evidence[2].title}`, exact: true }).click();
  await expect(dialog.getByText('Tap Play in the video to start. Your browser paused autoplay.')).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  await page.setViewportSize({ width: 320, height: 850 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  await media(2).evaluate((element) => element.scrollIntoView({ block: 'center' }));
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: `test-results/video-feed-large-text-${test.info().project.name}.png` });
  await practice(page);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
});

test('Learn starts with search, loads more videos and keeps curriculum optional', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sample = zumbaStarter().evidence[0];
  const videos = Array.from({ length: 13 }, (_, i) => ({ ...sample, id: `video${String(i).padStart(6, '0')}`, title: `Workout lesson ${i + 1}`, url: `https://www.youtube.com/watch?v=video${String(i).padStart(6, '0')}` }));
  let searches = 0, generations = 0;
  await page.route('**/learning/plan', (route) => { generations++; return route.fulfill({ status: 500, json: { error: 'Unexpected generation' } }); });
  await page.route('**/learning/discover', (route) => {
    searches++; const body = route.request().postDataJSON();
    expect(body.query).toBe('20 minute Zumba workout');
    expect(body.days).toBeUndefined();
    return route.fulfill({ json: body.pageToken ? { evidence: [videos[11], videos[12]] } : { evidence: videos.slice(0, 12), nextPageToken: 'next-page' } });
  });
  await page.route('https://i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#494d35"/></svg>' }));
  await accountFixture(page);
  const area = page.getByRole('region', { name: 'Video search', exact: true });
  await expect(area).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(area.getByLabel('Daily minutes')).toHaveCount(0);
  await area.getByLabel('What do you want to learn?').fill('20 minute Zumba workout');
  await area.getByLabel('What do you want to learn?').press('Enter');
  await expect(area.locator('.learning-video-card')).toHaveCount(12);
  await expect(area.getByRole('checkbox', { name: /^Choose / })).toHaveCount(0);
  await area.getByRole('button', { name: 'Show more videos' }).click();
  await expect(area.locator('.learning-video-card')).toHaveCount(13);
  await expect(area.getByRole('button', { name: 'Show more videos' })).toHaveCount(0);
  expect(searches).toBe(2); expect(generations).toBe(0);
  await area.getByRole('button', { name: 'Plan from selected videos', exact: true }).click();
  await area.getByLabel('Number of days').fill('19');
  await expect(area.getByLabel('Number of days')).toHaveValue('19');
  for (const video of videos.slice(0, 5)) await area.getByLabel(`Choose ${video.title}`, { exact: true }).check();
  await expect(area.getByLabel(`Choose ${videos[5].title}`, { exact: true })).toBeDisabled();
  await area.getByRole('button', { name: 'Just watch videos', exact: true }).click();
  await expect(area.getByLabel('Daily minutes')).toHaveCount(0);
  await expect(area.locator('.learning-video-card')).toHaveCount(13);
  await expect(area.getByRole('heading', { name: 'Selected sources' })).toHaveCount(0);
  expect(generations).toBe(0);
  await area.getByRole('button', { name: 'Clear search' }).click();
  await expect(area.getByLabel('What do you want to learn?')).toBeFocused();
  await expect(area.locator('.learning-video-card')).toHaveCount(0);
  await area.getByRole('button', { name: /Move with Zumba/ }).click();
  await expect(area.locator('.learning-video-card')).toHaveCount(12);
  await expect(area.getByLabel('What do you want to learn?')).toHaveValue('20 minute Zumba workout');
  expect(searches).toBe(3); expect(generations).toBe(0);
  await page.setViewportSize({ width: 390, height: 850 });
  await area.getByLabel('What do you want to learn?').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/search-first-${test.info().project.name}.png` });
});

test('account menu signs out, clears private records and returns to an explicit welcome choice', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  await accountFixture(page);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out of this device', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Growth OS' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('i-growth-os'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const rows = await Promise.all(['documents', 'outbox', 'sources'].map((table) => new Promise<{ owner: string }[]>((resolve, reject) => { const request = db.transaction(table).objectStore(table).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); })));
      return rows.flat().filter((row) => row.owner !== 'guest').length;
    } finally { db.close(); }
  })).toBe(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome to Growth OS' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByLabel('What should we call you?')).toBeVisible();
});

test('curated Zumba week saves in-app, fits daily time, survives offline reload and cannot duplicate rewards', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Ada');
  await page.getByLabel('One thing you want to grow toward').fill('Learn Zumba');
  await page.getByLabel('A small daily habit to help you get there').fill('Practice a step');
  await page.getByRole('button', { name: 'Meet your companion' }).click();
  await page.getByRole('button', { name: 'Start growing' }).click(); await tab(page, 'Learn');
  const dialog = await openLearning(page);
  await expect(dialog.getByRole('button', { name: 'Search videos' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Search videos' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await openLearning(page);
  await moreOptions(page);
  await dialog.getByRole('button', { name: 'Try curated Zumba starter' }).click();
  await expect(dialog.getByText('Curated plan', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Total: 20 / 20 minutes including warm-up/cool-down.')).toHaveCount(7);
  await dialog.getByLabel('Practice for day 1', { exact: true }).fill('Repeat one comfortable step and write what I learned.');
  await dialog.getByRole('button', { name: 'Save course' }).click();
  await expect(dialog.getByRole('button', { name: 'Course saved' })).toBeDisabled();
  await practice(page);
  await expect(page.locator('.course-card')).toHaveCount(1);
  await expect(page.locator('.practice-task')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
  await page.getByRole('button', { name: 'Start course', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Complete practice Day 1: Meet the basic steps', exact: true }).click();
  await expect(page.getByRole('button', { name: '10 Growth Coins. Open progress.' })).toBeVisible();
  await page.getByRole('button', { name: 'All courses', exact: true }).click();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload(); await tab(page, 'Learn');
  await openLearning(page); await moreOptions(page); await dialog.getByRole('button', { name: 'Try curated Zumba starter' }).click();
  await expect(dialog.getByRole('button', { name: 'Course saved' })).toBeDisabled();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: `test-results/video-learning-${test.info().project.name}.png` });
  await practice(page);
  await expect(page.locator('.course-card')).toHaveCount(1);
  await expect(page.locator('.practice-task')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '10 Growth Coins. Open progress.' })).toBeVisible();
});

test('connected discovery requires sharing review, validates daily time edits, and saves a real draft contract', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  const { evidence, draft } = zumbaStarter(); let generations = 0;
  await page.route('**/learning/discover', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ evidence: evidence.slice(0, 1) }) }));
  await page.route('**/learning/plan', (route) => {
    generations++; const input = route.request().postDataJSON();
    expect(input.options.days).toBe(1); expect(input.evidence).toHaveLength(1); expect(route.request().headers().authorization).toMatch(/^Bearer /);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ draft: { ...draft, lessons: draft.lessons.slice(0, 1) }, model: 'fixture-model' }) });
  });
  await accountFixture(page); const dialog = await openLearning(page);
  await dialog.getByRole('button', { name: 'Search videos' }).click();
  await dialog.getByRole('button', { name: 'Plan from selected videos', exact: true }).click();
  await dialog.getByLabel(`Choose ${evidence[0].title}`, { exact: true }).check();
  await dialog.getByLabel('Number of days').fill('1');
  await expect(dialog.getByRole('button', { name: 'Generate video plan' })).toBeDisabled(); expect(generations).toBe(0);
  await dialog.getByLabel('Use selected sources with AI').check();
  await dialog.getByRole('button', { name: 'Generate video plan' }).click();
  await expect(dialog.getByText('AI response', { exact: true })).toBeVisible();
  await dialog.getByLabel('Practice minutes for day 1', { exact: true }).fill('30');
  await expect(dialog.getByRole('button', { name: 'Save course' })).toBeDisabled();
  await dialog.getByLabel('Practice minutes for day 1', { exact: true }).fill('2');
  await dialog.getByRole('button', { name: 'Save course' }).click();
  await expect(dialog.getByRole('button', { name: 'Course saved' })).toBeDisabled();
  await practice(page);
  await expect(page.locator('.course-card')).toHaveCount(1);
  await expect(page.locator('.practice-task')).toHaveCount(0); expect(generations).toBe(1);
});

test('saved transcript questions show checked quotations without sharing other notes', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  await page.route('**/learning/ask', (route) => {
    const input = route.request().postDataJSON(); const source = input.evidence[0];
    expect(JSON.stringify(input)).not.toContain('PRIVATE NOTES');
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ answer: { status: 'answered', claims: [{ text: 'The lesson introduces salsa.', citations: [{ evidenceId: source.id, quote: 'This lesson introduces salsa.' }] }] }, model: 'fixture' }) });
  });
  await accountFixture(page); await page.getByRole('button', { name: /^Library / }).click();
  await page.getByRole('button', { name: 'Save a resource', exact: true }).click();
  await page.getByLabel('Give it a name').fill('Salsa source'); await page.getByLabel('Video link').fill('https://youtu.be/uiHImRyj8F4');
  await page.getByRole('button', { name: 'Save resource', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('My notes').fill('PRIVATE NOTES'); await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await expect(page.getByText('Notes saved.', { exact: true })).toBeVisible();
  await page.getByText('Transcript and local search', { exact: true }).click(); await page.getByRole('button', { name: 'Add transcript', exact: true }).click();
  await page.getByLabel('Transcript text', { exact: true }).fill('This lesson introduces salsa. Try a small basic pattern.');
  await page.getByRole('button', { name: 'Preview transcript' }).click(); await page.getByLabel('I may use this text and want to save it locally.').check();
  await page.getByRole('button', { name: 'Save local transcript', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  const dialog = await openLearning(page); await moreOptions(page); await dialog.getByRole('button', { name: 'Use saved transcripts', exact: true }).click(); await dialog.getByText('Use my saved transcripts', { exact: true }).click();
  await dialog.getByLabel('What would you like to do?').selectOption('ask'); await dialog.getByLabel('Your question').fill('What does the lesson say about salsa?');
  await dialog.getByLabel('Salsa source', { exact: true }).check(); await dialog.getByRole('button', { name: 'Review transcript excerpts' }).click();
  await dialog.getByLabel('Use selected sources with AI').check();
  await dialog.getByRole('button', { name: 'Ask about these excerpts' }).click();
  await expect(dialog.getByRole('heading', { name: 'Answer from your selected sources' })).toBeVisible();
  await expect(dialog.locator('.draft blockquote')).toContainText('This lesson introduces salsa.');
});

test('cancelled discovery cannot replace a changed goal', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  let release: (() => void) | undefined; const { evidence } = zumbaStarter();
  await page.route('**/learning/discover', async (route) => { await new Promise<void>((resolve) => { release = resolve; }); await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ evidence }) }).catch(() => undefined); });
  await accountFixture(page); const dialog = await openLearning(page);
  await dialog.getByRole('button', { name: 'Search videos' }).click();
  await expect.poll(() => Boolean(release)).toBe(true); await dialog.getByRole('button', { name: 'Cancel request' }).click();
  await dialog.getByLabel('What do you want to learn?', { exact: true }).fill('Learn watercolor'); release?.();
  await expect(dialog.getByLabel('What do you want to learn?', { exact: true })).toHaveValue('Learn watercolor');
  await expect(dialog.locator('.learning-video-card')).toHaveCount(0);
});

test('one course contains in-app video and text lessons, resumes practice and keeps courses separate', async ({ page, context }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  const { plan } = zumbaStarter();
  const course = { ...plan, options: { ...plan.options, days: 2 }, lessons: plan.lessons.slice(0, 2).map((lesson, i) => ({ ...lesson, videoMinutes: i === 1 ? 0 : lesson.videoMinutes })) };
  const other = { ...plan, id: crypto.randomUUID(), title: 'Another course', lessons: plan.lessons.map((lesson) => ({ ...lesson, id: crypto.randomUUID() })) };
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Video fixture inside course</p>' }));
  await accountFixture(page, [course, other]); await practice(page);
  await expect(page.locator('.course-card')).toHaveCount(2);
  await page.getByLabel('Search your courses').fill('no matching course');
  await expect(page.getByText('No courses match. Try another topic or clear your search.')).toBeVisible();
  await page.getByLabel('Search your courses').fill('another');
  await expect(page.locator('.course-card')).toHaveCount(1);
  await expect(page.locator('.course-card')).toContainText('Another course');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByLabel('Search your courses')).toBeFocused();
  await expect(page.locator('.course-card')).toHaveCount(2);
  await expect(page.locator('.practice-task')).toHaveCount(0);
  await page.locator('.course-card').filter({ hasText: course.title }).getByRole('button', { name: 'Start course' }).click();
  const room = page.getByRole('region', { name: 'Course classroom' });
  await expect(room.locator('iframe')).toHaveCount(1);
  await expect(room.locator('iframe')).toHaveAttribute('src', /youtube-nocookie.com\/embed/);
  await expect(room.getByRole('button', { name: /^Complete practice/ })).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
  await page.screenshot({ path: `test-results/course-video-${test.info().project.name}.png` });
  await room.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(room.locator('iframe')).toHaveCount(0);
  await expect(room.getByText(course.lessons[0].instructions, { exact: true })).toBeVisible();
  await room.getByLabel('My practice reflection').fill('I practiced the basic step.');
  await room.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await expect(room.getByRole('button', { name: 'Save reflection', exact: true })).toBeDisabled();
  await room.getByRole('button', { name: /^Complete practice/ }).click();
  await expect(page.getByRole('button', { name: '10 Growth Coins. Open progress.' })).toBeVisible();
  await expect(room.getByRole('button', { name: /^Complete practice/ })).toBeDisabled();
  await room.getByRole('button', { name: 'All courses', exact: true }).click();
  await page.locator('.course-card').filter({ hasText: course.title }).getByRole('button', { name: 'Continue course' }).click();
  await expect(room.getByRole('heading', { name: course.lessons[1].title, exact: true })).toBeVisible();
  await expect(room.locator('iframe')).toHaveCount(0);
  await expect(room.getByText(course.lessons[1].instructions, { exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload(); await tab(page, 'Learn'); await practice(page);
  await page.locator('.course-card').filter({ hasText: course.title }).getByRole('button', { name: 'Continue course' }).click();
  await expect(room.getByRole('heading', { name: course.lessons[1].title, exact: true })).toBeVisible();
  await room.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(room.getByLabel('My practice reflection')).toHaveValue('I practiced the basic step.');
  await expect(room.getByRole('button', { name: /^Complete practice/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: '10 Growth Coins. Open progress.' })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  await room.getByRole('button', { name: /Course outline ·/ }).click();
  await expect(room.getByRole('navigation', { name: 'Course outline' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: `test-results/course-outline-${test.info().project.name}.png` });
});

test('curriculum generation shows selected sources and recoverable errors before the video grid', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  const { evidence, draft } = zumbaStarter(); let calls = 0;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/learning/discover', (route) => route.fulfill({ json: { evidence } }));
  await page.route('**/learning/plan', (route) => {
    calls++; const body = route.request().postDataJSON(); expect(body.evidence).toHaveLength(3);
    return route.fulfill(calls === 1 ? { status: 503, json: { error: 'AI is temporarily unavailable. Please try again.' } } : { json: { draft, model: 'fixture' } });
  });
  await accountFixture(page); const area = await openLearning(page);
  await area.getByRole('button', { name: 'Search videos' }).click();
  await area.getByRole('button', { name: 'Plan from selected videos', exact: true }).click();
  await expect(area.locator('.selected-course-sources li')).toHaveCount(3);
  const generate = area.getByRole('button', { name: 'Generate video plan' });
  expect((await generate.boundingBox())!.y).toBeLessThan((await area.locator('.learning-video-grid').boundingBox())!.y);
  await expect(generate).toBeDisabled(); expect(calls).toBe(0);
  await area.getByLabel('Use selected sources with AI').check();
  await generate.click();
  await expect(area.getByRole('alert')).toContainText('AI is temporarily unavailable');
  await expect(area.locator('.selected-course-sources li')).toHaveCount(3);
  await generate.click();
  await expect(area.getByRole('region', { name: 'Course draft' })).toBeVisible();
  await expect(area.locator('.learning-video-grid')).toHaveCount(0);
  await area.getByRole('button', { name: 'Save course' }).click();
  await area.getByRole('button', { name: 'Open course', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Course classroom' })).toBeVisible();
  expect(calls).toBe(2);
});
