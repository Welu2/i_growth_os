import { useCallback, useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { auth, purchaseOnline, syncAccount, SyncProtocolError } from '../services/cloud';
import { clearOwner, db, execute, getDocument, type Document, type Pending } from '../data/database';
import { type Action, type Command } from '../domain/model';
import type { AccountMode } from '../services/accountFeedback';
import type { ActivityContext } from '../domain/activity';
import { useAutomaticActivity } from './useAutomaticActivity';

export function useGrowth(context: ActivityContext) {
  const [accountScreen, setAccountScreen] = useState<AccountMode | 'account' | null>(null);
  const openAccount = (mode: AccountMode | 'account' = 'signin') => setAccountScreen(mode);
  const closeAccount = () => setAccountScreen(null);
  const [owner, setOwner] = useState('guest');
  const [authReady, setAuthReady] = useState(!auth);
  const [guestChosen, setGuestChosen] = useState(() => { try { return sessionStorage.getItem('growth-guest-chosen') === 'yes'; } catch { return false; } });
  const chooseGuest = () => { setGuestChosen(true); try { sessionStorage.setItem('growth-guest-chosen', 'yes'); } catch { /* In-memory choice still works. */ } };
  const leaveGuest = () => { setGuestChosen(false); try { sessionStorage.removeItem('growth-guest-chosen'); } catch { /* In-memory choice still works. */ } };

  const activeOwner = useRef('guest');
  const [recovery, setRecovery] = useState(() => new URLSearchParams(location.search).get('recovery') === '1');
  const [document, setDocument] = useState<Document>();
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [syncIssue, setSyncIssue] = useState<SyncProtocolError>();
  useEffect(() => {
    const onOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', onOnline); window.addEventListener('offline', onOnline);
    const subscription = auth?.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? 'guest';
      const previous = activeOwner.current;
      activeOwner.current = next;
      if (previous !== next) { setAccountScreen(null); setError(''); setNotice(''); setSyncing(false); setSyncIssue(undefined); }
      setOwner(next); setAuthReady(true);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT' && previous !== 'guest') {
        setRecovery(false); leaveGuest();
        void clearOwner(previous).catch(() => setError('Could not clear the signed-out workspace. Close this browser before sharing the device.'));
      }
    });
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOnline); subscription?.data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getDocument(owner).then(() => {
      if (cancelled) return;
      const subscription = liveQuery(async () => ({ doc: await db.documents.get(owner), pending: await db.outbox.where('owner').equals(owner).toArray() })).subscribe({
        next: ({ doc, pending }) => { if (!cancelled && activeOwner.current === owner) { setDocument(doc); setPending(pending); } }, error: () => setError('Local storage is unavailable or incompatible. Export existing data before clearing browser storage.'),
      });
      unsubscribe = () => subscription.unsubscribe();
    }).catch(() => setError('Your saved data could not be opened. Try allowing browser storage; do not clear it if you need to recover progress.'));
    return () => { cancelled = true; unsubscribe?.(); };
  }, [owner]);
  async function signOut(scope: 'local' | 'global' = 'local') {
    if (!auth || activeOwner.current === 'guest') return;
    if (pending.length && !window.confirm('Some changes are not synced. Export a backup first if you need them. Sign out and clear this account’s local data?')) return;
    try {
      const previous = activeOwner.current;
      const result = await auth.auth.signOut({ scope });
      if (result.error) throw result.error;
      await clearOwner(previous);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not sign out. Please try again.'); }
  }
  const sync = useCallback(async () => {
    if (owner === 'guest' || !navigator.onLine) return;
    setSyncing(true);
    try { await syncAccount(owner); if (activeOwner.current === owner) { setError(''); setSyncIssue(undefined); } } catch (e) { if (activeOwner.current === owner) { if (e instanceof SyncProtocolError) { setSyncIssue(e); setError(''); } else setError(e instanceof Error ? e.message : 'Sync failed. Changes remain saved on this device.'); } }
    finally { if (activeOwner.current === owner) setSyncing(false); }
  }, [owner]);
  useEffect(() => {
    if (owner === 'guest' || !online || syncIssue) return;
    const timer = window.setTimeout(() => { void sync(); }, 1000);
    const refresh = window.setInterval(() => { if (documentVisible()) void sync(); }, 60_000);
    return () => { clearTimeout(timer); clearInterval(refresh); };
  }, [owner, online, pending.length, sync, syncIssue]);
  const dispatch = useCallback(async (action: Action, success?: string) => {
    if (activeOwner.current !== owner) return false;
    const command: Command = { id: crypto.randomUUID(), at: Date.now(), action };
    try {
      if (action.type === 'wallet.buy' && owner !== 'guest') await purchaseOnline(owner, command);
      else await execute(owner, command);
      if (success && activeOwner.current === owner) setNotice(success);
      return true;
    } catch (e) { if (activeOwner.current === owner) { if (e instanceof SyncProtocolError) { setSyncIssue(e); setError(''); } else setError(e instanceof Error ? e.message : 'Could not save this change.'); } return false; }
  }, [owner]);
  const activityStatus = useAutomaticActivity(owner, Boolean(document?.owner === owner && document?.state.profile && document?.state.preferences.tracking), accountScreen ? 'settings' : context, document?.state.preferences.activityExclusions ?? [], dispatch);
  return { accountScreen, openAccount, closeAccount, authReady, guestChosen, chooseGuest, leaveGuest, signOut, recovery, setRecovery, activityStatus, owner, state: document?.owner === owner ? document.state : undefined, lastSynced: document?.owner === owner ? document.lastSynced : undefined, pending: pending.filter((p) => p.owner === owner), error, notice, online, syncing, syncIssue, dispatch, sync, setError, setNotice };
}
function documentVisible() { return globalThis.document.visibilityState === 'visible'; }
export type GrowthController = ReturnType<typeof useGrowth>;
