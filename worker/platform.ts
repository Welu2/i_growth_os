import { z } from 'zod';
import { adminHeaders } from './supabase.js';

export interface Env {
  SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string; ALLOWED_ORIGIN: string;
  GEMINI_API_KEY?: string; GEMINI_MODEL?: string; YOUTUBE_API_KEY?: string;
  AI_USER_DAILY_LIMIT?: string; AI_GLOBAL_DAILY_LIMIT?: string;
}
export class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export async function boundedJson(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new HttpError(415, 'Send JSON.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'Request body is required.');
  let bytes = 0; const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    bytes += value.byteLength;
    if (bytes > 1_000_000) { await reader.cancel(); throw new HttpError(413, 'Request is too large.'); }
    chunks.push(value);
  }
  const data = new Uint8Array(bytes); let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(data)); } catch { throw new HttpError(400, 'Invalid JSON.'); }
}
export async function supabase(env: Env, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}${path}`, { method, headers: adminHeaders(env.SUPABASE_SERVICE_ROLE_KEY), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000), redirect: 'manual' });
  } catch { throw new HttpError(503, 'Account storage could not be reached. Your local changes are safe. Retry Sync now when connected.'); }
  if (!response.ok) throw new HttpError(503, 'Account storage is temporarily unavailable. Your local changes are safe.');
  if (response.status === 204) return null;
  return response.json();
}
export async function authenticate(request: Request, env: Env): Promise<string> {
  const token = request.headers.get('authorization');
  if (!token?.startsWith('Bearer ') || token.length > 8192) throw new HttpError(401, 'Sign in to continue.');
  let response: Response;
  try {
    response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: token }, signal: AbortSignal.timeout(10_000), redirect: 'manual' });
  } catch { throw new HttpError(503, 'Sign-in verification could not be reached. Try again when connected; your local changes are safe.'); }
  if (response.status === 401 || response.status === 403) throw new HttpError(401, 'Your session expired. Sign in again; local changes are retained.');
  if (!response.ok) throw new HttpError(503, 'Sign-in verification is temporarily unavailable. Try again shortly; your local changes are safe.');
  return z.object({ id: z.string().uuid() }).parse(await response.json()).id;
}
export async function reserve(env: Env, user: string, kind: string, userLimit: number, globalLimit: number) {
  const permitted = await supabase(env, '/rest/v1/rpc/reserve_growth_budget', 'POST', { p_user: user, p_kind: kind, p_user_limit: userLimit, p_global_limit: globalLimit });
  if (permitted !== true) throw new HttpError(429, kind === 'youtube'
    ? 'The app’s daily video-search limit has been reached. Reuse recent results or your library until tomorrow.'
    : kind === 'ai' ? 'The app’s daily AI allowance has been reached. Saved courses still work; try again tomorrow.'
      : 'The app’s daily request limit has been reached. Your saved learning is still available.');
}
export const positiveLimit = (value: string | undefined, fallback: number, max: number) => {
  const n = Number(value ?? fallback); return Number.isInteger(n) && n > 0 && n <= max ? n : fallback;
};
