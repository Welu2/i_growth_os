import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { applyCommand, initialState, type Action } from '../src/domain/model';
import { db, execute, getDocument, reconcile } from '../src/data/database';
import { zumbaStarter } from '../src/domain/zumbaStarter';
import { course, material } from './fixtures/research-course';

let time = Date.now();
const cmd = (action: Action) => ({ id: crypto.randomUUID(), at: time++, action });
beforeEach(async () => { await db.documents.clear(); await db.outbox.clear(); await db.sources.clear(); });

it('deletes a curriculum and only its tasks, retaining videos, rewards and story', () => {
  const plan = zumbaStarter().plan, other = crypto.randomUUID();
  const saved = cmd({ type: 'curriculum.save', curriculum: plan });
  let state = applyCommand(initialState(), saved);
  state = applyCommand(state, cmd({ type: 'exercise.add', id: other, title: 'Draw a leaf' }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: plan.lessons[0].id }));
  const original = structuredClone(state);
  const deletion = cmd({ type: 'curriculum.delete', id: plan.id });
  state = applyCommand(state, deletion);
  expect(state.curricula).toEqual([]);
  expect(state.exercises.map((e) => e.id)).toEqual([other]);
  expect(state.resources).toEqual(original.resources);
  expect(state.ledger).toEqual(original.ledger);
  expect(state.story).toEqual(original.story);
  expect(applyCommand(state, deletion)).toEqual(state);
  expect(applyCommand(state, saved)).toEqual(state);
  state = applyCommand(state, cmd({ type: 'curriculum.save', curriculum: plan }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: plan.lessons[0].id }));
  expect(state.ledger).toEqual(original.ledger);
});

it('deletes researched material and practice together and rejects stale lesson edits', () => {
  const c = course(), lessonId = c.modules[0].lessons[0].id;
  let state = applyCommand(initialState(), cmd({ type: 'course.save', course: c }));
  state = applyCommand(state, cmd({ type: 'course.material', courseId: c.id, lessonId, material: material() }));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id: lessonId }));
  const ledger = state.ledger;
  state = applyCommand(state, cmd({ type: 'course.delete', id: c.id }));
  expect(state.researchCourses).toEqual([]); expect(state.exercises).toEqual([]);
  expect(state.ledger).toEqual(ledger);
  expect(() => applyCommand(state, cmd({ type: 'course.material', courseId: c.id, lessonId, material: material() }))).toThrow('no longer available');
  expect(() => applyCommand(state, cmd({ type: 'exercise.complete', id: lessonId }))).toThrow('no longer available');
  expect(applyCommand(state, cmd({ type: 'course.delete', id: c.id })).researchCourses).toEqual([]);
});

it('deletes an individual task without resetting its reward identity', () => {
  const id = crypto.randomUUID();
  const add = cmd({ type: 'exercise.add', id, title: 'Practice a sketch' });
  let state = applyCommand(initialState(), add);
  state = applyCommand(state, cmd({ type: 'exercise.complete', id }));
  const ledger = state.ledger;
  state = applyCommand(state, cmd({ type: 'exercise.delete', id }));
  expect(state.exercises).toEqual([]); expect(state.ledger).toEqual(ledger);
  expect(applyCommand(state, add)).toEqual(state);
  state = applyCommand(state, cmd(add.action));
  state = applyCommand(state, cmd({ type: 'exercise.complete', id }));
  expect(state.ledger).toEqual(ledger);
});

it('rejects deleting course tasks individually so classrooms cannot lose their practice', () => {
  const plan = zumbaStarter().plan;
  const state = applyCommand(initialState(), cmd({ type: 'curriculum.save', curriculum: plan }));
  expect(() => applyCommand(state, cmd({ type: 'exercise.delete', id: plan.lessons[0].id }))).toThrow('belongs to a course');
});

it('replays a pending course deletion atomically over remote progress without affecting another owner', async () => {
  const c = course();
  const save = cmd({ type: 'course.save', course: c });
  await execute('alice', save); await execute('bob', save);
  const remote = await getDocument('alice');
  const deletion = cmd({ type: 'course.delete', id: c.id });
  await execute('alice', deletion);
  await reconcile('alice', { ...remote, revision: 1 }, [save.id]);
  expect((await getDocument('alice')).state.researchCourses).toEqual([]);
  expect((await getDocument('bob')).state.researchCourses).toHaveLength(1);
  expect(await db.outbox.get(deletion.id)).toBeDefined();
  const accepted = applyCommand(remote.state, deletion);
  await reconcile('alice', { ...remote, revision: 2, state: accepted }, [deletion.id]);
  expect(await db.outbox.get(deletion.id)).toBeUndefined();
  expect((await getDocument('alice')).state.researchCourses).toEqual([]);
});
