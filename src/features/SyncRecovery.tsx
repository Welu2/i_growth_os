import { useState } from 'react';
import type { GrowthController } from '../app/useGrowth';
import { reloadUpdatedApp } from '../services/appUpdate';
import './SyncRecovery.css';

export function SyncRecovery({ app }: { app: GrowthController }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!app.syncIssue) return null;
  const serverOlder = app.syncIssue.serverOlder;
  async function update() {
    if (!window.confirm('Reload to update Growth OS? Save any open form drafts first. Saved progress and unsynced changes will stay on this device.')) return;
    setBusy(true); setError('');
    try { await reloadUpdatedApp(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The update could not be checked. Reconnect and try again.'); }
    finally { setBusy(false); }
  }
  return <section className="sync-recovery" aria-labelledby="sync-recovery-heading" role="alert">
    <h2 id="sync-recovery-heading">{serverOlder ? 'The account service needs an update' : 'Update Growth OS to reconnect'}</h2>
    <p>{serverOlder ? 'This app is newer than the account service. The site owner needs to deploy the matching backend.' : 'This app and the account service use different versions. Reload the latest app, then retry syncing.'}</p>
    <p>Saved progress and unsynced changes stay on this device. Automatic sync is paused. Keep browser storage intact.</p>
    <div className="button-row">{!serverOlder && <button className="primary-button" disabled={busy || !app.online || app.syncing} onClick={() => void update()}>{busy ? 'Checking for an update…' : 'Update and reload'}</button>}<button className="secondary-button" disabled={busy || app.syncing || !app.online} onClick={() => void app.sync()}>{app.syncing ? 'Checking connection…' : 'Retry sync'}</button></div>
    {!app.online && <p>Reconnect to update or sync. Your saved data is still here.</p>}
    {error && <p className="error">{error}</p>}
    {!serverOlder && <p className="fine-print">If updating does not resolve this, the site owner needs to publish matching app and API versions.</p>}
  </section>;
}
