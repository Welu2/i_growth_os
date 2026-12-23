import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, purchaseOnline } from '../services/cloud';
import { clearOwner, execute } from '../data/database';
import type { Action, Command, GrowthState } from '../domain/model';
import type { AccountMode } from '../services/accountFeedback';
import type { ActivityContext } from '../domain/activity';
import { useAutomaticActivity } from './useAutomaticActivity';
import { useAccountSync } from './useAccountSync';
import { useWorkspace } from './useWorkspace';

/** Coordinates the active account; database observation and sync own their lifecycles. */
export function useGrowth(context: ActivityContext) {
  const [accountScreen, setAccountScreen] = useState<AccountMode | 'account' | null>(null);
  const openAccount = (mode: AccountMode | 'account' = 'signin') => setAccountScreen(mode);
  const closeAccount = () => setAccountScreen(null);
  const [owner, setOwner] = useState('guest');
  const activeOwner = useRef('guest');
  const [authReady, setAuthReady] = useState(!auth);
  const [guestChosen, setGuestChosen] = useState(() => {
    try { return sessionStorage.getItem('growth-guest-chosen') === 'yes'; }
    catch { return false; }
  });
  const chooseGuest = () => {
    setGuestChosen(true);
    try { sessionStorage.setItem('growth-guest-chosen', 'yes'); }
    catch { /* In-memory choice still works. */ }
  };
  const leaveGuest = useCallback(() => {
    setGuestChosen(false);
    try { sessionStorage.removeItem('growth-guest-chosen'); }
    catch { /* In-memory choice still works. */ }
  }, []);
  const [recovery, setRecovery] = useState(() => new URLSearchParams(location.search).get('recovery') === '1');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const { document, pending } = useWorkspace(owner, activeOwner, setError);
  const { syncing, syncFailure, syncIssue, sync, resetSync, reportFailure } = useAccountSync(owner, online, pending.length, activeOwner, setError, Boolean(document));

  useEffect(() => {
    const onOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOnline);
    };
  }, []);

  useEffect(() => {
    const subscription = auth?.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? 'guest';
      const previous = activeOwner.current;
      activeOwner.current = next;
      if (previous !== next) {
        setAccountScreen(null);
        setError('');
        setNotice('');
        resetSync();
      }
      setOwner(next);
      setAuthReady(true);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT' && previous !== 'guest') {
        setRecovery(false);
        leaveGuest();
        void clearOwner(previous).catch(() => {
          // Cleanup failures remain visible: another user must not assume data was cleared.
          setError('Could not clear the signed-out workspace. Close this browser before sharing the device.');
        });
      }
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, [leaveGuest, resetSync]);

  async function signOut(scope: 'local' | 'global' = 'local') {
    if (!auth || activeOwner.current === 'guest') return;
    if (pending.length && !window.confirm('Some changes are not synced. Export a backup first if you need them. Sign out and clear this account’s local data?')) return;
    try {
      const previous = activeOwner.current;
      const result = await auth.auth.signOut({ scope });
      if (result.error) throw result.error;
      await clearOwner(previous);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not sign out. Please try again.');
    }
  }

  const dispatch = useCallback(async (action: Action, success?: string) => {
    if (activeOwner.current !== owner) return false;
    const command: Command = { id: crypto.randomUUID(), at: Date.now(), action };
    try {
      if (action.type === 'wallet.buy' && owner !== 'guest') await purchaseOnline(owner, command);
      else await execute(owner, command);
      if (activeOwner.current !== owner) return false;
      if (success) setNotice(success);
      return true;
    } catch (error) {
      reportFailure(error, 'Could not save this change.');
      return false;
    }
  }, [owner, reportFailure]);

  const activityStatus = useAutomaticActivity(
    owner,
    Boolean(document?.state.profile && document.state.preferences.tracking),
    accountScreen ? 'settings' : context,
    document?.state.preferences.activityExclusions ?? [],
    dispatch,
  );

  return {
    accountScreen, openAccount, closeAccount, authReady, guestChosen, chooseGuest, leaveGuest,
    signOut, recovery, setRecovery, activityStatus, owner, state: document?.state,
    lastSynced: document?.lastSynced, pending, error, notice, online, syncing, syncIssue, syncFailure,
    dispatch, sync, setError, setNotice,
  };
}

export type GrowthController = ReturnType<typeof useGrowth>;
/** App entry gates have loaded the workspace before rendering these feature props. */
export type ReadyGrowthController = GrowthController & { state: GrowthState };
