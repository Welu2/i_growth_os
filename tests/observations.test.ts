import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as storage from '../src/data/database';
import { observeTranscripts, observeWorkspace, type WorkspaceSnapshot } from '../src/data/observations';
import type { Action } from '../src/domain/model';
import type { Transcript } from '../src/domain/transcripts';

const subscriptions: (() => void)[] = [];
const command = (action: Action) => ({ id: crypto.randomUUID(), at: Date.now(), action });
beforeEach(async () => {
  await storage.db.documents.clear();
  await storage.db.outbox.clear();
  await storage.db.sources.clear();
});
afterEach(() => {
  subscriptions.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
});

describe('owner-scoped observations', () => {
  it('keeps document/outbox snapshots consistent and stops the old subscription on account changes', async () => {
    const nextA = vi.fn<(snapshot: WorkspaceSnapshot) => void>();
    const error = vi.fn();
    const stopA = observeWorkspace('account-a', { next: nextA, error });
    subscriptions.push(stopA);
    await vi.waitFor(() => expect(nextA).toHaveBeenCalled());
    await storage.execute('account-a', command({ type: 'goal.add', id: crypto.randomUUID(), title: 'Private goal A' }));
    await storage.execute('account-b', command({ type: 'goal.add', id: crypto.randomUUID(), title: 'Private goal B' }));
    await vi.waitFor(() => expect(nextA.mock.lastCall?.[0].document?.state.goals).toHaveLength(1));
    for (const [snapshot] of nextA.mock.calls) {
      expect(snapshot.owner).toBe('account-a');
      expect(snapshot.document?.owner).toBe('account-a');
      expect(snapshot.pending.every((pending) => pending.owner === 'account-a')).toBe(true);
      expect(snapshot.pending.map((pending) => pending.command.id)).toEqual(snapshot.document?.state.applied);
    }

    stopA();
    const oldCallCount = nextA.mock.calls.length;
    const nextB = vi.fn<(snapshot: WorkspaceSnapshot) => void>();
    subscriptions.push(observeWorkspace('account-b', { next: nextB, error }));
    await storage.execute('account-a', command({ type: 'goal.add', id: crypto.randomUUID(), title: 'Another private goal A' }));
    await storage.execute('account-b', command({ type: 'goal.add', id: crypto.randomUUID(), title: 'Another private goal B' }));
    await vi.waitFor(() => expect(nextB.mock.lastCall?.[0].document?.state.goals).toHaveLength(2));
    expect(nextB.mock.lastCall?.[0].pending.every((pending) => pending.owner === 'account-b')).toBe(true);
    expect(nextA).toHaveBeenCalledTimes(oldCallCount);
    expect(error).not.toHaveBeenCalled();
  });

  it.each(['success', 'failure'] as const)('ignores late initialization %s after unsubscribe', async (outcome) => {
    const document = await storage.getDocument('account-a');
    const delayed = Promise.withResolvers<storage.Document>();
    vi.spyOn(storage, 'getDocument').mockReturnValueOnce(delayed.promise);
    const observer = { next: vi.fn(), error: vi.fn() };
    const stop = observeWorkspace('account-a', observer);
    stop();
    if (outcome === 'success') delayed.resolve(document);
    else delayed.reject(new Error('Old account initialization failed'));
    await delayed.promise.catch(() => undefined);
    // Drain the initialization promise and its rejection handler.
    await Promise.resolve();
    await Promise.resolve();
    expect(observer.next).not.toHaveBeenCalled();
    expect(observer.error).not.toHaveBeenCalled();
  });

  it('keeps identical resource IDs in different accounts private and observes logout cleanup', async () => {
    const resourceId = crypto.randomUUID();
    for (const owner of ['account-a', 'account-b']) {
      await storage.execute(owner, command({ type: 'resource.add', id: resourceId, title: 'Lesson', url: 'https://youtu.be/dQw4w9WgXcQ' }));
      await storage.saveTranscript(owner, { resourceId, name: 'Private source', original: `Private text for ${owner}`, format: 'text', language: 'English' }, null);
    }
    const next = vi.fn<(sources: Transcript[]) => void>();
    const error = vi.fn();
    subscriptions.push(observeTranscripts('account-a', { next, error }));
    await vi.waitFor(() => expect(next.mock.lastCall?.[0]).toHaveLength(1));
    expect(next.mock.lastCall?.[0][0].original).toBe('Private text for account-a');
    await storage.clearOwner('account-a');
    await vi.waitFor(() => expect(next.mock.lastCall?.[0]).toEqual([]));
    expect((await storage.db.sources.get(['account-b', resourceId]))?.original).toBe('Private text for account-b');
    expect(error).not.toHaveBeenCalled();
  });
});
