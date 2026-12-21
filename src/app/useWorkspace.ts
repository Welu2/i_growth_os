import { useEffect, useState, type RefObject } from 'react';
import { observeWorkspace, type WorkspaceSnapshot } from '../data/observations';
import type { Pending } from '../data/database';

const NO_PENDING: Pending[] = [];

export function useWorkspace(owner: string, activeOwner: RefObject<string>, setError: (message: string) => void) {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>();

  useEffect(() => observeWorkspace(owner, {
    next: (next) => {
      if (activeOwner.current === owner) setSnapshot(next);
    },
    error: () => {
      if (activeOwner.current === owner) {
        setError('Your saved data could not be opened. Try allowing browser storage; do not clear it if you need to recover progress.');
      }
    },
  }), [owner, activeOwner, setError]);

  // Hide the previous owner immediately, before the next subscription has loaded.
  const current = snapshot?.owner === owner ? snapshot : undefined;
  return { document: current?.document, pending: current?.pending ?? NO_PENDING };
}
