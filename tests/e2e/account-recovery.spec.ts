import { expect, test } from '@playwright/test';
import { loadEnv } from 'vite';
import { initialState } from '../../src/domain/model';
const publicConfig = loadEnv('production', process.cwd(), 'VITE_');
const configured = Boolean(publicConfig.VITE_SUPABASE_URL && publicConfig.VITE_SUPABASE_ANON_KEY && publicConfig.VITE_API_URL);

test('existing account can sign in and safely retry a plain-text hosting failure', async ({ page }) => {
  test.skip(!configured, 'Public auth configuration required for simulated requests.');
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString('base64url') + '.fixture';
  let recovered = false;
  await page.route('**/auth/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/settings')) return route.fulfill({ json: { mailer_autoconfirm: true, external: { email: true } } });
    if (path.endsWith('/signup')) return route.fulfill({ status: 422, headers: { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'x-supabase-api-version' }, json: { code: 'user_already_exists', msg: 'User already registered' } });
    if (path.endsWith('/token')) return route.fulfill({ json: { access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiry, user } });
    throw new Error(`Unexpected auth request: ${path}`);
  });
  await page.route('**/sync', (route) => recovered
    ? route.fulfill({ json: { protocol: 9, state: initialState(), revision: 0, accepted: [], rejected: [] } })
    : route.fulfill({ status: 500, contentType: 'text/plain', body: 'A server error has occurred\nFUNCTION_INVOCATION_FAILED' }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('ada@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByLabel('Confirm password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('An account already uses this email');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('account service is unavailable (HTTP 500)');
  await expect(page.getByLabel('What should we call you?')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  recovered = true;
  await page.getByRole('button', { name: 'Retry connection' }).click();
  await expect(page.getByLabel('What should we call you?')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('welcome makes account and guest choices explicit on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('/');
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signIn).toBeVisible();
  expect((await signIn.boundingBox())!.y).toBeLessThan(700);
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
  await expect(page.getByLabel('What should we call you?')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: `test-results/welcome-${test.info().project.name}.png` });
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByLabel('What should we call you?')).toBeVisible();
});

test('recovery form is available before profile loading and checks confirmation', async ({ page }) => {
  test.skip(!configured, 'Public auth configuration is required for this simulated auth journey.');
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString('base64url') + '.fixture';
  const key = `sb-${new URL(publicConfig.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  await page.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), { key, session: { access_token: token, refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiry, user } });
  let updates = 0;
  await page.route('**/auth/v1/**', async (route) => {
    if (route.request().method() === 'PUT') { updates++; expect(route.request().postDataJSON().password).toBe('new-password-123'); }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(user) });
  });
  await page.route('**/sync', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Fixture backend unavailable' }) }));
  await page.goto('/?recovery=1');
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill('new-password-123');
  await page.getByLabel('Confirm new password', { exact: true }).fill('different-password');
  await page.getByRole('button', { name: 'Show new password', exact: true }).click();
  await expect(page.getByLabel('New password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('must match'); expect(updates).toBe(0);
  await page.getByLabel('Confirm new password', { exact: true }).fill('new-password-123');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toHaveCount(0);
  expect(updates).toBe(1); await expect(page).not.toHaveURL(/recovery=1/);
});

test('account pages validate fields and block signup while confirmation emails are enabled', async ({ page }) => {
  test.skip(!configured, 'Public auth configuration required for simulated requests.');
  let signups = 0; let signins = 0; let emailRequests = 0;
  await page.route('**/auth/v1/settings', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ mailer_autoconfirm: false, external: { email: true } }) }));
  await page.route('**/auth/v1/recover**', (route) => { emailRequests++; return route.abort(); });
  await page.route('**/auth/v1/resend**', (route) => { emailRequests++; return route.abort(); });
  await page.route('**/auth/v1/signup**', async (route) => {
    signups++;
    await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }) });
  });
  await page.route('**/auth/v1/token**', async (route) => {
    signins++;
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByText('Enter your email address.', { exact: true })).toBeVisible();
  await expect(page.getByText('Enter your password.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
  await page.getByLabel('Email', { exact: true }).fill('not-an-email');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByLabel('Confirm password', { exact: true }).fill('other');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByText('Use at least 8 characters.', { exact: true })).toBeVisible();
  await expect(page.getByText('The passwords must match.')).toBeVisible();
  expect(signups).toBe(0);
  await page.getByLabel('Email', { exact: true }).fill('ada@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByLabel('Confirm password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
  await page.setViewportSize({ width: 320, height: 850 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: `test-results/account-signup-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No signup request was sent');
  expect(signups).toBe(0); expect(emailRequests).toBe(0);
  // Leaving the form clears passwords.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await page.getByLabel('Email', { exact: true }).fill('ada@example.test');
  await page.getByLabel('Password', { exact: true }).fill('oldpass');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('email or password is incorrect');
  expect(signins).toBe(1); expect(signups).toBe(0); expect(emailRequests).toBe(0);
  await expect(page.getByRole('button', { name: /Forgot password|reset link|reset email/i })).toHaveCount(0);
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('signup opens an account immediately when confirmation emails are disabled', async ({ page }) => {
  test.skip(!configured, 'Public auth configuration required for simulated requests.');
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'ada@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString('base64url') + '.fixture';
  let signups = 0; let otherAuthRequests = 0;
  await page.route('**/auth/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/settings')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ mailer_autoconfirm: true, external: { email: true } }) });
    if (path.endsWith('/signup')) {
      signups++;
      expect(route.request().postDataJSON().email).toBe('ada@example.test');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiry, user }) });
    }
    otherAuthRequests++; return route.abort();
  });
  await page.route('**/sync', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ protocol: 9, state: initialState(), revision: 0, accepted: [], rejected: [] }) }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('ada@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByLabel('Confirm password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByLabel('What should we call you?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out of this device' })).toBeVisible();
  expect(signups).toBe(1); expect(otherAuthRequests).toBe(0);
});
