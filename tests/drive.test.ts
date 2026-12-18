import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRIVE_SCOPE, MAX_VIDEO_BYTES, uploadDriveVideo, validateVideoFile, type DriveUpload } from '../src/services/drive';
const session = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=fixture';
const id = 'owned-file-123';
const file = () => new File(['video-content'], 'my-practice.mp4', { type: 'video/mp4' });
const incomplete = (range?: string) => new Response(null, { status: 308, headers: range ? { Range: range } : {} });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe('optional personal Drive video upload', () => {
  it('bounds media inputs before making provider requests', () => {
    expect(() => validateVideoFile(new File([], 'empty.mp4', { type: 'video/mp4' }))).toThrow();
    expect(() => validateVideoFile(new File(['text'], 'fake.mp4', { type: 'text/plain' }))).toThrow();
    expect(() => validateVideoFile({ size: MAX_VIDEO_BYTES + 1, type: 'video/mp4' } as File)).toThrow();
  });
  it('uploads only the selected file, with a fixed ID and without sharing permissions', async () => {
    const upload: DriveUpload = { file: file() };
    const responses = [Response.json({ ids: [id] }), new Response(null, { status: 404 }), new Response(null, { status: 200, headers: { Location: session } }), incomplete(), Response.json({ id })];
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => { expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer private-user-grant'); return responses.shift()!; });
    vi.stubGlobal('fetch', fetcher);
    const progress = vi.fn();
    expect(await uploadDriveVideo(upload, 'private-user-grant', new AbortController().signal, progress)).toBe(`https://drive.google.com/file/d/${id}/view`);
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(JSON.parse(fetcher.mock.calls[2][1]!.body as string)).toEqual({ id, name: 'my-practice.mp4', mimeType: 'video/mp4', appProperties: { source: 'i-growth-os' } });
    expect(await (fetcher.mock.calls[4][1]!.body as Blob).text()).toBe('video-content');
    expect(progress).toHaveBeenLastCalledWith(file().size);
  });
  it('reuses the same session and resumes at acknowledged bytes after a network failure', async () => {
    const upload: DriveUpload = { file: file(), id, uri: session };
    const responses = [new Response(null, { status: 404 }), incomplete('bytes=0-4')];
    const fetcher = vi.fn(async () => { const response = responses.shift(); if (response) return response; throw new Error('Connection lost'); });
    vi.stubGlobal('fetch', fetcher);
    await expect(uploadDriveVideo(upload, 'token', new AbortController().signal, vi.fn())).rejects.toThrow();
    const retry = vi.fn(async (_url: string, _init?: RequestInit) => [new Response(null, { status: 404 }), incomplete('bytes=0-4'), Response.json({ id })][retry.mock.calls.length - 1]);
    vi.stubGlobal('fetch', retry);
    await uploadDriveVideo(upload, 'token', new AbortController().signal, vi.fn());
    expect(retry.mock.calls[2][0]).toBe(session);
    expect(new Headers(retry.mock.calls[2][1]?.headers).get('Content-Range')).toBe(`bytes 5-${file().size - 1}/${file().size}`);
    expect(retry.mock.calls.some(([url]) => url.includes('generateIds'))).toBe(false);
  });
  it('recovers a lost success response without uploading a duplicate', async () => {
    const fetcher = vi.fn(async () => Response.json({ id })); vi.stubGlobal('fetch', fetcher);
    expect(await uploadDriveVideo({ file: file(), id, uri: session }, 'token', new AbortController().signal, vi.fn())).toContain(id);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects foreign upload destinations before sending a grant or bytes there', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 404 })); vi.stubGlobal('fetch', fetcher);
    await expect(uploadDriveVideo({ file: file(), id, uri: 'https://attacker.example/upload' }, 'secret', new AbortController().signal, vi.fn())).rejects.toThrow('destination');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('fails closed on denied authorization and never retries provider errors automatically', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 403 })); vi.stubGlobal('fetch', fetcher);
    await expect(uploadDriveVideo({ file: file() }, 'token', new AbortController().signal, vi.fn())).rejects.toThrow('permissions');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('requests only drive.file and rejects a denied or late OAuth result', async () => {
    vi.stubEnv('VITE_GOOGLE_DRIVE_CLIENT_ID', 'fixture.apps.googleusercontent.com'); vi.resetModules();
    const { authorizeDrive } = await import('../src/services/drive');
    let callback: (grant: { access_token: string; expires_in: number; scope: string }) => void = () => {};
    const oauth = { initTokenClient: vi.fn((config) => { expect(config.scope).toBe(DRIVE_SCOPE); expect(config.include_granted_scopes).toBe(false); callback = config.callback; return { requestAccessToken: vi.fn() }; }), revoke: vi.fn() };
    const denied = authorizeDrive(oauth, new AbortController().signal);
    callback({ access_token: 'token', expires_in: 3600, scope: 'unrelated' });
    await expect(denied).rejects.toThrow('not granted');
    const controller = new AbortController(); const cancelled = authorizeDrive(oauth, controller.signal); controller.abort();
    callback({ access_token: 'late-token', expires_in: 3600, scope: DRIVE_SCOPE });
    await expect(cancelled).rejects.toThrow('cancelled');
  });
});
