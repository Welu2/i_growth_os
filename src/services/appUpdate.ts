const AUTO_RELOAD_KEY = 'growth-update-reload';
const STARTUP_WAIT_MS = 6000;

function beforeDeadline<T>(operation: Promise<T>, deadline: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Update check timed out.')), Math.max(0, deadline - Date.now()));
    operation.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

function waitForWorker(worker: ServiceWorker, states: ServiceWorkerState[], deadline: number, start?: () => void) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      worker.removeEventListener('statechange', changed);
      if (error) reject(error); else resolve();
    };
    const changed = () => {
      if (states.includes(worker.state)) finish();
      else if (worker.state === 'redundant') finish(new Error('Update installation failed.'));
    };
    const timer = setTimeout(() => finish(new Error('Update activation timed out.')), Math.max(0, deadline - Date.now()));
    worker.addEventListener('statechange', changed);
    try { start?.(); changed(); } catch { finish(new Error('Could not activate update.')); }
  });
}

/** Called once before forms mount, never while someone is editing in this tab. */
export async function applyUpdateOnLoad(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  let marked = false;
  try {
    // One automatic reload per startup cycle. Unavailable storage disables it.
    const previous = Number(sessionStorage.getItem(AUTO_RELOAD_KEY));
    sessionStorage.removeItem(AUTO_RELOAD_KEY);
    if (previous > 0 && Date.now() - previous < 30_000) return false;
    const deadline = Date.now() + STARTUP_WAIT_MS;
    const registration = await beforeDeadline(navigator.serviceWorker.getRegistration(), deadline);
    if (!registration?.active) return false;
    if (!registration.waiting) {
      if (!navigator.onLine) return false;
      await beforeDeadline(registration.update(), deadline);
      if (registration.installing) await waitForWorker(registration.installing, ['installed', 'activated'], deadline);
    }
    const waiting = registration.waiting;
    if (!waiting || Date.now() >= deadline) return false;
    sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
    marked = true;
    await waitForWorker(waiting, ['activated'], deadline, () => waiting.postMessage({ type: 'SKIP_WAITING' }));
    window.location.reload();
    return true;
  } catch {
    // Slow/offline/failed checks keep the cached app usable. No late reloads.
    if (marked) { try { sessionStorage.removeItem(AUTO_RELOAD_KEY); } catch { /* Storage may have become unavailable. */ } }
    return false;
  }
}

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
