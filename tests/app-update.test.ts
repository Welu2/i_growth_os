import { afterEach, expect, it, vi } from 'vitest';
import { reloadUpdatedApp } from '../src/services/appUpdate';

function browser() {
  const reload = vi.fn();
  const worker = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() });
  const registration = { update: vi.fn(async () => undefined), waiting: null as typeof worker | null, installing: null as typeof worker | null };
  const serviceWorker = Object.assign(new EventTarget(), { getRegistration: vi.fn(async () => registration) });
  vi.stubGlobal('navigator', { onLine: true, serviceWorker });
  vi.stubGlobal('window', { location: { reload } });
  return { reload, worker, registration, serviceWorker };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('checks the current service worker and activates a waiting update before reloading', async () => {
  const b = browser(); b.registration.waiting = b.worker;
  const action = reloadUpdatedApp(); await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
  expect(b.registration.update).toHaveBeenCalledOnce(); expect(b.reload).not.toHaveBeenCalled();
  b.serviceWorker.dispatchEvent(new Event('controllerchange')); await action; expect(b.reload).toHaveBeenCalledOnce();
});
it('waits for installation before activating, and does not clear stored data', async () => {
  const b = browser(); b.worker.state = 'installing'; b.registration.installing = b.worker;
  const action = reloadUpdatedApp(); await vi.waitFor(() => expect(b.registration.update).toHaveBeenCalledOnce());
  expect(b.reload).not.toHaveBeenCalled(); expect(b.worker.postMessage).not.toHaveBeenCalled();
  b.registration.waiting = b.worker; b.worker.state = 'installed'; b.worker.dispatchEvent(new Event('statechange'));
  await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledOnce());
  b.serviceWorker.dispatchEvent(new Event('controllerchange')); await action;
  expect(b.reload).toHaveBeenCalledOnce();
});
it('reloads an ordinary tab or a tab with no waiting update', async () => {
  const b = browser(); await reloadUpdatedApp(); expect(b.reload).toHaveBeenCalledOnce();
  vi.stubGlobal('navigator', { onLine: true }); await reloadUpdatedApp(); expect(b.reload).toHaveBeenCalledTimes(2);
});
it('keeps the page open when offline or the update check fails', async () => {
  const b = browser(); vi.stubGlobal('navigator', { onLine: false });
  await expect(reloadUpdatedApp()).rejects.toThrow('Connect to the internet');
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: b.serviceWorker });
  b.registration.update.mockRejectedValueOnce(new Error('Network failure'));
  await expect(reloadUpdatedApp()).rejects.toThrow('Could not check'); expect(b.reload).not.toHaveBeenCalled();
});
it('stops waiting when update checking or activation hangs, without reloading', async () => {
  vi.useFakeTimers(); const b = browser(); b.registration.update.mockImplementationOnce(() => new Promise(() => {}));
  const check = expect(reloadUpdatedApp()).rejects.toThrow('Could not finish checking'); await vi.advanceTimersByTimeAsync(20000); await check;
  b.registration.waiting = b.worker;
  const activation = expect(reloadUpdatedApp()).rejects.toThrow('Close your other Growth OS tabs'); await vi.advanceTimersByTimeAsync(10000); await activation;
  b.serviceWorker.dispatchEvent(new Event('controllerchange')); expect(b.reload).not.toHaveBeenCalled();
});
