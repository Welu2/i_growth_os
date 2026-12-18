import { z } from 'zod';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const MAX_VIDEO_BYTES = 250 * 1024 * 1024;
export const driveClientId = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID as string | undefined;
type Grant = { access_token?: string; expires_in?: number; scope?: string; error?: string };
type OAuth = {
  initTokenClient: (config: { client_id: string; scope: string; include_granted_scopes: boolean; callback: (grant: Grant) => void; error_callback: () => void }) => { requestAccessToken: (options: { prompt: string }) => void };
  revoke: (token: string, callback: (result: { successful: boolean }) => void) => void;
};
declare global { interface Window { google?: { accounts: { oauth2: OAuth } } } }
let loading: Promise<OAuth> | undefined;
/** Loaded only when a user opens the optional Drive panel. No credentials are persisted. */
export function loadDriveAuthorization(): Promise<OAuth> {
  if (window.google?.accounts.oauth2) return Promise.resolve(window.google.accounts.oauth2);
  if (loading) return loading;
  loading = new Promise<OAuth>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { clearTimeout(timer); script.remove(); reject(new Error('Google connection could not load. Check your connection and try again.')); };
    const timer = setTimeout(fail, 15000);
    script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
    script.onload = () => { clearTimeout(timer); const oauth = window.google?.accounts.oauth2; if (oauth) resolve(oauth); else fail(); };
    script.onerror = fail; document.head.append(script);
  }).catch((error) => { loading = undefined; throw error; });
  return loading;
}
/** Call synchronously from the Connect button so browsers permit the Google popup. */
export function authorizeDrive(oauth: OAuth, signal: AbortSignal): Promise<{ token: string; expiresAt: number }> {
  if (!driveClientId) return Promise.reject(new Error('Google Drive is not configured for this app.'));
  return new Promise((resolve, reject) => {
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); };
    let ended = false;
    const abort = () => { ended = true; finish(); reject(new Error('Google connection cancelled.')); };
    const timer = setTimeout(abort, 120000);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    try {
      const client = oauth.initTokenClient({ client_id: driveClientId, scope: DRIVE_SCOPE, include_granted_scopes: false,
        callback: (grant) => {
          if (ended || signal.aborted) return;
          ended = true; finish();
          if (grant.error || !grant.access_token || !grant.scope?.split(' ').includes(DRIVE_SCOPE) || !Number.isFinite(Number(grant.expires_in)) || Number(grant.expires_in) <= 0) { reject(new Error('Google Drive permission was not granted.')); return; }
          resolve({ token: grant.access_token, expiresAt: Date.now() + Number(grant.expires_in) * 1000 - 60000 });
        }, error_callback: () => { if (!ended) { ended = true; finish(); reject(new Error('Google sign-in closed or the popup was blocked. Try Connect again.')); } },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch { abort(); }
  });
}
export function validateVideoFile(file: File) {
  if (!file.size || file.size > MAX_VIDEO_BYTES) throw new Error('Choose a non-empty video up to 250 MB.');
  if (!/^video\/[a-z0-9.+-]+$/i.test(file.type)) throw new Error('Choose a video file recognized by your browser, such as MP4 or WebM.');
}
export type DriveUpload = { file: File; id?: string; uri?: string };
const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{5,200}$/);
const fileSchema = z.object({ id: idSchema });
function safeSession(value: string | null): string {
  if (!value) throw new Error('Drive did not provide an upload session.');
  const url = new URL(value);
  if (url.origin !== 'https://www.googleapis.com' || url.pathname !== '/upload/drive/v3/files' || url.username || url.password || url.hash) throw new Error('Unexpected Drive upload destination.');
  return url.href;
}
function driveError(status: number): Error {
  return new Error(status === 401 ? 'Google access expired. Close this panel and reconnect; check Drive before uploading again.' : status === 403 || status === 429 ? 'Drive refused the upload. Check storage, account permissions and quota, then retry.' : 'Drive could not finish. Keep this panel open and retry to resume.');
}
/** User-triggered retries reuse one preallocated file ID and query the same session. */
export async function uploadDriveVideo(upload: DriveUpload, token: string, signal: AbortSignal, progress: (bytes: number) => void): Promise<string> {
  validateVideoFile(upload.file);
  const { file } = upload;
  const call = (url: string, init: RequestInit = {}) => fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]), redirect: 'error', cache: 'no-store' });
  if (!upload.id) {
    const result = await call('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files');
    if (!result.ok) throw driveError(result.status);
    upload.id = z.object({ ids: z.array(idSchema).length(1) }).parse(await result.json()).ids[0];
  }
  const expectedId = upload.id;
  const complete = async (response: Response) => {
    const saved = fileSchema.parse(await response.json());
    if (saved.id !== expectedId) throw new Error('Drive returned an unexpected file identity. Check your Drive.');
    progress(file.size); return `https://drive.google.com/file/d/${saved.id}/view`;
  };
  // Detect a completed upload whose success response was lost, without creating another file.
  const existing = await call(`https://www.googleapis.com/drive/v3/files/${expectedId}?fields=id`);
  if (existing.ok) return complete(existing);
  if (existing.status !== 404) throw driveError(existing.status);
  if (!upload.uri) {
    const result = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': file.type, 'X-Upload-Content-Length': String(file.size) }, body: JSON.stringify({ id: expectedId, name: file.name.slice(0, 200), mimeType: file.type, appProperties: { source: 'i-growth-os' } }) });
    if (!result.ok) throw driveError(result.status);
    upload.uri = safeSession(result.headers.get('Location'));
  }
  const uri = safeSession(upload.uri);
  let response = await call(uri, { method: 'PUT', headers: { 'Content-Range': `bytes */${file.size}` }, body: new Blob([]) });
  let offset = 0;
  for (;;) {
    if (response.ok) return complete(response);
    if (response.status !== 308) { if (response.status === 404 || response.status === 410) upload.uri = undefined; throw driveError(response.status); }
    const range = response.headers.get('Range');
    const next = range ? /^bytes=0-(\d+)$/.exec(range) : null;
    if (range && !next) throw new Error('Invalid Drive upload position.');
    const received = next ? Number(next[1]) + 1 : 0;
    if (received < offset || received >= file.size) throw new Error('Drive returned an invalid upload position.');
    offset = received; progress(offset);
    const end = Math.min(file.size, offset + 8 * 1024 * 1024);
    response = await call(uri, { method: 'PUT', headers: { 'Content-Type': file.type, 'Content-Range': `bytes ${offset}-${end - 1}/${file.size}` }, body: file.slice(offset, end) });
    if (response.status === 308 && response.headers.get('Range') === range) throw new Error('Drive upload made no progress. Retry to resume.');
  }
}
