import { liveQuery } from 'dexie';
import { db, getDocument, type Document, type Pending } from './database';
import type { Transcript } from '../domain/transcripts';

interface Observer<T> {
  next: (value: T) => void;
  error: (error: unknown) => void;
}

export interface WorkspaceSnapshot {
  owner: string;
  document: Document | undefined;
  pending: Pending[];
}

/** Observe one owner's document and outbox as a consistent database snapshot. */
export function observeWorkspace(owner: string, observer: Observer<WorkspaceSnapshot>) {
  let cancelled = false;
  let subscription: { unsubscribe: () => void } | undefined;

  void getDocument(owner).then(() => {
    if (cancelled) return;
    subscription = liveQuery(() => db.transaction('r', db.documents, db.outbox, async () => ({
      owner,
      document: await db.documents.get(owner),
      pending: await db.outbox.where('owner').equals(owner).toArray(),
    }))).subscribe({
      next: (snapshot) => { if (!cancelled) observer.next(snapshot); },
      error: (error) => { if (!cancelled) observer.error(error); },
    });
  }).catch((error: unknown) => {
    if (!cancelled) observer.error(error);
  });

  // Initialization itself is asynchronous; unsubscribe must also silence its late errors.
  return () => {
    cancelled = true;
    subscription?.unsubscribe();
  };
}

export function observeTranscripts(owner: string, observer: Observer<Transcript[]>) {
  let cancelled = false;
  const subscription = liveQuery(() => db.sources.where('owner').equals(owner).toArray()).subscribe({
    next: (sources) => { if (!cancelled) observer.next(sources); },
    error: (error) => { if (!cancelled) observer.error(error); },
  });
  return () => {
    cancelled = true;
    subscription.unsubscribe();
  };
}
