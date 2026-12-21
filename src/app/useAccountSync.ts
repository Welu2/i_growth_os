import { useCallback, useEffect, useState, type RefObject } from 'react';
import { syncAccount, SyncProtocolError } from '../services/cloud';

interface SyncStatus {
  owner: string;
  syncing: boolean;
  issue?: SyncProtocolError;
}

export function useAccountSync(
  owner: string,
  online: boolean,
  pendingCount: number,
  activeOwner: RefObject<string>,
  setError: (message: string) => void,
) {
  const [status, setStatus] = useState<SyncStatus>({ owner, syncing: false });
  const current = status.owner === owner ? status : undefined;
  const syncIssue = current?.issue;

  const resetSync = useCallback(() => {
    setStatus({ owner: activeOwner.current, syncing: false });
  }, [activeOwner]);

  const reportFailure = useCallback((error: unknown, fallback: string) => {
    if (activeOwner.current !== owner) return;
    if (error instanceof SyncProtocolError) {
      setStatus((previous) => ({ owner, syncing: previous.owner === owner && previous.syncing, issue: error }));
      setError('');
    } else {
      setError(error instanceof Error ? error.message : fallback);
    }
  }, [owner, activeOwner, setError]);

  const sync = useCallback(async () => {
    if (owner === 'guest' || activeOwner.current !== owner || !navigator.onLine) return;
    setStatus((previous) => ({ owner, syncing: true, issue: previous.owner === owner ? previous.issue : undefined }));
    try {
      await syncAccount(owner);
      if (activeOwner.current === owner) {
        setError('');
        setStatus({ owner, syncing: false });
      }
    } catch (error) {
      reportFailure(error, 'Sync failed. Changes remain saved on this device.');
    } finally {
      if (activeOwner.current === owner) setStatus((previous) => ({ ...previous, syncing: false }));
    }
  }, [owner, activeOwner, setError, reportFailure]);

  useEffect(() => {
    if (owner === 'guest' || !online || syncIssue) return;
    const timer = window.setTimeout(() => { void sync(); }, 1000);
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, 60_000);
    return () => { clearTimeout(timer); clearInterval(refresh); };
  }, [owner, online, pendingCount, sync, syncIssue]);

  return { syncing: current?.syncing ?? false, syncIssue, sync, resetSync, reportFailure };
}
