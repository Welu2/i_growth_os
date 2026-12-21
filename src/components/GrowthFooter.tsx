import type { GrowthController } from '../app/useGrowth';
import { PwaStatus } from '../features/PwaStatus';
import './GrowthFooter.css';

export function GrowthFooter({ app }: { app: GrowthController }) {
  const connection = !app.online ? 'Offline' : app.owner === 'guest' ? 'Saved on this device' : app.syncIssue ? 'Sync paused · update needed' : app.syncing ? 'Syncing…' : app.pending.length ? `${app.pending.length} pending` : app.lastSynced ? 'Synced' : 'Not synced yet';
  return <footer className="growth-footer">
    <div className="footer-utilities"><PwaStatus activeSession={app.state!.sessions.some((s) => s.endedAt === null)} pendingChanges={app.pending.length > 0} /><span className="connection"><span className={`status-dot ${app.online ? '' : 'offline'}`} />{connection}</span></div>
  </footer>;
}
