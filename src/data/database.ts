import { clearCourseRevision, readCourseRevision } from './courseRevisionDraft';
import { pruneLessonDrafts } from './lessonDraft';
import { clearCourseDraft } from './courseDraft';
import { clearVideoSearch } from './searchCache';
import Dexie, { type Table } from 'dexie';
import { applyCommand, commandSchema, initialState, persistedStateSchema as stateSchema, type Command, type GrowthState } from '../domain/model';
import { z } from 'zod';
import { checkSourceCapacity, parseTranscript, sourceBackupSchema, sourceInputSchema, type SourceInput, type Transcript } from '../domain/transcripts';

export interface Document { owner: string; state: GrowthState; revision: number; lastSynced: number | null; }
export interface Pending { id: string; owner: string; command: Command; error?: string; }
export class GrowthDatabase extends Dexie {
  documents!: Table<Document, string>;
  outbox!: Table<Pending, string>;
  sources!: Table<Transcript, [string, string]>;
  constructor(name = 'i-growth-os') {
    super(name);
    this.version(1).stores({ documents: 'owner', outbox: 'id, owner' });
    this.version(4).stores({ documents: 'owner', outbox: 'id, owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(3).stores({ documents: 'owner', outbox: 'id, owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(2).stores({ documents: 'owner', outbox: 'id, owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(5).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(6).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(7).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(8).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
    this.version(9).stores({ documents: 'owner', outbox: 'id, owner', sources: '[owner+resourceId], owner' }).upgrade(async (tx) => { await tx.table('documents').toCollection().modify((doc) => { doc.state = stateSchema.parse(doc.state); }); });
  }
}
export const db = new GrowthDatabase();
export async function getDocument(owner: string): Promise<Document> {
  return db.transaction('rw', db.documents, async () => {
    const existing = await db.documents.get(owner);
    if (existing) { const doc = { ...existing, state: stateSchema.parse(existing.state) }; await db.documents.put(doc); return doc; }
    const doc = { owner, state: initialState(), revision: 0, lastSynced: null };
    await db.documents.put(doc); return doc;
  });
}
export async function execute(owner: string, raw: Command): Promise<void> {
  const command = commandSchema.parse(raw);
  await db.transaction('rw', db.documents, db.outbox, db.sources, async () => {
    const doc = await db.documents.get(owner) ?? { owner, state: initialState(), revision: 0, lastSynced: null };
    if (owner !== 'guest' && command.action.type === 'wallet.buy') throw new Error('Account purchases must be confirmed online.');
    const action = command.action;
    if (action.type === 'curriculum.save' && !doc.state.curricula.some((p) => p.id === action.curriculum.id)) {
      for (const ref of action.curriculum.references.filter((r) => r.kind === 'imported-transcript')) {
        const source = await db.sources.get([owner, ref.resourceId]);
        if (!source || source.revision !== ref.revision) throw new Error('A transcript changed before saving. Review the plan against the latest source.');
      }
    }
    const state = applyCommand(doc.state, command);
    await db.documents.put({ ...doc, state });
    if (command.action.type === 'resource.delete') await db.sources.delete([owner, command.action.id]);
    if (owner !== 'guest') await db.outbox.put({ id: command.id, owner, command });
  });
  if (['course.material', 'course.sources', 'course.delete', 'course.revise', 'course.video', 'course.archive'].includes(command.action.type)) {
    const doc = await db.documents.get(owner);
    if (doc) { pruneLessonDrafts(owner, doc.state.researchCourses); readCourseRevision(owner, doc.state.researchCourses, doc.state.exercises); }
  }
}
export async function reconcile(owner: string, remote: Document, acknowledged: string[], rejected: { id: string; error: string }[] = []): Promise<void> {
  await db.transaction('rw', db.documents, db.outbox, db.sources, async () => {
    const current = await db.documents.get(owner);
    if (!current || current.revision > remote.revision) return;
    if (remote.owner !== owner) throw new Error('Account mismatch during synchronization.');
    const owned = await db.outbox.where('owner').equals(owner).toArray();
    await db.outbox.bulkDelete(owned.filter((p) => acknowledged.includes(p.id)).map((p) => p.id));
    for (const row of rejected) if (owned.some((p) => p.id === row.id)) await db.outbox.update(row.id, { error: row.error });
    let state = stateSchema.parse(remote.state);
    const pending = await db.outbox.where('owner').equals(owner).toArray();
    pending.sort((a, b) => a.command.at - b.command.at);
    for (const item of pending) {
      if (item.error || item.command.action.type === 'wallet.buy') continue;
      try { state = applyCommand(state, item.command); await db.outbox.update(item.id, { error: undefined }); }
      catch (error) { await db.outbox.update(item.id, { error: error instanceof Error ? error.message : 'Review this change.' }); }
    }
    await db.documents.put({ ...remote, owner, state, lastSynced: Date.now() });
    // Rejected duplicate additions can leave an unlinked import. Keep it for recovery;
    // only an explicit deletion authorizes destroying the user's source text.
    const deleted = new Set(state.resources.filter((r) => r.deleted).map((r) => r.id));
    await db.sources.where('owner').equals(owner).filter((source) => deleted.has(source.resourceId)).delete();
  });
  const doc = await db.documents.get(owner);
  if (doc) { pruneLessonDrafts(owner, doc.state.researchCourses); readCourseRevision(owner, doc.state.researchCourses, doc.state.exercises); }
}
export const MAX_BACKUP_BYTES = 12_000_000;
const backupSchema = z.discriminatedUnion('version', [
  z.object({ format: z.literal('i-growth-os-backup'), version: z.literal(1), state: stateSchema }),
  z.object({ format: z.literal('i-growth-os-backup'), version: z.literal(2), state: stateSchema, sources: z.array(sourceBackupSchema).max(50) }),
]);
function parseBackup(text: string) {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 12 MB limit.');
  const backup = backupSchema.parse(JSON.parse(text));
  const state = backup.state;
  for (const r of state.resources) { if (r.url) new URL(r.url); }
  const coins = state.ledger.reduce((sum, entry) => sum + entry.coins, 0);
  if (coins < 0 || new Set(state.ledger.map((entry) => entry.id)).size !== state.ledger.length) throw new Error('Invalid wallet history.');
  const inputs = backup.version === 2 ? backup.sources : [];
  checkSourceCapacity(inputs);
  if (new Set(inputs.map((s) => s.resourceId)).size !== inputs.length) throw new Error('Duplicate transcript in backup.');
  const sources = inputs.map((input) => {
    const resource = state.resources.find((r) => r.id === input.resourceId);
    if (resource?.deleted || (!resource && !input.detached)) throw new Error('A transcript refers to a missing resource.');
    const { detached: _detached, ...source } = input;
    return { ...source, owner: 'guest', segments: parseTranscript(input) };
  });
  return { state, sources };
}
export function validateBackup(text: string): GrowthState {
  return parseBackup(text).state;
}
export async function exportBackup(owner: string) {
  return db.transaction('r', db.documents, db.sources, async () => {
    const doc = await db.documents.get(owner);
    if (!doc) throw new Error('This workspace was closed. Reopen it before exporting.');
    const sources = (await db.sources.where('owner').equals(owner).toArray()).map((s) => sourceBackupSchema.parse({ ...s, detached: !doc.state.resources.some((r) => r.id === s.resourceId) }));
    const backup = { format: 'i-growth-os-backup', version: 2, state: doc.state, sources };
    // Never offer an export that this version cannot restore.
    parseBackup(JSON.stringify(backup));
    return backup;
  });
}
export async function restoreGuest(text: string) {
  const { state, sources } = parseBackup(text);
  await db.transaction('rw', db.documents, db.sources, db.outbox, async () => {
    await db.sources.where('owner').equals('guest').delete();
    await db.outbox.where('owner').equals('guest').delete();
    await db.documents.put({ owner: 'guest', state, revision: 0, lastSynced: null });
    await db.sources.bulkPut(sources);
  });
}
export async function clearOwner(owner: string) {
  clearCourseRevision(owner);
  clearVideoSearch(owner);
  clearCourseDraft(owner);
  pruneLessonDrafts(owner, []);
  await db.transaction('rw', db.documents, db.outbox, db.sources, async () => { await db.documents.delete(owner); await db.outbox.where('owner').equals(owner).delete(); await db.sources.where('owner').equals(owner).delete(); });
}

/** Local imports are never added to the account outbox or automatically sent to AI. */
export async function saveTranscript(owner: string, raw: SourceInput, expectedRevision: string | null) {
  const input = sourceInputSchema.parse(raw), segments = parseTranscript(input);
  return db.transaction('rw', db.documents, db.sources, async () => {
    const doc = await db.documents.get(owner);
    if (!doc?.state.resources.some((r) => r.id === input.resourceId && !r.deleted)) throw new Error('This resource or workspace was removed.');
    const current = await db.sources.get([owner, input.resourceId]);
    if ((current?.revision ?? null) !== expectedRevision) throw new Error('This transcript changed in another tab. Your draft is retained. Reopen the import to review the latest version.');
    if (current && current.original === input.original && current.format === input.format && current.language === input.language && current.name === input.name) return current;
    const sources = await db.sources.where('owner').equals(owner).toArray();
    checkSourceCapacity([...sources.filter((s) => s.resourceId !== input.resourceId), input]);
    const source: Transcript = { ...input, owner, segments, revision: crypto.randomUUID(), importedAt: Date.now(), provenance: 'user-provided' };
    await db.sources.put(source);
    return source;
  });
}
export async function deleteTranscript(owner: string, resourceId: string, expectedRevision: string) {
  await db.transaction('rw', db.sources, async () => {
    const current = await db.sources.get([owner, resourceId]);
    if (!current) return;
    if (current.revision !== expectedRevision) throw new Error('This transcript changed in another tab. Review it before removing it.');
    await db.sources.delete([owner, resourceId]);
  });
}
