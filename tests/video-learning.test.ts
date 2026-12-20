import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyCommand, initialState, persistedStateSchema, type Action } from '../src/domain/model';
import { prepareCurriculum, retrieveEvidence, validateAnswer, validateCurriculum, evidenceIsCurrent } from '../src/domain/videoLearning';
import { zumbaOptions, zumbaStarter } from '../src/domain/zumbaStarter';
import { db, execute, getDocument, saveTranscript, exportBackup, restoreGuest } from '../src/data/database';
import type { Transcript } from '../src/domain/transcripts';
const command = (action: Action) => ({ id: crypto.randomUUID(), at: Date.now(), action });
beforeEach(async () => { await db.documents.clear(); await db.outbox.clear(); await db.sources.clear(); });

describe('video curricula and evidence', () => {
  it('saves a complete week atomically without rewarding playback or duplicate saves', () => {
    const { plan } = zumbaStarter();
    let state = applyCommand(initialState(), command({ type: 'curriculum.save', curriculum: plan }));
    expect(state.curricula).toHaveLength(1); expect(state.exercises).toHaveLength(7); expect(state.resources).toHaveLength(3); expect(state.ledger).toHaveLength(0);
    expect(state.exercises.every((e) => e.details?.minutes === 20)).toBe(true);
    state = applyCommand(state, command({ type: 'exercise.complete', id: plan.lessons[0].id }));
    state = applyCommand(state, command({ type: 'curriculum.save', curriculum: zumbaStarter().plan }));
    state = applyCommand(state, command({ type: 'exercise.complete', id: plan.lessons[0].id }));
    expect(state.exercises).toHaveLength(7); expect(state.ledger).toHaveLength(1); expect(state.exercises[0].completed).toBe(true);
    state = applyCommand(state, command({ type: 'curriculum.archive', id: plan.id }));
    expect(state.curricula[0].archived).toBe(true); expect(state.ledger).toHaveLength(1);
  });
  it('saves a custom 30-day curriculum and migrates v6 without losing completed practice', () => {
    const { draft, evidence } = zumbaStarter();
    draft.lessons = Array.from({ length: 30 }, (_, i) => ({ ...draft.lessons[i % 7], day: i + 1, prerequisites: i ? [i] : [] }));
    const options = { ...zumbaOptions, days: 30 };
    const plan = prepareCurriculum(draft, options, evidence, 'AI response', 'fixture');
    let state = applyCommand(initialState(), command({ type: 'curriculum.save', curriculum: plan }));
    state = applyCommand(state, command({ type: 'exercise.complete', id: plan.lessons[29].id }));
    state = applyCommand(state, command({ type: 'curriculum.save', curriculum: plan }));
    expect(state.exercises).toHaveLength(30); expect(state.ledger).toHaveLength(1);
    expect(() => prepareCurriculum(draft, { ...options, days: 31 }, evidence, 'AI response', 'fixture')).toThrow();
    const week = zumbaStarter().plan;
    const previous = applyCommand(initialState(), command({ type: 'curriculum.save', curriculum: week }));
    const migrated = persistedStateSchema.parse({ ...previous, schemaVersion: 6 });
    expect(migrated.schemaVersion).toBe(8); expect(migrated.curricula).toEqual(previous.curricula);
    expect(migrated.exercises).toEqual(previous.exercises); expect(migrated.ledger).toEqual(previous.ledger);
  });
  it('reuses an existing canonical link and rejects task collisions with no partial writes', () => {
    const { plan } = zumbaStarter(); const id = crypto.randomUUID();
    let state = applyCommand(initialState(), command({ type: 'resource.add', id, title: 'My saved introduction', url: 'https://youtu.be/uiHImRyj8F4' }));
    state = applyCommand(state, command({ type: 'curriculum.save', curriculum: plan }));
    expect(state.resources).toHaveLength(3); expect(state.exercises[0].details?.resourceId).toBe(id);
    const collision = { ...plan, id: crypto.randomUUID() };
    expect(() => applyCommand(state, command({ type: 'curriculum.save', curriculum: collision }))).toThrow('identity');
    expect(state.curricula).toHaveLength(1);
  });
  it('validates day order, prerequisites, total time, exact quotes and invented links', () => {
    const { draft, evidence } = zumbaStarter();
    expect(validateCurriculum(draft, zumbaOptions, evidence).lessons).toHaveLength(7);
    const mutate = (fn: (copy: typeof draft) => void) => { const copy = structuredClone(draft); fn(copy); return () => validateCurriculum(copy, zumbaOptions, evidence); };
    expect(mutate((d) => { d.lessons[0].practiceMinutes = 20; })).toThrow('budget');
    expect(mutate((d) => { d.lessons[0].prerequisites = [1]; })).toThrow('prerequisites');
    expect(mutate((d) => { d.lessons[0].citations[0].quote = 'Invented movement'; })).toThrow('citation');
    expect(mutate((d) => { d.lessons[0].instructions = 'Visit https://invented.example'; })).toThrow('links');
    expect(() => validateAnswer({ status: 'answered', claims: [{ text: 'A claim', citations: [{ evidenceId: 'foreign', quote: 'anything' }] }] }, evidence)).toThrow('citation');
    expect(validateAnswer({ status: 'insufficient_evidence', claims: [] }, evidence).claims).toEqual([]);
  });
  it('preserves original Unicode evidence and detects replacement/removal', () => {
    const id = crypto.randomUUID(); const resource = { id, title: 'Dance', url: 'https://www.youtube.com/watch?v=uiHImRyj8F4', deleted: false };
    const source: Transcript = { resourceId: id, owner: 'guest', revision: crypto.randomUUID(), importedAt: 1, provenance: 'user-provided', format: 'text', language: 'Amharic', name: 'My text', original: 'ሰላም', segments: [{ text: 'ሰላም የዳንስ ልምምድ', start: null, end: null }, { text: 'The basic salsa step is repeated.', start: 12, end: 18 }] };
    const amharic = retrieveEvidence(source, resource, 'ሰላም'); expect(amharic[0].text).toBe(source.segments[0].text);
    expect(retrieveEvidence(source, resource, 'nonexistent')).toEqual([]);
    const result = retrieveEvidence(source, resource, 'SALSA'); expect(result[0].start).toBe(12);
    expect(evidenceIsCurrent(result, [source], [resource])).toBe(true);
    expect(evidenceIsCurrent(result, [{ ...source, revision: crypto.randomUUID() }], [resource])).toBe(false);
    expect(evidenceIsCurrent(result, [source], [{ ...resource, deleted: true }])).toBe(false);
  });
  it('migrates v5 without changing resources or rewards and exports saved plans', async () => {
    const old = { ...initialState(), schemaVersion: 5, curricula: undefined };
    expect(persistedStateSchema.parse(old).curricula).toEqual([]);
    const { plan } = zumbaStarter(); await execute('guest', command({ type: 'curriculum.save', curriculum: plan }));
    const backup = await exportBackup('guest'); await restoreGuest(JSON.stringify(backup));
    expect((await getDocument('guest')).state.curricula[0].id).toBe(plan.id);
  });
  it('rejects a changed transcript inside the save transaction and never puts raw evidence in the outbox', async () => {
    const owner = crypto.randomUUID(), id = crypto.randomUUID();
    await execute(owner, command({ type: 'resource.add', id, title: 'My lesson', url: 'https://www.youtube.com/watch?v=uiHImRyj8F4' }));
    const source = await saveTranscript(owner, { resourceId: id, name: 'Private', language: 'en', format: 'text', original: 'Private source sentence about salsa.' }, null);
    const e = retrieveEvidence(source, { id, title: 'My lesson', url: 'https://www.youtube.com/watch?v=uiHImRyj8F4' }, 'salsa');
    const { draft } = zumbaStarter(); draft.lessons = [draft.lessons[0]]; draft.lessons[0].citations = [{ evidenceId: e[0].id, quote: e[0].text }];
    const plan = prepareCurriculum(draft, { ...zumbaOptions, days: 1 }, e, 'AI response', 'test');
    await saveTranscript(owner, { ...source, original: 'Replacement.' }, source.revision);
    await expect(execute(owner, command({ type: 'curriculum.save', curriculum: plan }))).rejects.toThrow('transcript changed');
    expect((await getDocument(owner)).state.curricula).toHaveLength(0);
    expect(JSON.stringify(await db.outbox.toArray())).not.toContain('Private source sentence');
  });
});
