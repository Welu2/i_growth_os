import { expect, test, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { applyCommand, initialState, type Command } from '../../src/domain/model';
import { zumbaStarter } from '../../src/domain/zumbaStarter';
import { course, material } from '../fixtures/research-course';

const config = loadEnv('production', process.cwd(), 'VITE_');
const configured = Boolean(config.VITE_SUPABASE_URL && config.VITE_SUPABASE_ANON_KEY && config.VITE_API_URL);
const cmd = (action: Command['action']): Command => ({ id: crypto.randomUUID(), at: Date.now(), action });

async function account(page: Page, holdSync = false) {
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString('base64url') + '.fixture';
  const session = { access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expires, user };
  let state = applyCommand(initialState(), cmd({ type: 'onboard', profile: { name: 'Ada', companionName: 'Leaf', companionType: 'seedling', timezone: 'UTC' }, goal: 'Learn', habit: 'Practice' }));
  const curriculum = zumbaStarter().plan, research = course();
  state = applyCommand(state, cmd({ type: 'curriculum.save', curriculum }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: curriculum.lessons[0].id }));
  state = applyCommand(state, cmd({ type: 'course.save', course: research }));
  state = applyCommand(state, cmd({ type: 'course.material', courseId: research.id, lessonId: research.modules[0].lessons[0].id, material: material() }));
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  if (!holdSync) release();
  let revision = 1;
  await page.route('**/auth/v1/**', (route) => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/token') ? session : user }));
  await page.route('**/sync', async (route) => {
    await wait;
    const { commands } = route.request().postDataJSON() as { commands: Command[] };
    for (const command of commands) state = applyCommand(state, command);
    await route.fulfill({ json: { protocol: 9, state, revision: revision++, accepted: commands.map((c) => c.id), rejected: [] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('fixture-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  return { release, state: () => state, curriculum, research };
}

async function openCourses(page: Page) {
  await page.getByRole('button', { name: 'Learn', exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /^Courses \d/ }).click();
}

test('sign-in shows loading until saved Home is ready, without premature retry controls', async ({ page }) => {
  test.skip(!configured, 'Public config required for auth fixtures.');
  const fixture = await account(page, true);
  await expect(page.getByRole('heading', { name: 'Opening your home…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry connection' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('What should we call you?')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('account-loading.png') });
  fixture.release();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Opening your home…' })).toHaveCount(0);
});

test('delete courses and tasks inline, keep earned rewards and persist deletion after reload', async ({ page }) => {
  test.skip(!configured, 'Public config required for auth fixtures.');
  const fixture = await account(page);
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  const rewards = fixture.state().ledger, resources = fixture.state().resources;
  await openCourses(page);
  await page.getByRole('button', { name: `Delete course ${fixture.curriculum.title}`, exact: true }).click();
  const confirm = page.getByRole('group', { name: `Delete course ${fixture.curriculum.title}`, exact: true });
  await expect(confirm).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await confirm.screenshot({ path: test.info().outputPath('course-delete.png') });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: fixture.curriculum.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Delete course ${fixture.curriculum.title}`, exact: true }).click();
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: fixture.curriculum.title, exact: true })).toHaveCount(0);
  // The second course is deleted from inside its classroom.
  await page.getByRole('button', { name: 'Start course', exact: true }).click();
  await page.getByRole('button', { name: `Delete course ${fixture.research.title}`, exact: true }).click();
  await page.getByRole('group', { name: `Delete course ${fixture.research.title}`, exact: true }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('region', { name: 'My courses', exact: true })).toBeVisible();
  await page.getByText('Individual practice & tools', { exact: true }).click();
  await page.getByRole('textbox', { name: 'New practice task' }).fill('Sketch a leaf');
  await page.getByRole('button', { name: 'Add practice task' }).click();
  await page.getByRole('button', { name: 'Delete task Sketch a leaf' }).click();
  await page.getByRole('group', { name: 'Delete task Sketch a leaf' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete task Sketch a leaf' })).toHaveCount(0);
  await expect.poll(() => fixture.state().curricula.length + fixture.state().researchCourses.length + fixture.state().exercises.length).toBe(0);
  expect(fixture.state().ledger).toEqual(rewards); expect(fixture.state().resources).toEqual(resources);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.reload(); await openCourses(page);
  await expect(page.getByRole('button', { name: /^Delete course/ })).toHaveCount(0);
  await expect(page.getByText('Create a course on any topic, with text, videos, or both.')).toBeVisible();
});

test('refresh preserves tab, subview, course lesson and recent video results without another search', async ({ page }) => {
  test.skip(!configured, 'Public config required for auth fixtures.');
  // Keep mocked auth/API requests interceptable after WebKit reloads.
  // The research-course journey separately installs and verifies the real offline shell.
  await page.route('**/sw.js', (route) => route.abort());
  const fixture = await account(page);
  let searches = 0;
  await page.route('**/learning/discover', (route) => { searches++; return route.fulfill({ json: { evidence: zumbaStarter().evidence } }); });
  const tab = async (name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Hey, Ada. Good to see you.' })).toBeVisible();
  await tab('Learn');
  await page.getByLabel('What do you want to learn?').fill('Learn Zumba');
  await page.getByRole('button', { name: 'Search videos', exact: true }).click();
  await expect(page.getByText(/videos for “Learn Zumba”/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/videos for “Learn Zumba”/)).toBeVisible();
  await page.getByRole('button', { name: 'Search videos', exact: true }).click();
  await expect(page.getByText('Recent results · no new search')).toBeVisible();
  expect(searches).toBe(1);
  await page.getByRole('button', { name: /^Library \d/ }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Library \d/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page).toHaveURL(/#learn\?view=library/);
  await tab('Progress'); await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Activity', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tab('Settings'); await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await openCourses(page);
  await page.locator('.course-card').filter({ has: page.getByRole('heading', { name: fixture.research.title }) }).getByRole('button', { name: 'Start course', exact: true }).click();
  await page.getByRole('button', { name: 'Next →', exact: true }).click();
  const lessonTitle = fixture.research.modules[0].lessons[1].title;
  await expect(page.getByRole('heading', { name: lessonTitle, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: lessonTitle, exact: true })).toBeVisible();
  expect(searches).toBe(1);
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out of this device', exact: true }).click();
  await expect(page).toHaveURL(/#today$/);
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('growth-video-search:')).length)).toBe(0);
});
