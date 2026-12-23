import { afterEach, expect, it, vi } from 'vitest';
import worker, { type Env } from '../worker/index';
import { applyCommand, initialState } from '../src/domain/model';
import { course, material, options, outline } from './fixtures/research-course';
const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const env: Env = { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', GEMINI_API_KEY: 'fixture', GEMINI_MODEL: 'fixture', ALLOWED_ORIGIN: 'https://growth.example' };
const req = (path: string, body: unknown, token = 'Bearer fixture') => new Request(`https://api.example/learning/${path}`, { method: 'POST', headers: { Authorization: token, Origin: env.ALLOWED_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function fixture({ owned = true, accessible = true, quota = true, invalid = false, providerStatus = 200, formats = options.formats } = {}) {
  env.GEMINI_API_KEY = crypto.randomUUID();
  const c = course(); c.options.formats = formats;
  const state = applyCommand(initialState(), { id: crypto.randomUUID(), at: Date.now(), action: { type: 'course.save', course: c } });
  state.resources.push({ id: crypto.randomUUID(), title: 'Private resource', url: 'https://www.youtube.com/watch?v=uiHImRyj8F4', notes: 'PRIVATE DO NOT SEND', revision: 0, deleted: false, collection: '' });
  const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: user });
    if (url.includes('growth_documents?')) { expect(url).toContain(`owner_id=eq.${user}&`); return Response.json(owned ? [{ state }] : []); }
    if (url.includes('reserve_growth_budget')) return Response.json(quota);
    if (url.includes('claim_growth_ai_slot')) return Response.json(true);
    if (url.includes('release_growth_ai_slot')) return Response.json(null);
    if (!url.startsWith('https://generativelanguage.googleapis.com/')) throw new Error('Unexpected outbound request');
    expect(init?.redirect).toBe('manual'); expect(String(init?.body)).not.toContain('PRIVATE DO NOT SEND');
    if (providerStatus !== 200) return Response.json({ error: 'SECRET PROVIDER DETAILS' }, { status: providerStatus });
    const body = JSON.parse(String(init?.body));
    const count = body.tools || body.generationConfig.responseSchema.properties.sections ? 2 : JSON.parse(body.contents[0].parts[0].text).schedule.lessonCount;
    let output: unknown = { title: outline.title, moduleTitle: outline.modules[0].title, readingUrls: outline.modules[0].readingUrls, lessons: Array.from({ length: count }, (_, i) => outline.modules[0].lessons[i % 2]) };
    if (body.tools) return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Source web-1 describes the knight move: two squares along a file and one along a rank, or vice versa. Knights can jump intervening pieces.' }] }, urlContextMetadata: { urlMetadata: [{ retrievedUrl: material().sources[0].url.toLowerCase(), urlRetrievalStatus: accessible ? 'URL_RETRIEVAL_STATUS_SUCCESS' : 'URL_RETRIEVAL_STATUS_ERROR' }] } }] });
    if (body.generationConfig.responseSchema.properties.sections) {
      const { sources: _, researchedAt: __, model: ___, ...authored } = material();
      if (invalid) authored.sections[0].sourceIds = ['web-99'];
      output = authored;
    }
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(output) }] } }] });
  });
  vi.stubGlobal('fetch', fetcher);
  return { c, fetcher, input: { courseId: c.id, lessonId: c.modules[0].lessons[0].id } };
}
afterEach(() => vi.unstubAllGlobals());
it('creates a topic-only outline and rejects 91 days before AI', async () => {
  const f = fixture();
  expect((await worker.fetch(req('course', { options }), env)).status).toBe(200);
  expect((await worker.fetch(req('course', { options: { ...options, days: 91 } }), env)).status).toBe(400);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
});
it('checks authentication and course ownership before research', async () => {
  const f = fixture({ owned: false });
  expect((await worker.fetch(req('material', f.input, ''), env)).status).toBe(401); expect(f.fetcher).not.toHaveBeenCalled();
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(404);
  expect(f.fetcher.mock.calls.some(([u]) => String(u).includes('generativelanguage'))).toBe(false);
});
it('authors cited explanations, example and quiz from retrieved pages without video inputs or private notes', async () => {
  const f = fixture(); const response = await worker.fetch(req('material', f.input), env);
  expect(response.status).toBe(200); const body = await response.json() as { material: ReturnType<typeof material> };
  expect(body.material.sources).toHaveLength(1); expect(body.material.sources[0].url).toBe(material().sources[0].url.toLowerCase()); expect(body.material.sources[0].retrieved).toBe(true);
  expect(body.material.example.steps).toHaveLength(2); expect(body.material.quiz).toHaveLength(1);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(2);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('release_growth_ai_slot'))).toHaveLength(2);
  expect(f.fetcher.mock.calls.some(([u]) => String(u).includes('youtube'))).toBe(false);
});
it('rejects inaccessible results, invalid citations and exhausted budget without saving any state', async () => {
  const inaccessible = fixture({ accessible: false });
  expect((await worker.fetch(req('material', inaccessible.input), env)).status).toBe(502);
  expect(inaccessible.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
  const invalid = fixture({ invalid: true }); expect((await worker.fetch(req('material', invalid.input), env)).status).toBe(502);
  const quota = fixture({ quota: false }); expect((await worker.fetch(req('material', quota.input), env)).status).toBe(429);
  expect(quota.fetcher.mock.calls.some(([u]) => String(u).includes('generativelanguage'))).toBe(false);
  expect(quota.fetcher.mock.calls.some(([u]) => String(u).includes('commit_growth_document'))).toBe(false);
});
it('explains unsupported research tools and keeps provider diagnostics private', async () => {
  const f = fixture({ providerStatus: 400 }); const response = await worker.fetch(req('material', f.input), env);
  expect(response.status).toBe(503); const text = await response.text(); expect(text).toContain('URL Context'); expect(text).not.toContain('SECRET');
  expect(String(f.fetcher.mock.calls.at(-1)?.[0])).toContain('release_growth_ai_slot');
});

it('plans all 90 days in bounded modules and rejects out-of-order steps', async () => {
  const f = fixture(), previousModules: string[] = []; let lessons = 0;
  for (let part = 0; part < 6; part++) {
    const response = await worker.fetch(req('course', { options: { ...options, days: 90 }, part, previousModules }), env);
    expect(response.status).toBe(200);
    const body = await response.json() as { part: number; totalParts: number; outline: typeof outline };
    expect(body.part).toBe(part); expect(body.totalParts).toBe(6); expect(body.outline.modules[0].lessons).toHaveLength(15);
    previousModules.push(body.outline.modules[0].title); lessons += body.outline.modules[0].lessons.length;
  }
  expect(lessons).toBe(90);
  expect((await worker.fetch(req('course', { options: { ...options, days: 90 }, part: 2, previousModules: [] }), env)).status).toBe(400);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(6);
});
it('reuses successful research when the writing step must be retried', async () => {
  const f = fixture(), original = f.fetcher.getMockImplementation()!; let reservations = 0;
  f.fetcher.mockImplementation(async (url, init) => String(url).includes('reserve_growth_budget') && ++reservations === 2 ? Response.json(false) : original(url, init));
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(429);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
  expect(f.fetcher.mock.calls.some(([u]) => String(u).includes('commit_growth_document'))).toBe(false);
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(200);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(2);
  // A returned draft can be opened again without another generation; ownership is still checked.
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(200);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(2);
  f.fetcher.mockImplementation(async (url, init) => String(url).includes('growth_documents?') ? Response.json([]) : original(url, init));
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(404);
});

it('reuses a validated outline and avoids spending allowance on rapid quota retries', async () => {
  const f = fixture();
  expect((await worker.fetch(req('course', { options }), env)).status).toBe(200);
  expect((await worker.fetch(req('course', { options }), env)).status).toBe(200);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
  const limited = fixture({ providerStatus: 429 });
  expect((await worker.fetch(req('course', { options }), env)).status).toBe(429);
  const retry = await worker.fetch(req('course', { options }), env);
  expect(retry.status).toBe(429); expect(await retry.text()).toContain('Gemini');
  expect(limited.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
  expect(limited.fetcher.mock.calls.filter(([u]) => String(u).includes('reserve_growth_budget'))).toHaveLength(1);
});

it('passes selected formats to planning and rejects web authoring for video-only courses before any AI call', async () => {
  const f = fixture({ formats: ['video'] });
  expect((await worker.fetch(req('course', { options: { ...options, formats: ['video'] } }), env)).status).toBe(200);
  const providerCalls = f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'));
  const context = JSON.parse(JSON.parse(String(providerCalls[0][1]?.body)).contents[0].parts[0].text);
  expect(context.options.formats).toEqual(['video']);
  expect((await worker.fetch(req('material', f.input), env)).status).toBe(400);
  expect((await worker.fetch(req('course', { options: { ...options, formats: [] } }), env)).status).toBe(400);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
});
