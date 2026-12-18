import { afterEach, expect, it, vi } from 'vitest';
import handler from '../api/[...path]';
import discover from '../api/learning/discover';
import plan from '../api/learning/plan';
import ask from '../api/learning/ask';
import search from '../api/youtube/search';
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function configure() {
  vi.stubEnv('SUPABASE_URL', 'https://test.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_fixture');
  vi.stubEnv('ALLOWED_ORIGIN', 'https://growth.example');
}
it('routes same-domain API health without exposing credentials', async () => {
  configure();
  const response = await handler.fetch(new Request('https://growth.example/api/health'));
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).toContain('"protocol":7'); expect(text).not.toContain('sb_secret');
});
it('preserves request bodies and rejects unauthenticated or foreign-origin writes', async () => {
  configure(); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  for (const [origin, status] of [['https://growth.example', 401], ['https://foreign.example', 403]] as const) {
    const response = await handler.fetch(new Request('https://growth.example/api/sync', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ protocol: 7, commands: [] }) }));
    expect(response.status).toBe(status);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it('forwards an authenticated JSON body to the shared backend', async () => {
  configure();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })));
  const response = await handler.fetch(new Request('https://growth.example/api/sync', { method: 'POST', headers: { Origin: 'https://growth.example', Authorization: 'Bearer fixture', 'Content-Type': 'application/json' }, body: JSON.stringify({ protocol: 5, commands: [] }) }));
  expect(response.status).toBe(426);
});

it.each([
  ['learning/discover', discover], ['learning/plan', plan],
  ['learning/ask', ask], ['youtube/search', search],
])('exposes /api/%s through its own deployment entry with auth, CORS and input checks', async (path, entry) => {
  configure();
  const fetcher = vi.fn(async () => Response.json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));
  vi.stubGlobal('fetch', fetcher);
  for (const [origin, token, status] of [
    ['https://growth.example', '', 401],
    ['https://foreign.example', 'Bearer fixture', 403],
    ['https://growth.example', 'Bearer fixture', 400],
  ] as const) {
    const response = await entry.fetch(new Request(`https://growth.example/api/${path}`, {
      method: 'POST', headers: { Origin: origin, Authorization: token, 'Content-Type': 'application/json' }, body: '{}',
    }));
    expect(response.status).toBe(status);
    expect(await response.json()).toHaveProperty('error');
  }
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('runs video discovery through the nested deployment entry', async () => {
  configure(); vi.stubEnv('YOUTUBE_API_KEY', 'fixture-youtube-key');
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
    const url = new URL(input); calls.push(url.pathname);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    if (url.pathname === '/rest/v1/rpc/reserve_growth_budget') return Response.json(true);
    if (url.hostname === 'www.googleapis.com' && url.pathname === '/youtube/v3/search') {
      expect(url.searchParams.get('q')).toContain('Zumba');
      return Response.json({ items: [] });
    }
    throw new Error('Unexpected provider request');
  }));
  const response = await discover.fetch(new Request('https://growth.example/api/learning/discover', {
    method: 'POST', headers: { Origin: 'https://growth.example', Authorization: 'Bearer fixture', 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal: 'Learn Zumba', minutes: 20, days: 7, level: 'beginner', language: 'English', warmup: 0, cooldown: 0 }),
  }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ evidence: [], checkedAt: expect.any(Number) });
  expect(calls).toEqual(['/auth/v1/user', '/rest/v1/rpc/reserve_growth_budget', '/youtube/v3/search']);
});
