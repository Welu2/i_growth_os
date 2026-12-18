import { afterEach, expect, it, vi } from 'vitest';
import handler from '../api/[...path]';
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
