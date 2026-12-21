/** Update the app shell only. Account data, queued commands and credentials are untouched. */
export async function reloadUpdatedApp() {
  if (!navigator.onLine) throw new Error('Connect to the internet before checking for an update.');
  if (!('serviceWorker' in navigator)) { window.location.reload(); return; }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) { window.location.reload(); return; }
  // update() starts installation; it does not wait for the new worker to become ready.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Could not finish checking for an update. Reconnect and try again.')), 20000);
    registration.update().then(() => { clearTimeout(timer); resolve(); }, () => { clearTimeout(timer); reject(new Error('Could not check for an update. Reconnect and try again.')); });
  });
  const installing = registration.installing;
  if (installing && installing.state !== 'installed' && installing.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => { clearTimeout(timer); installing.removeEventListener('statechange', changed); if (error) reject(error); else resolve(); };
      const changed = () => {
        if (installing.state === 'installed' || installing.state === 'activated') finish();
        else if (installing.state === 'redundant') finish(new Error('The update could not be installed. Keep this page open and try again.'));
      };
      const timer = setTimeout(() => finish(new Error('The update is taking longer than expected. Try again shortly.')), 20000);
      installing.addEventListener('statechange', changed); changed();
    });
  }
  const waiting = registration.waiting;
  if (!waiting) { window.location.reload(); return; }
  await new Promise<void>((resolve, reject) => {
    const changed = () => { clearTimeout(timer); navigator.serviceWorker.removeEventListener('controllerchange', changed); window.location.reload(); resolve(); };
    const timer = setTimeout(() => { navigator.serviceWorker.removeEventListener('controllerchange', changed); reject(new Error('The update is ready but could not take over. Close your other Growth OS tabs, then try again.')); }, 10000);
    navigator.serviceWorker.addEventListener('controllerchange', changed);
    waiting.postMessage({ type: 'SKIP_WAITING' });
  });
}
