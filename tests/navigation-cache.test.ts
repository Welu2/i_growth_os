import { afterEach, expect, it, vi } from 'vitest';
import { homeNavigation, navigationHash, parseNavigation } from '../src/app/useNavigation';
import { cachedVideoSearch, clearVideoSearch, lastVideoSearch, saveVideoSearch, SEARCH_CACHE_TTL } from '../src/data/searchCache';
import { readCourseDraft, saveCourseDraft, clearCourseDraft } from '../src/data/courseDraft';
import { course, material, options, outline } from './fixtures/research-course';
import { readLessonDraft, saveLessonDraft, pruneLessonDrafts } from '../src/data/lessonDraft';
import { RequestCache } from '../worker/requestCache';
import { geminiQuotaFeedback } from '../worker/quotaFeedback';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('round-trips nested navigation and ignores auth/invalid fragments', () => {
  const route = { ...homeNavigation, tab: 'learn' as const, learn: 'practice' as const, course: crypto.randomUUID(), step: `${crypto.randomUUID()}:reading` };
  expect(parseNavigation(navigationHash(route))).toMatchObject(route);
  expect(parseNavigation('#progress?view=activity').progress).toBe('activity');
  expect(parseNavigation('#learn?view=library').learn).toBe('library');
  expect(parseNavigation('#learn?create=1').create).toBe(true);
  expect(parseNavigation('#access_token=private')).toEqual(homeNavigation);
  expect(parseNavigation('#learn?view=practice&course=bad&step=<script>')).toMatchObject({ course: undefined, step: undefined });
});
it('keeps searches owner-scoped, bounded, normalized and expired without prolonging reused results', () => {
  const owner = crypto.randomUUID(); vi.useFakeTimers();
  saveVideoSearch(owner, '  Learn Chess ', '', { evidence: [], nextPageToken: 'two' }, { evidence: [], nextPageToken: 'two' });
  const cached = cachedVideoSearch(owner, 'learn  chess');
  expect(cached?.nextPageToken).toBe('two'); expect(cachedVideoSearch('other', 'learn chess')).toBeUndefined();
  expect(cachedVideoSearch(owner, 'learn chess', 'two')).toBeUndefined();
  vi.advanceTimersByTime(1000);
  saveVideoSearch(owner, 'learn chess', '', cached!, cached!, cached!.at);
  expect(lastVideoSearch(owner)?.at).toBe(cached!.at);
  vi.advanceTimersByTime(SEARCH_CACHE_TTL); expect(lastVideoSearch(owner)).toBeUndefined();
  for (let i = 0; i < 20; i++) saveVideoSearch(owner, `query ${i}`, '', { evidence: [] }, { evidence: [] });
  expect(cachedVideoSearch(owner, 'query 0')).toBeUndefined();
  clearVideoSearch(owner); expect(lastVideoSearch(owner)).toBeUndefined();
});
it('restores reviewed outline drafts through storage and clears private data on request', () => {
  const entries = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => entries.get(k), setItem: (k: string, v: string) => entries.set(k, v), removeItem: (k: string) => entries.delete(k) });
  const owner = crypto.randomUUID(), draft = course();
  saveCourseDraft(owner, { options, parts: [outline], model: 'fixture', draft });
  expect(readCourseDraft(owner)?.draft?.id).toBe(draft.id);
  expect(readCourseDraft('another')).toBeUndefined();
  clearCourseDraft(owner); expect(readCourseDraft(owner)).toBeUndefined(); expect(entries.size).toBe(0);
});
it('coalesces duplicate work, expires successes and never caches failures', async () => {
  vi.useFakeTimers(); const cache = new RequestCache<{ count: number }>(1000, 2);
  let resolve!: (result: { count: number }) => void;
  const load = vi.fn(() => new Promise<{ count: number }>((done) => { resolve = done; }));
  const first = cache.get('key', load), second = cache.get('key', load); resolve({ count: 1 });
  expect(await first).toEqual(await second); expect(load).toHaveBeenCalledTimes(1);
  const copy = await cache.get('key', load); copy.count = 9; expect((await cache.get('key', load)).count).toBe(1);
  vi.advanceTimersByTime(1001);
  expect(await cache.get('key', async () => ({ count: 2 }))).toEqual({ count: 2 });
  await expect(cache.get('bad', async () => { throw Error('failure'); })).rejects.toThrow('failure');
  expect(await cache.get('bad', async () => ({ count: 3 }))).toEqual({ count: 3 });
});
it('keeps lesson drafts private and removes saved, deleted or changed-source drafts', () => {
  const entries = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => entries.get(k), setItem: (k: string, v: string) => entries.set(k, v), removeItem: (k: string) => entries.delete(k) });
  const c = course(), lesson = c.modules[0].lessons[0];
  saveLessonDraft('alice', c, lesson.id, material());
  expect(readLessonDraft('alice', c, lesson.id)).toEqual(material());
  expect(readLessonDraft('bob', c, lesson.id)).toBeUndefined();
  const edited = structuredClone(c); edited.modules[0].readingUrls = ['https://example.com/chess'];
  expect(readLessonDraft('alice', edited, lesson.id)).toBeUndefined();
  pruneLessonDrafts('alice', [edited]); expect(entries.size).toBe(0);
  saveLessonDraft('alice', c, lesson.id, material());
  lesson.material = material(); pruneLessonDrafts('alice', [c]); expect(entries.size).toBe(0);
  delete lesson.material;
  saveLessonDraft('alice', c, lesson.id, material());
  pruneLessonDrafts('alice', []); expect(entries.size).toBe(0);
});
it('distinguishes Gemini daily, zero and rate quotas without returning private diagnostics', () => {
  const raw = { error: { message: 'SECRET project ID', details: [{ violations: [{ quotaId: 'RequestsPerDay', quotaValue: '20' }] }] } };
  expect(geminiQuotaFeedback(raw).message).toContain('daily allowance');
  expect(geminiQuotaFeedback(raw).message).not.toContain('SECRET');
  raw.error.details[0].violations[0].quotaValue = '0';
  expect(geminiQuotaFeedback(raw).message).toContain('no quota');
  expect(geminiQuotaFeedback({ error: { details: [{ retryDelay: '12.5s' }] } }).retrySeconds).toBe(13);
  expect(geminiQuotaFeedback(null).retrySeconds).toBe(60);
});
