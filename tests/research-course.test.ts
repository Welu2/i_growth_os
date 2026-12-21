import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { applyCommand, initialState, persistedStateSchema, type Action } from '../src/domain/model';
import { courseOptions, materialSchema, prepareResearchCourse, publicWebUrl } from '../src/domain/researchCourse';
import { course, material, options, outline } from './fixtures/research-course';
import { db, execute, getDocument, clearOwner, GrowthDatabase } from '../src/data/database';
import { zumbaStarter } from '../src/domain/zumbaStarter';
const cmd = (action: Action) => ({ id: crypto.randomUUID(), at: Date.now(), action });
beforeEach(async () => { await db.documents.clear(); await db.outbox.clear(); await db.sources.clear(); });
it('accepts a 90-day outline without needing any videos and rejects invalid pacing', () => {
  const long = { title: outline.title, modules: Array.from({ length: 9 }, (_, n) => ({ title: `Module ${n}`, readingUrls: outline.modules[0].readingUrls, lessons: Array.from({ length: 10 }, () => outline.modules[0].lessons[0]) })) };
  const result = prepareResearchCourse(long, { ...options, days: 90 }, 'fixture');
  expect(new Set(result.modules.flatMap((m) => m.lessons.map((l) => l.id))).size).toBe(90);
  expect(courseOptions.safeParse({ ...options, days: 91 }).success).toBe(false);
  expect(courseOptions.safeParse({ ...options, days: 2.5 }).success).toBe(false);
  expect(() => prepareResearchCourse(outline, { ...options, days: 90 }, 'fixture')).toThrow('each requested day');
});
it('saves material once, rewards only practice, and cannot reset completed progress', () => {
  const c = course(), id = c.modules[0].lessons[0].id;
  let s = applyCommand(initialState(), cmd({ type: 'course.save', course: c }));
  expect(s.exercises).toHaveLength(0); expect(s.ledger).toHaveLength(0);
  s = applyCommand(s, cmd({ type: 'course.material', courseId: c.id, lessonId: id, material: material() }));
  expect(s.ledger).toHaveLength(0); expect(s.exercises).toHaveLength(1);
  s = applyCommand(s, cmd({ type: 'exercise.complete', id }));
  s = applyCommand(s, cmd({ type: 'course.save', course: c }));
  s = applyCommand(s, cmd({ type: 'course.material', courseId: c.id, lessonId: id, material: material() }));
  s = applyCommand(s, cmd({ type: 'exercise.complete', id }));
  expect(s.ledger).toHaveLength(1); expect(s.exercises[0].completed).toBe(true);
  const video = { id: crypto.randomUUID(), title: 'Introduction', url: 'https://youtu.be/uiHImRyj8F4' };
  s = applyCommand(s, cmd({ type: 'course.video', courseId: c.id, lessonId: id, resource: video }));
  s = applyCommand(s, cmd({ type: 'course.video', courseId: c.id, lessonId: id, resource: { ...video, id: crypto.randomUUID() } }));
  expect(s.resources).toHaveLength(1); expect(s.ledger).toHaveLength(1);
  s = applyCommand(s, cmd({ type: 'course.sources', courseId: c.id, module: 0, urls: ['https://en.wikipedia.org/wiki/Chess'] }));
  expect(s.researchCourses[0].modules[0].readingUrls).toEqual(['https://en.wikipedia.org/wiki/Chess']);
  expect(s.researchCourses[0].modules[0].lessons[0].material?.sources).toEqual(material().sources);
  expect(s.exercises[0].completed).toBe(true);
});
it('rejects invented citations, bad quiz answers, inaccessible sources and unsafe links', () => {
  const m = material(); m.sections[0].sourceIds = ['web-99']; expect(materialSchema.safeParse(m).success).toBe(false);
  const quiz = material(); quiz.quiz[0].answer = 3; expect(materialSchema.safeParse(quiz).success).toBe(false);
  const unverified = material(); expect(materialSchema.safeParse({ ...unverified, sources: unverified.sources.map((s) => ({ ...s, retrieved: false })) }).success).toBe(false);
  for (const url of ['http://example.com', 'https://127.0.0.1/', 'https://[::1]/', 'https://user:password@example.com/', 'https://example.internal/', 'javascript:alert(1)']) expect(publicWebUrl.safeParse(url).success).toBe(false);
});
it('migrates a v7 IndexedDB workspace preserving courses, pending commands and rewards', async () => {
  const { default: Dexie } = await import('dexie');
  const name = `course-migration-${crypto.randomUUID()}`, old = new Dexie(name);
  old.version(7).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' });
  const state = applyCommand(initialState(), cmd({ type: 'curriculum.save', curriculum: zumbaStarter().plan }));
  const { researchCourses: _, ...rest } = state;
  const legacy = { ...rest, schemaVersion: 7 };
  const pending = cmd({ type: 'goal.add', id: crypto.randomUUID(), title: 'Keep my goal' });
  await old.table('documents').put({ owner: 'guest', state: legacy, revision: 12, lastSynced: null });
  await old.table('outbox').put({ id: pending.id, owner: 'guest', command: pending }); old.close();
  const next = new GrowthDatabase(name);
  try {
    const doc = await next.documents.get('guest'); expect(doc?.state.schemaVersion).toBe(9); expect(doc?.state.curricula).toEqual(state.curricula); expect(doc?.state.researchCourses).toEqual([]);
    expect(await next.outbox.get(pending.id)).toBeDefined(); expect(doc?.revision).toBe(12);
    expect(persistedStateSchema.parse(legacy).ledger).toEqual(state.ledger);
  } finally { next.close(); await Dexie.delete(name); }
});
it('isolates course material per owner and removes it on logout', async () => {
  const c = course(); await execute('alice', cmd({ type: 'course.save', course: c })); await getDocument('bob');
  const command = cmd({ type: 'course.material', courseId: c.id, lessonId: c.modules[0].lessons[0].id, material: material() });
  await expect(execute('bob', command)).rejects.toThrow();
  await execute('alice', command); expect((await getDocument('bob')).state.researchCourses).toEqual([]);
  await clearOwner('alice'); expect(await db.documents.get('alice')).toBeUndefined(); expect(await db.outbox.where('owner').equals('alice').count()).toBe(0);
});

it('honors text/video choices and awards video-only practice once without researching text', () => {
  expect(courseOptions.safeParse({ ...options, formats: [] }).success).toBe(false);
  expect(courseOptions.safeParse({ ...options, formats: ['text', 'text'] }).success).toBe(false);
  const videoOutline = { ...outline, modules: outline.modules.map((m) => ({ ...m, readingUrls: [] })) };
  const c = prepareResearchCourse(videoOutline, { ...options, formats: ['video'] }, 'fixture'), id = c.modules[0].lessons[0].id;
  expect(() => prepareResearchCourse(videoOutline, { ...options, formats: ['text'] }, 'fixture')).toThrow('reading sources');
  let s = applyCommand(initialState(), cmd({ type: 'course.save', course: c }));
  expect(() => applyCommand(s, cmd({ type: 'course.material', courseId: c.id, lessonId: id, material: material() }))).toThrow('written lessons');
  const video = { id: crypto.randomUUID(), title: 'Introduction', url: 'https://youtu.be/uiHImRyj8F4' };
  const attach: Action = { type: 'course.video', courseId: c.id, lessonId: id, resource: video };
  s = applyCommand(s, cmd(attach));
  expect(s.ledger).toHaveLength(0); expect(s.exercises[0].details?.source).toBe('Offline template');
  expect(s.researchCourses[0].modules[0].lessons[0].material).toBeUndefined();
  s = applyCommand(s, cmd({ type: 'exercise.reflect', id, reflection: 'I tried a move independently.' }));
  s = applyCommand(s, cmd({ type: 'exercise.complete', id }));
  s = applyCommand(s, cmd(attach)); s = applyCommand(s, cmd({ type: 'exercise.complete', id }));
  expect(s.ledger).toHaveLength(1); expect(s.exercises).toHaveLength(1); expect(s.exercises[0].details?.reflection).toBe('I tried a move independently.');
  const text = prepareResearchCourse(outline, { ...options, formats: ['text'] }, 'fixture');
  s = applyCommand(s, cmd({ type: 'course.save', course: text }));
  expect(() => applyCommand(s, cmd({ ...attach, courseId: text.id, lessonId: text.modules[0].lessons[0].id }))).toThrow('does not accept videos');
});
it('migrates v8 courses without losing reading, progress, reflections or pending commands', async () => {
  const { default: Dexie } = await import('dexie');
  const name = `format-migration-${crypto.randomUUID()}`, old = new Dexie(name);
  old.version(8).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' });
  const c = course(), lessonId = c.modules[0].lessons[0].id;
  let state = applyCommand(initialState(), cmd({ type: 'course.save', course: c }));
  state = applyCommand(state, cmd({ type: 'course.material', courseId: c.id, lessonId, material: material() }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: lessonId }));
  const legacyCourse = { ...state.researchCourses[0], options: Object.fromEntries(Object.entries(options).filter(([key]) => key !== 'formats')) };
  const legacy = { ...state, schemaVersion: 8, researchCourses: [legacyCourse] };
  const pending = cmd({ type: 'exercise.reflect', id: lessonId, reflection: 'Keep my reflection' });
  await old.table('documents').put({ owner: 'alice', state: legacy, revision: 4, lastSynced: null });
  await old.table('outbox').put({ id: pending.id, owner: 'alice', command: pending }); old.close();
  const next = new GrowthDatabase(name);
  try {
    const doc = await next.documents.get('alice'); expect(doc?.state.schemaVersion).toBe(9);
    expect(doc?.state.researchCourses[0].options.formats).toEqual(['text', 'video']);
    expect(doc?.state.researchCourses[0].modules).toEqual(state.researchCourses[0].modules);
    expect(doc?.state.ledger).toEqual(state.ledger); expect(doc?.state.exercises).toEqual(state.exercises);
    expect((await next.outbox.get(pending.id))?.command).toEqual(pending);
  } finally { next.close(); await Dexie.delete(name); }
});
