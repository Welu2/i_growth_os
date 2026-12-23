import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyCommand, initialState, type Action } from '../src/domain/model';
import { revisionBase, revisionTargets } from '../src/domain/courseRevision';
import { course, material } from './fixtures/research-course';
import { clearOwner, db, execute, getDocument, reconcile } from '../src/data/database';
import { readCourseRevision, saveCourseRevision } from '../src/data/courseRevisionDraft';
import worker, { type Env } from '../worker/index';
const cmd = (action: Action) => ({ id: crypto.randomUUID(), at: Date.now(), action });
function setup() {
  const c = course();
  let state = applyCommand(initialState(), cmd({ type: 'course.save', course: c }));
  state = applyCommand(state, cmd({ type: 'course.material', courseId: c.id, lessonId: c.modules[0].lessons[0].id, material: material() }));
  state = applyCommand(state, cmd({ type: 'exercise.reflect', id: c.modules[0].lessons[0].id, reflection: 'PRIVATE REFLECTION' }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: c.modules[0].lessons[0].id }));
  const saved = state.researchCourses[0], target = saved.modules[0].lessons[1];
  const action = { type: 'course.revise' as const, courseId: c.id, module: 0, base: revisionBase(saved, 0, state.exercises), lessons: [{ previousId: target.id, id: crypto.randomUUID(), title: 'Find a simple fork', objective: 'Use a simple board example to find two targets.' }] };
  return { state, saved, target, action };
}
beforeEach(async () => { await db.documents.clear(); await db.outbox.clear(); await db.sources.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('revises only unstarted lessons, preserves rewards/reflections, and replays safely', () => {
  const { state, action, target } = setup(), command = cmd(action);
  const next = applyCommand(state, command);
  expect(next.researchCourses[0].modules[0].lessons[0]).toEqual(state.researchCourses[0].modules[0].lessons[0]);
  expect(next.exercises).toEqual(state.exercises); expect(next.ledger).toEqual(state.ledger);
  expect(next.researchCourses[0].options).toEqual(state.researchCourses[0].options);
  expect(next.researchCourses[0].modules[0].lessons[1].id).not.toBe(target.id);
  expect(applyCommand(next, command)).toEqual(next);
  expect(() => applyCommand(next, cmd(action))).toThrow('changed');
  expect(() => applyCommand(next, cmd({ type: 'course.material', courseId: action.courseId, lessonId: target.id, material: material() }))).toThrow();
});
it('rejects protected targets, reused identities, stale sources and newly started lessons', () => {
  const { state, action, target } = setup();
  expect(() => applyCommand(state, cmd({ ...action, lessons: [{ ...action.lessons[0], previousId: state.exercises[0].id }] }))).toThrow('selected lesson order');
  expect(() => applyCommand(state, cmd({ ...action, lessons: [{ ...action.lessons[0], id: state.exercises[0].id }] }))).toThrow('already in use');
  for (const change of [
    { type: 'course.sources' as const, courseId: action.courseId, module: 0, urls: ['https://example.com/chess'] },
    { type: 'course.material' as const, courseId: action.courseId, lessonId: target.id, material: material() },
    { type: 'course.video' as const, courseId: action.courseId, lessonId: target.id, resource: { id: crypto.randomUUID(), title: 'Video', url: 'https://youtu.be/uiHImRyj8F4' } },
    { type: 'course.archive' as const, id: action.courseId },
  ]) expect(() => applyCommand(applyCommand(state, cmd(change)), cmd(action))).toThrow('changed');
});
it('keeps a conflicting offline revision pending without overwriting a lesson saved elsewhere', async () => {
  const { state, action, target } = setup();
  await db.documents.put({ owner: 'alice', state, revision: 1, lastSynced: null });
  const pending = cmd(action); await execute('alice', pending);
  const remote = applyCommand(state, cmd({ type: 'course.material', courseId: action.courseId, lessonId: target.id, material: material() }));
  await reconcile('alice', { owner: 'alice', state: remote, revision: 2, lastSynced: Date.now() }, []);
  expect((await getDocument('alice')).state.researchCourses).toEqual(remote.researchCourses);
  expect((await db.outbox.get(pending.id))?.error).toContain('changed');
});
it('retains private revision reviews across refresh but invalidates stale edits, expiry and logout', async () => {
  const entries = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => entries.get(k), setItem: (k: string, v: string) => entries.set(k, v), removeItem: (k: string) => entries.delete(k) });
  const { state, action, target } = setup();
  const draft = { courseId: action.courseId, module: 0, base: action.base, feedback: 'Make this easier', summary: 'Simpler practice', lessons: [{ id: target.id, title: 'Simple forks', objective: 'Try one simple example' }] };
  saveCourseRevision('alice', draft);
  expect(readCourseRevision('alice', state.researchCourses, state.exercises)?.feedback).toBe(draft.feedback);
  expect(readCourseRevision('bob', state.researchCourses, state.exercises)).toBeUndefined();
  const next = applyCommand(state, cmd(action));
  expect(readCourseRevision('alice', next.researchCourses, next.exercises)).toBeUndefined();
  saveCourseRevision('alice', draft); await clearOwner('alice'); expect(entries.size).toBe(0);
  vi.useFakeTimers(); saveCourseRevision('alice', draft); vi.advanceTimersByTime(86400001);
  expect(readCourseRevision('alice', state.researchCourses, state.exercises)).toBeUndefined();
});
function backend({ owned = true, invalid = false, quota = true } = {}) {
  const { state, action, target } = setup(), user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const env: Env = { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', GEMINI_API_KEY: crypto.randomUUID(), GEMINI_MODEL: 'fixture', ALLOWED_ORIGIN: 'https://growth.example' };
  const input = { courseId: action.courseId, module: 0, base: action.base, feedback: 'Make this easier with examples' };
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const address = String(url);
    if (address.endsWith('/auth/v1/user')) return Response.json({ id: user });
    if (address.includes('growth_documents?')) { expect(address).toContain(`owner_id=eq.${user}&`); return Response.json(owned ? [{ state }] : []); }
    if (address.includes('reserve_growth_budget')) return Response.json(quota);
    if (address.includes('claim_growth_ai_slot')) return Response.json(true);
    if (address.includes('release_growth_ai_slot')) return Response.json(null);
    expect(address).toContain('generativelanguage.googleapis.com'); expect(String(init?.body)).not.toContain('PRIVATE REFLECTION');
    const context = JSON.parse(JSON.parse(String(init?.body)).contents[0].parts[0].text);
    expect(context.feedback).toBe(input.feedback); expect(context.targets.map((l: {id: string}) => l.id)).toEqual([target.id]);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ summary: 'Simpler examples', lessons: [{ id: invalid ? crypto.randomUUID() : target.id, title: 'Simple forks', objective: 'Use an everyday example to find a fork' }] }) }] } }] });
  });
  vi.stubGlobal('fetch', fetcher);
  const request = (body: unknown = input, token = 'Bearer fixture') => new Request('https://api.example/learning/revise', { method: 'POST', headers: { Authorization: token, Origin: env.ALLOWED_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { state, input, request, env, fetcher };
}
it('authorizes revisions and checks stale context before spending any AI allowance', async () => {
  const f = backend({ owned: false });
  expect((await worker.fetch(f.request(f.input, ''), f.env)).status).toBe(401); expect(f.fetcher).not.toHaveBeenCalled();
  expect((await worker.fetch(f.request(), f.env)).status).toBe(404);
  const owned = backend();
  expect((await worker.fetch(owned.request({ ...owned.input, base: 'stale' }), owned.env)).status).toBe(409);
  expect(owned.fetcher.mock.calls.some(([u]) => String(u).includes('reserve_growth_budget'))).toBe(false);
});
it('uses one request, caches validated revisions, rechecks ownership, and never writes progress', async () => {
  const f = backend();
  expect((await worker.fetch(f.request(), f.env)).status).toBe(200);
  expect((await worker.fetch(f.request(), f.env)).status).toBe(200);
  expect(f.fetcher.mock.calls.filter(([u]) => String(u).includes('generativelanguage'))).toHaveLength(1);
  expect(f.fetcher.mock.calls.some(([u]) => String(u).includes('commit_growth_document'))).toBe(false);
  f.state.researchCourses = [];
  expect((await worker.fetch(f.request(), f.env)).status).toBe(404);
});
it('rejects invented lesson IDs and exhausted quotas without changing the course', async () => {
  const f = backend({ invalid: true }); expect((await worker.fetch(f.request(), f.env)).status).toBe(502);
  const limited = backend({ quota: false }); expect((await worker.fetch(limited.request(), limited.env)).status).toBe(429);
  expect(limited.fetcher.mock.calls.some(([u]) => String(u).includes('generativelanguage'))).toBe(false);
  expect(revisionTargets(limited.state.researchCourses[0], 0, limited.state.exercises)).toHaveLength(1);
});
