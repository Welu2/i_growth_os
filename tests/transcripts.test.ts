import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseTranscript, searchTranscript, type SourceInput } from '../src/domain/transcripts';
import { clearOwner, db, deleteTranscript, execute, exportBackup, getDocument, reconcile, restoreGuest, saveTranscript } from '../src/data/database';
import { applyCommand, initialState, persistedStateSchema, type Action } from '../src/domain/model';

const resourceId = crypto.randomUUID();
const command = (action: Action) => ({ id: crypto.randomUUID(), at: Date.now(), action });
const input = (changes: Partial<SourceInput> = {}): SourceInput => ({ resourceId, original: 'A rook moves along a rank or file.\n\nሰላም ዓለም', format: 'text', name: 'My transcript', language: 'English / Amharic', ...changes });
const add = (owner = 'guest') => execute(owner, command({ type: 'resource.add', id: resourceId, title: 'Chess lesson', url: 'https://youtu.be/dQw4w9WgXcQ' }));
beforeEach(async () => { await db.documents.clear(); await db.outbox.clear(); await db.sources.clear(); });

describe('bounded untrusted transcripts', () => {
  it('parses subtitles, preserves Unicode and distinguishes timing from paragraphs', () => {
    expect(parseTranscript(input())[1]).toEqual({ text: 'ሰላም ዓለም', start: null, end: null });
    expect(parseTranscript(input({ format: 'srt', original: '1\r\n00:00:01,250 --> 00:00:03,500\r\n<b>A rook</b> &amp; a bishop.\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nOverlap is valid.' }))).toEqual([
      { text: 'A rook & a bishop.', start: 1.25, end: 3.5 }, { text: 'Overlap is valid.', start: 3, end: 4 },
    ]);
    expect(parseTranscript(input({ format: 'vtt', original: '\ufeffWEBVTT\n\nNOTE Not a cue\nDo not index this\n\nintro\n00:01.000 --> 00:03.000 align:start\nሰላም' }))).toEqual([{ text: 'ሰላም', start: 1, end: 3 }]);
  });
  it.each([
    { format: 'srt', original: '1\n00:00:05,000 --> 00:00:04,000\nBackwards' },
    { format: 'srt', original: '1\n00:99:00,000 --> 01:00:00,000\nInvalid minutes' },
    { format: 'srt', original: '1\n25:00:00,000 --> 26:00:00,000\nToo late' },
    { format: 'srt', original: '1\n00:00:05,000 --> 00:00:06,000\nOne\n\n2\n00:00:01,000 --> 00:00:02,000\nOut of order' },
    { format: 'vtt', original: 'no header\n00:01.000 --> 00:02.000\nText' },
    { format: 'srt', original: '1\n00:00:01,000 --> 00:00:02,000' },
    { format: 'text', original: '\u0000binary' },
    { format: 'text', original: '� invalid UTF-8' },
    { format: 'text', original: '<p> </p>' },
    { format: 'text', original: 'x'.repeat(40_001) },
    { format: 'text', original: 'a\n\n'.repeat(1001) },
    { format: 'text', original: 'ሰ'.repeat(90_000) },
  ] as Partial<SourceInput>[])('rejects malformed or oversized text %#', (changes) => { expect(() => parseTranscript(input(changes))).toThrow(); });
  it('searches only supplied text with source positions, including Amharic', async () => {
    await add(); const source = await saveTranscript('guest', input(), null);
    expect(searchTranscript(source, 'rank ROOK').map((m) => m.index)).toEqual([0]);
    expect(searchTranscript(source, 'ሰላም')[0].segment.text).toBe('ሰላም ዓለም');
    expect(searchTranscript(source, 'knight')).toEqual([]);
    expect(searchTranscript(source, '?!')).toEqual([]);
  });
});

describe('local source lifecycle', () => {
  it('preserves imports across reopen without sending them to sync or awarding rewards', async () => {
    await add('account-a'); const pendingBefore = await db.outbox.count();
    const source = await saveTranscript('account-a', input(), null);
    db.close(); await db.open();
    expect(await db.sources.get(['account-a', resourceId])).toEqual(source);
    expect(await db.sources.get(['guest', resourceId])).toBeUndefined();
    expect(await db.outbox.count()).toBe(pendingBefore);
    expect((await getDocument('account-a')).state.ledger).toEqual([]);
    expect(JSON.stringify((await getDocument('account-a')).state)).not.toContain('ሰላም');
  });
  it('serializes competing imports, rejects stale replacement and prevents deletion ABA', async () => {
    await add();
    const attempts = await Promise.allSettled([saveTranscript('guest', input(), null), saveTranscript('guest', input({ original: 'Other tab' }), null)]);
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    const first = (await db.sources.get(['guest', resourceId]))!;
    expect((await saveTranscript('guest', { ...first }, first.revision)).revision).toBe(first.revision);
    await expect(saveTranscript('guest', input(), null)).rejects.toThrow('changed');
    await deleteTranscript('guest', resourceId, first.revision);
    const second = await saveTranscript('guest', input({ original: 'New import' }), null);
    expect(second.revision).not.toBe(first.revision);
    await expect(deleteTranscript('guest', resourceId, first.revision)).rejects.toThrow('changed');
    expect((await db.sources.get(['guest', resourceId]))?.original).toBe('New import');
  });
  it('cleans local and remotely deleted resources without affecting another owner', async () => {
    await add('a'); await add('b'); await saveTranscript('a', input(), null); await saveTranscript('b', input(), null);
    const doc = await getDocument('a');
    const remote = applyCommand(doc.state, command({ type: 'resource.delete', id: resourceId }));
    await reconcile('a', { ...doc, state: remote, revision: 1 }, (await db.outbox.where('owner').equals('a').toArray()).map((p) => p.id));
    expect(await db.sources.get(['a', resourceId])).toBeUndefined();
    await expect(saveTranscript('a', input(), null)).rejects.toThrow('removed');
    expect(await db.sources.get(['b', resourceId])).toBeDefined();
    await execute('b', command({ type: 'resource.delete', id: resourceId }));
    expect(await db.sources.count()).toBe(0);
  });
  it('clears sources on sign-out and refuses late imports into the closed workspace', async () => {
    await add('a'); await add('b'); await saveTranscript('a', input(), null); await saveTranscript('b', input(), null);
    await clearOwner('a');
    await expect(saveTranscript('a', input(), null)).rejects.toThrow('removed');
    expect(await db.sources.where('owner').equals('a').count()).toBe(0);
    expect(await db.sources.where('owner').equals('b').count()).toBe(1);
  });
  it('retains an unlinked import after a competing device saved the same video first', async () => {
    await add('a'); await saveTranscript('a', input(), null);
    const pending = (await db.outbox.where('owner').equals('a').toArray())[0];
    const remote = applyCommand(initialState(), command({ type: 'resource.add', id: crypto.randomUUID(), title: 'Other device', url: 'https://youtu.be/dQw4w9WgXcQ' }));
    await reconcile('a', { owner: 'a', state: remote, revision: 1, lastSynced: null }, [], [{ id: pending.id, error: 'Already saved' }]);
    expect(await db.sources.get(['a', resourceId])).toBeDefined();
    const backup = await exportBackup('a');
    expect(backup.sources[0].detached).toBe(true);
    await restoreGuest(JSON.stringify(backup));
    expect((await db.sources.get(['guest', resourceId]))?.original).toBe(input().original);
  });
  it('round-trips source backups and validates all data before replacing the guest workspace', async () => {
    await add('a'); const original = await saveTranscript('a', input(), null);
    const backup = await exportBackup('a');
    expect(backup.sources[0]).not.toHaveProperty('owner');
    expect(backup.sources[0]).not.toHaveProperty('segments');
    await restoreGuest(JSON.stringify(backup));
    expect(await db.sources.get(['guest', resourceId])).toEqual({ ...original, owner: 'guest' });
    const invalid = { ...backup, sources: [{ ...backup.sources[0], resourceId: crypto.randomUUID() }] };
    await expect(restoreGuest(JSON.stringify(invalid))).rejects.toThrow('missing');
    expect((await db.sources.get(['guest', resourceId]))?.original).toBe(original.original);
    await expect(restoreGuest(JSON.stringify({ ...backup, sources: [backup.sources[0], backup.sources[0]] }))).rejects.toThrow('Duplicate');
    await restoreGuest(JSON.stringify({ format: 'i-growth-os-backup', version: 1, state: initialState() }));
    expect(await db.sources.where('owner').equals('guest').count()).toBe(0);
    expect(await db.sources.where('owner').equals('a').count()).toBe(1);
  });
});

describe('video identity and collections', () => {
  it('preserves old IDs and notes in v4 migration without adding sources', () => {
    const legacy = { ...initialState(), schemaVersion: 4, resources: [{ id: resourceId, title: 'Older video', url: 'https://youtu.be/dQw4w9WgXcQ', notes: 'Keep this', revision: 3, deleted: false }] };
    const state = persistedStateSchema.parse(legacy);
    expect(state.schemaVersion).toBe(8);
    expect(state.resources[0]).toEqual({ ...legacy.resources[0], collection: '' });
  });
  it('deduplicates canonical YouTube and TikTok video IDs but preserves existing duplicates', () => {
    for (const [url, duplicate] of [
      ['https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ'],
      ['https://www.tiktok.com/@old/video/6718335390845095173', 'https://www.tiktok.com/@new/video/6718335390845095173/'],
    ]) {
      const state = applyCommand(initialState(), command({ type: 'resource.add', id: resourceId, title: 'Existing', url }));
      expect(() => applyCommand(state, command({ type: 'resource.add', id: crypto.randomUUID(), title: 'Duplicate', url: duplicate }))).toThrow('already saved');
      expect(persistedStateSchema.parse({ ...state, resources: [...state.resources, { ...state.resources[0], id: crypto.randomUUID() }] }).resources).toHaveLength(2);
    }
  });
  it('retains notes, checks collection revisions, and never rewards organizing', async () => {
    await add();
    await execute('guest', command({ type: 'resource.notes', id: resourceId, notes: 'Keep my notes', revision: 0 }));
    await expect(execute('guest', command({ type: 'resource.collection', id: resourceId, collection: 'Chess', revision: 0 }))).rejects.toThrow('changed');
    await execute('guest', command({ type: 'resource.collection', id: resourceId, collection: ' Chess ', revision: 1 }));
    const state = (await getDocument('guest')).state;
    expect(state.resources[0]).toMatchObject({ notes: 'Keep my notes', collection: 'Chess', revision: 2 });
    expect(state.ledger).toEqual([]);
  });
});
