import { expect, test, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { applyCommand, initialState, type Command } from '../../src/domain/model';
import { material, outline } from '../fixtures/research-course';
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
  let revision = 1, syncUnavailable = false;
  await page.route('**/auth/v1/**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(user) }));
  await page.route('**/sync', (route) => {
    if (syncUnavailable) return route.fulfill({ status: 503, json: { error: 'Sync temporarily unavailable. Please retry.' } });
    const { commands } = route.request().postDataJSON() as { commands: Command[] };
    for (const command of commands) state = applyCommand(state, command);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ protocol: 9, state, revision: revision++, accepted: commands.map((command) => command.id), rejected: [] }) });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await tab(page, 'Learn');
  return { state: () => state, setSyncUnavailable: (value: boolean) => { syncUnavailable = value; } };
}

test('topic creates a 90-day course without video selection, then researched teaching saves offline', async ({ page, context }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  test.setTimeout(60000);
  // WebKit's service worker bypasses Playwright API interception after reload.
  // Defer installation during mocked generation, then install the real shell for the offline check.
  await page.route('**/sw.js', (route) => route.abort());
  let discoveries = 0, generations = 0, interruptedModule = false; const outlineParts: number[] = [];
  await page.route('**/learning/discover', (route) => { discoveries++; return route.fulfill({ json: { evidence: zumbaStarter().evidence } }); });
  await page.route('**/learning/course', (route) => {
    const input = route.request().postDataJSON(); outlineParts.push(input.part);
    if (input.part === 1 && !interruptedModule) { interruptedModule = true; return route.fulfill({ status: 503, json: { error: 'Planning interrupted. Retry this module.' } }); }
    expect(input.options.days).toBe(90); expect(input.evidence).toBeUndefined();
    const long = { title: outline.title, modules: [{ title: `Chess module ${input.part + 1}`, readingUrls: outline.modules[0].readingUrls, lessons: Array.from({ length: 15 }, (_, j) => ({ title: `Lesson ${input.part * 15 + j + 1}: Knight movement`, objective: 'Recognize a legal knight move' })) }] };
    return route.fulfill({ json: { outline: long, model: 'fixture', part: input.part, totalParts: 6 } });
  });
  await page.route('**/learning/material', (route) => { generations++; return generations === 1 ? route.fulfill({ status: 503, json: { error: 'Research is temporarily unavailable. Retry this lesson.' } }) : route.fulfill({ json: { material: material() } }); });
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body>Video player fixture</body></html>' }));
  await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.YT={Player:class {destroy(){}}};window.onYouTubeIframeAPIReady();' }));
  await accountFixture(page);
  await page.getByLabel('What do you want to learn?').fill('Learn chess');
  await page.getByRole('button', { name: 'Create a course from this topic' }).click();
  await expect(page.getByLabel('Learning topic')).toHaveValue('Learn chess');
  await page.getByLabel('Course days', { exact: true }).fill('91');
  await page.getByLabel('Use my topic and pace with AI').check();
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByRole('alert')).toContainText('1–90');
  await page.getByLabel('Course days', { exact: true }).fill('90');
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByRole('alert')).toContainText('1 completed module(s) saved');
  await page.reload();
  await expect(page.getByLabel('Course days', { exact: true })).toHaveValue('90');
  await page.getByLabel('Use my topic and pace with AI').check();
  await page.getByRole('button', { name: 'Continue course outline' }).click();
  await expect(page.getByRole('heading', { name: 'Review your course outline' })).toBeVisible();
  expect(outlineParts).toEqual([0, 1, 1, 2, 3, 4, 5]);
  expect(discoveries).toBe(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Review your course outline' })).toBeVisible();
  await page.getByRole('button', { name: 'Save course outline' }).click();
  await page.getByRole('button', { name: 'Open course', exact: true }).click();
  const room = page.getByRole('region', { name: 'Research course classroom' });
  await expect(room.getByText('0 of 90 lessons practiced · 30 min a day')).toBeVisible();
  await room.getByLabel('Use this lesson topic for AI and web research').check();
  await room.getByRole('button', { name: 'Write this lesson' }).click();
  await expect(room.getByRole('alert')).toContainText('temporarily unavailable');
  await room.getByRole('button', { name: 'Write this lesson' }).click();
  await expect(room.getByRole('heading', { name: 'The knight’s move' })).toBeVisible();
  await page.reload();
  await expect(room.getByRole('heading', { name: 'The knight’s move' })).toBeVisible();
  expect(generations).toBe(2);
  await expect(room.getByRole('heading', { name: 'From d4 to f5' })).toBeVisible();
  await room.getByRole('radio', { name: 'No', exact: true }).check();
  await expect(room.getByRole('status')).toContainText('The answer is: Yes');
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
  await room.getByRole('button', { name: 'Save lesson', exact: true }).click();
  await expect(room.getByRole('button', { name: /Complete practice Lesson 1:/ })).toBeVisible();
  await room.getByLabel('My practice reflection').fill('I checked the L shape on my own board.');
  await room.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await room.getByRole('button', { name: /Complete practice Lesson 1:/ }).click();
  await expect(room.getByText('1 of 90 lessons practiced · 30 min a day')).toBeVisible();
  await room.getByText('Add an optional video', { exact: true }).click();
  await room.getByRole('button', { name: 'Find lesson videos' }).click();
  await room.getByRole('button', { name: 'Use this video' }).first().click();
  await expect(room.locator('iframe')).toHaveCount(1);
  expect(context.pages()).toHaveLength(1);
  await page.screenshot({ path: `test-results/research-lesson-${test.info().project.name}.png`, fullPage: true });
  await page.unroute('**/sw.js');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload(); await tab(page, 'Learn');
  await page.getByRole('button', { name: /^Courses / }).click();
  await page.getByRole('button', { name: 'Continue course', exact: true }).click();
  await expect(room.getByRole('button', { name: 'Write this lesson' })).toBeDisabled();
  if (await room.getByRole('button', { name: /^Course outline ·/ }).isVisible()) await room.getByRole('button', { name: /^Course outline ·/ }).click();
  await room.getByRole('button', { name: /Lesson 1: Knight movement/ }).click();
  await expect(room.getByRole('heading', { name: 'From d4 to f5' })).toBeVisible();
  await expect(room.getByLabel('My practice reflection')).toHaveValue('I checked the L shape on my own board.');
  await expect(room.getByRole('button', { name: /Complete practice Lesson 1:/ })).toBeDisabled();
  await expect(room.locator('iframe')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 850 }); await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  expect(await room.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(generations).toBe(2); await context.setOffline(false);
});

test('cancelled outline retains topic and cannot overwrite a new course request', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  let calls = 0;
  await page.route('**/learning/course', async (route) => { calls++; if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 1500)); await route.fulfill({ json: { outline, model: 'fixture', part: 0, totalParts: 1 } }).catch(() => undefined); });
  await accountFixture(page); await page.getByRole('button', { name: /^Courses / }).click();
  await page.getByRole('button', { name: 'Create a course', exact: true }).click();
  await page.getByLabel('Learning topic').fill('Learn chess'); await page.getByLabel('Course days', { exact: true }).fill('2');
  await page.getByLabel('Use my topic and pace with AI').check(); await page.getByRole('button', { name: 'Create course outline' }).click();
  await page.getByRole('button', { name: 'Cancel generation' }).click();
  await expect(page.getByRole('alert')).toContainText('Generation stopped'); await expect(page.getByLabel('Learning topic')).toHaveValue('Learn chess');
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByRole('heading', { name: 'Review your course outline' })).toBeVisible();
  await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
});

for (const formats of [['video'], ['text'], ['text', 'video']]) {
  test(`course formats ${formats.join('+')} control research and in-app video independently`, async ({ page, context }) => {
    test.skip(!configured, 'Public configuration needed for simulated account.');
    let researches = 0, searches = 0;
    await page.route('**/learning/course', (route) => {
      expect(route.request().postDataJSON().options.formats).toEqual(formats);
      return route.fulfill({ json: { outline: { ...outline, modules: outline.modules.map((m) => ({ ...m, readingUrls: formats.includes('text') ? m.readingUrls : [] })) }, model: 'fixture', part: 0, totalParts: 1 } });
    });
    await page.route('**/learning/material', (route) => { researches++; return route.fulfill({ json: { material: material() } }); });
    await page.route('**/learning/discover', (route) => { searches++; return route.fulfill({ json: { evidence: zumbaStarter().evidence } }); });
    await page.route('https://www.youtube-nocookie.com/embed/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body>Video player fixture</body></html>' }));
    await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.YT={Player:class {destroy(){}}};window.onYouTubeIframeAPIReady();' }));
    const account = await accountFixture(page); await page.getByRole('button', { name: /^Courses / }).click();
    await page.getByRole('button', { name: 'Create a course', exact: true }).click();
    await page.getByLabel('Learning topic', { exact: true }).fill('Learn chess');
    await page.getByLabel('Course days', { exact: true }).fill('2');
    if (!formats.includes('text')) await page.getByRole('checkbox', { name: /^Text/ }).uncheck();
    if (!formats.includes('video')) await page.getByRole('checkbox', { name: /^Video/ }).uncheck();
    await page.getByLabel('Use my topic and pace with AI').check();
    await page.getByRole('button', { name: 'Create course outline' }).click();
    await page.getByRole('button', { name: 'Save course outline' }).click();
    await page.getByRole('button', { name: 'Open course', exact: true }).click();
    const room = page.getByRole('region', { name: 'Research course classroom' });
    if (formats.includes('video')) {
      if (formats.includes('text')) await room.getByText('Add an optional video', { exact: true }).click();
      await room.getByRole('button', { name: 'Find lesson videos' }).click();
      await room.getByRole('button', { name: 'Use this video' }).first().click();
      await expect(room.locator('iframe')).toHaveCount(1); expect(context.pages()).toHaveLength(1);
      expect(researches).toBe(0);
    } else await expect(room.getByRole('button', { name: 'Find lesson videos' })).toHaveCount(0);
    if (formats.includes('text')) {
      await room.getByLabel('Use this lesson topic for AI and web research').check();
      if (!formats.includes('video')) {
        account.setSyncUnavailable(true);
        await room.getByRole('button', { name: 'Write this lesson' }).click();
        await expect(room.getByRole('alert')).toContainText('Sync temporarily unavailable');
        expect(researches).toBe(0); account.setSyncUnavailable(false);
      }
      await room.getByRole('button', { name: 'Write this lesson' }).click();
      await room.getByRole('button', { name: 'Save lesson', exact: true }).click();
      await expect(room.getByRole('heading', { name: 'From d4 to f5' })).toBeVisible();
    } else {
      await expect(room.getByRole('button', { name: 'Write this lesson' })).toHaveCount(0);
      await expect(room.getByText(/Offline practice template/)).toBeVisible();
    }
    await expect(page.getByRole('button', { name: '0 Growth Coins. Open progress.' })).toBeVisible();
    await room.getByLabel('My practice reflection').fill('I tried the knight move myself.');
    await room.getByRole('button', { name: 'Save reflection', exact: true }).click();
    await room.getByRole('button', { name: 'Complete practice Moving the knight', exact: true }).click();
    await expect(room.getByText('1 of 2 lessons practiced · 30 min a day')).toBeVisible();
    await page.reload(); await tab(page, 'Learn'); await page.getByRole('button', { name: /^Courses / }).click();
    await page.getByRole('button', { name: 'Continue course', exact: true }).click();
    await expect(room.getByRole('heading', { name: 'Finding a fork' })).toBeVisible();
    await expect(room.getByRole('button', { name: 'Write this lesson' })).toHaveCount(formats.includes('text') ? 1 : 0);
    if (!formats.includes('video')) await expect(room.getByText('Add an optional video', { exact: true })).toHaveCount(0);
    expect(researches).toBe(formats.includes('text') ? 1 : 0); expect(searches).toBe(formats.includes('video') ? 1 : 0);
  });
}

test('creation explains and focuses invalid fields, empty format and missing consent before AI', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  let calls = 0;
  await page.route('**/learning/course', (route) => { calls++; return route.fulfill({ json: { outline, model: 'fixture', part: 0, totalParts: 1 } }); });
  await accountFixture(page); await page.getByRole('button', { name: /^Courses / }).click();
  await page.getByRole('button', { name: 'Create a course', exact: true }).click();
  const topic = page.getByLabel('Learning topic', { exact: true }), days = page.getByLabel('Course days', { exact: true });
  await topic.fill('ab');
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(topic).toBeFocused(); await expect(topic).toHaveAttribute('aria-invalid', 'true');
  await topic.fill('Learn chess'); await days.fill('100');
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(days).toBeFocused(); await expect(page.getByRole('alert')).toHaveText('Choose 1–90 whole days.');
  await expect(page.getByText(/7 AI requests/)).toHaveCount(0);
  await days.fill(''); await expect(days).toHaveValue(''); await days.fill('2');
  await page.getByRole('checkbox', { name: /^Text/ }).uncheck(); await page.getByRole('checkbox', { name: /^Video/ }).uncheck();
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByRole('alert')).toHaveText('Tick Text, Video, or both.');
  await page.getByRole('checkbox', { name: /^Text/ }).check();
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByLabel('Use my topic and pace with AI')).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Tick “Use my topic'); expect(calls).toBe(0);
  await page.setViewportSize({ width: 320, height: 850 }); await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  const builder = page.getByRole('region', { name: 'Create a course' });
  expect(await builder.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: `test-results/course-formats-${test.info().project.name}.png`, fullPage: true });
  await page.getByLabel('Use my topic and pace with AI').check();
  await page.getByRole('button', { name: 'Create course outline' }).click();
  await expect(page.getByRole('heading', { name: 'Review your course outline' })).toBeVisible(); expect(calls).toBe(1);
});

test('feedback revises unstarted lessons after review, survives refresh and keeps completed work', async ({ page }) => {
  test.skip(!configured, 'Public configuration needed for simulated account.');
  test.setTimeout(60000);
  // Keep WebKit API mocks available across reloads; offline shell is verified above.
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/learning/course', (route) => route.fulfill({ json: { outline, model: 'fixture', part: 0, totalParts: 1 } }));
  await page.route('**/learning/material', (route) => route.fulfill({ json: { material: material() } }));
  const account = await accountFixture(page);
  await page.getByRole('button', { name: /^Courses / }).click();
  await page.getByRole('button', { name: 'Create a course', exact: true }).click();
  await page.getByLabel('Learning topic').fill('Learn chess'); await page.getByLabel('Course days', { exact: true }).fill('2');
  await page.getByLabel('Use my topic and pace with AI').check(); await page.getByRole('button', { name: 'Create course outline' }).click();
  await page.getByRole('button', { name: 'Save course outline' }).click(); await page.getByRole('button', { name: 'Open course', exact: true }).click();
  const room = page.getByRole('region', { name: 'Research course classroom' });
  await room.getByLabel('Use this lesson topic for AI and web research').check(); await room.getByRole('button', { name: 'Write this lesson' }).click();
  await room.getByRole('button', { name: 'Save lesson', exact: true }).click();
  await room.getByLabel('My practice reflection').fill('I drew the knight move'); await room.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await room.getByRole('button', { name: 'Complete practice Moving the knight' }).click();
  await expect.poll(() => account.state().exercises[0]?.completed).toBe(true);
  const first = structuredClone(account.state().researchCourses[0].modules[0].lessons[0]);
  const second = structuredClone(account.state().researchCourses[0].modules[0].lessons[1]);
  const ledger = structuredClone(account.state().ledger);
  let requests = 0;
  await page.route('**/learning/revise', (route) => {
    requests++; const input = route.request().postDataJSON();
    expect(input.feedback).toBe('Make this easier with everyday examples');
    return route.fulfill({ json: { base: input.base, summary: 'Simpler examples for your next lesson.', lessons: [{ id: second.id, title: 'A simple fork', objective: 'Use one everyday example to find two targets.' }] } });
  });
  await room.getByText('Adjust course', { exact: true }).click();
  await room.getByLabel('Your feedback').fill('Make this easier with everyday examples');
  await room.getByRole('button', { name: 'Preview update' }).click();
  await expect(room.getByRole('alert')).toContainText('Allow AI'); expect(requests).toBe(0);
  await room.getByLabel('Share feedback with AI · 1 request').check();
  await room.getByRole('button', { name: 'Preview update' }).click();
  await expect(room.getByRole('heading', { name: 'Review update' })).toBeVisible();
  expect(account.state().researchCourses[0].modules[0].lessons[1]).toEqual(second);
  await page.reload();
  await expect(room.getByRole('heading', { name: 'Review update' })).toBeVisible(); expect(requests).toBe(1);
  await room.getByRole('button', { name: 'Discard update', exact: true }).click();
  await expect(room.getByRole('heading', { name: 'Review update' })).toHaveCount(0);
  expect(account.state().researchCourses[0].modules[0].lessons[1]).toEqual(second);
  await room.getByLabel('Your feedback').fill('Make this easier with everyday examples');
  await room.getByLabel('Share feedback with AI · 1 request').check();
  await room.getByRole('button', { name: 'Preview update' }).click();
  await room.getByRole('button', { name: 'Apply update', exact: true }).click();
  await expect.poll(() => account.state().researchCourses[0].modules[0].lessons[1].title).toBe('A simple fork');
  expect(account.state().researchCourses[0].modules[0].lessons[0]).toEqual(first);
  expect(account.state().ledger).toEqual(ledger); expect(account.state().exercises[0].details?.reflection).toBe('I drew the knight move');
  expect(account.state().researchCourses[0].modules[0].lessons[1].id).not.toBe(second.id);
  await room.getByRole('button', { name: 'Next →', exact: true }).click(); await page.reload();
  await expect(room.getByRole('heading', { name: 'A simple fork', exact: true })).toBeVisible();
  await room.getByText('Adjust course', { exact: true }).click();
  await page.setViewportSize({ width: 320, height: 850 }); await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  expect(await room.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('course-feedback.png'), fullPage: true });
});
