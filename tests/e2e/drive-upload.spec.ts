import { expect, test } from '@playwright/test';
import { loadEnv } from 'vite';

const configured = Boolean(process.env.VITE_GOOGLE_DRIVE_CLIENT_ID || loadEnv('production', process.cwd(), 'VITE_').VITE_GOOGLE_DRIVE_CLIENT_ID);
test('Drive upload is optional, consented and scoped to a user-selected file', async ({ page }) => {
  const uploadedBodies: string[] = [];
  await page.exposeFunction('recordDriveUpload', (body: string) => { uploadedBodies.push(body); });
  // WebKit's route.fulfill rejects redirect statuses. Drive uses 308 for an
  // unfinished upload, so reconstruct that response after the fixture transport.
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      // WebKit also omits Blob data from intercepted request.postData(). Check
      // the actual bytes supplied to fetch, without replacing the upload body.
      if (args[0] === 'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture'
        && args[1]?.method === 'PUT' && args[1].body instanceof Blob && args[1].body.size) {
        await (window as Window & { recordDriveUpload: (body: string) => Promise<void> })
          .recordDriveUpload(await args[1].body.text());
      }
      const response = await fetch(...args);
      if (response.headers.get('x-fixture-upload-status') === '308') {
        return new Response(null, { status: 308 });
      }
      return response;
    };
  });
  await page.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'application/javascript', body: `window.google={accounts:{oauth2:{initTokenClient: function(config){if(config.scope!=='https://www.googleapis.com/auth/drive.file'||config.include_granted_scopes!==false) throw new Error('Excess scope');return{requestAccessToken: function(){config.callback({access_token:'fixture-drive-token',expires_in:3600,scope:config.scope});}};},revoke:function(token,callback){callback({successful:true});}}}};` }));
  let mediaRequests = 0;
  await page.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request();
    expect(request.headers().authorization).toBe('Bearer fixture-drive-token');
    if (request.url().includes('generateIds')) return route.fulfill({ json: { ids: ['fixture-drive-video'] } });
    if (request.method() === 'GET') return route.fulfill({ status: 404 });
    if (request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ id: 'fixture-drive-video', name: 'practice.mp4', mimeType: 'video/mp4', appProperties: { source: 'i-growth-os' } });
      return route.fulfill({ status: 200, headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture', 'Access-Control-Expose-Headers': 'Location, Range' } });
    }
    if (request.headers()['content-range'].includes('*')) return route.fulfill({
      status: 200, headers: { 'x-fixture-upload-status': '308', 'Access-Control-Expose-Headers': 'x-fixture-upload-status' },
    });
    mediaRequests++;
    return route.fulfill({ json: { id: 'fixture-drive-video' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Ada');
  await page.getByLabel('One thing you want to grow toward').fill('Learn Zumba');
  await page.getByLabel('A small daily habit to help you get there').fill('Practice a step');
  await page.getByRole('button', { name: 'Meet your companion' }).click();
  await page.getByRole('button', { name: 'Start growing' }).click();
  await page.getByRole('button', { name: 'Learn', exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /Library/ }).click();
  await page.getByRole('button', { name: 'Save a video file to Google Drive' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save a video to Google Drive', exact: true });
  if (!configured) {
    await expect(dialog.getByText('Google Drive upload needs to be enabled', { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Connect Google Drive' })).toHaveCount(0);
    expect(mediaRequests).toBe(0); return;
  }
  await dialog.getByRole('button', { name: 'Connect Google Drive' }).click();
  await dialog.getByLabel('Choose your video file (up to 250 MB)').setInputFiles({ name: 'practice.mp4', mimeType: 'video/mp4', buffer: Buffer.from('my selected video') });
  await expect(dialog.getByRole('button', { name: 'Upload video to my Drive' })).toBeDisabled();
  expect(mediaRequests).toBe(0);
  await dialog.getByLabel('I own this video or have permission to store it').check();
  await dialog.getByRole('button', { name: 'Upload video to my Drive' }).click();
  await expect(dialog.getByRole('link', { name: 'Open saved video in Google Drive ↗' })).toHaveAttribute('href', 'https://drive.google.com/file/d/fixture-drive-video/view');
  await expect(dialog.getByRole('button', { name: 'Saved in Google Drive' })).toBeDisabled();
  expect(mediaRequests).toBe(1);
  expect(uploadedBodies).toEqual(['my selected video']);
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(storage).not.toContain('fixture-drive-token');
  await dialog.getByRole('button', { name: 'Disconnect and revoke Google access' }).click();
  await expect(dialog.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Open saved video in Google Drive ↗' })).toHaveCount(0);
});
