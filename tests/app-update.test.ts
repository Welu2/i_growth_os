import { afterEach, expect, it, vi } from 'vitest';
import { applyUpdateOnLoad, reloadUpdatedApp } from '../src/services/appUpdate';

function browser() {
  const reload = vi.fn();
  const worker = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() });
  const registration = { active: {} as object | null, update: vi.fn(async () => undefined), waiting: null as typeof worker | null, installing: null as typeof worker | null };
  const serviceWorker = Object.assign(new EventTarget(), { getRegistration: vi.fn(async () => registration) });
  vi.stubGlobal('navigator', { onLine: true, serviceWorker });
  vi.stubGlobal('window', { location: { reload } });
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
  return { reload, worker, registration, serviceWorker };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('checks the current service worker and activates a waiting update before reloading', async () => {
  const b = browser(); b.registration.waiting = b.worker;
  const action = reloadUpdatedApp(); await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
  expect(b.registration.update).toHaveBeenCalledOnce(); expect(b.reload).not.toHaveBeenCalled();
  b.serviceWorker.dispatchEvent(new Event('controllerchange')); await action; expect(b.reload).toHaveBeenCalledOnce();
});

it('automatically activates a ready update once and prevents a startup reload loop', async () => {
  const b = browser(); b.registration.waiting = b.worker;
  sessionStorage.setItem('unrelated-draft', 'keep me');
  const action = applyUpdateOnLoad();
  await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
  expect(b.registration.update).not.toHaveBeenCalled();
  b.worker.state = 'activated'; b.worker.dispatchEvent(new Event('statechange'));
  expect(await action).toBe(true); expect(b.reload).toHaveBeenCalledOnce();
  expect(await applyUpdateOnLoad()).toBe(false);
  expect(b.reload).toHaveBeenCalledOnce(); expect(b.worker.postMessage).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem('unrelated-draft')).toBe('keep me');
});

it('waits for a newly discovered update to install before automatic activation', async () => {
  const b = browser(); b.worker.state = 'installing';
  b.registration.update.mockImplementationOnce(async () => { b.registration.installing = b.worker; });
  const action = applyUpdateOnLoad();
  await vi.waitFor(() => expect(b.registration.update).toHaveBeenCalledOnce());
  expect(b.worker.postMessage).not.toHaveBeenCalled();
  b.registration.waiting = b.worker; b.worker.state = 'installed'; b.worker.dispatchEvent(new Event('statechange'));
  await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledOnce());
  b.worker.state = 'activated'; b.worker.dispatchEvent(new Event('statechange'));
  expect(await action).toBe(true); expect(b.reload).toHaveBeenCalledOnce();
});

it('opens unchanged, first-visit and offline apps without reloading', async () => {
  const b = browser();
  expect(await applyUpdateOnLoad()).toBe(false); expect(b.registration.update).toHaveBeenCalledOnce();
  b.registration.active = null;
  expect(await applyUpdateOnLoad()).toBe(false); expect(b.registration.update).toHaveBeenCalledOnce();
  vi.stubGlobal('navigator', { onLine: false, serviceWorker: b.serviceWorker });
  expect(await applyUpdateOnLoad()).toBe(false); expect(b.serviceWorker.getRegistration).toHaveBeenCalledTimes(3);
  vi.stubGlobal('navigator', { onLine: true });
  expect(await applyUpdateOnLoad()).toBe(false); expect(b.reload).not.toHaveBeenCalled();
});

it('applies an already downloaded update offline without another network request', async () => {
  const b = browser(); b.registration.waiting = b.worker;
  vi.stubGlobal('navigator', { onLine: false, serviceWorker: b.serviceWorker });
  const action = applyUpdateOnLoad();
  await vi.waitFor(() => expect(b.worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
  b.worker.state = 'activated'; b.worker.dispatchEvent(new Event('statechange'));
  expect(await action).toBe(true); expect(b.reload).toHaveBeenCalledOnce();
  expect(b.registration.update).not.toHaveBeenCalled();
});

it('keeps the cached app usable when checking fails or loop-guard storage is blocked', async () => {
  const b = browser(); b.registration.update.mockRejectedValueOnce(new Error('Offline server'));
  expect(await applyUpdateOnLoad()).toBe(false);
  b.registration.waiting = b.worker;
  vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('Storage denied'); } });
  expect(await applyUpdateOnLoad()).toBe(false);
  expect(b.worker.postMessage).not.toHaveBeenCalled(); expect(b.reload).not.toHaveBeenCalled();
});

it('does not activate late updates after the startup deadline has released the form', async () => {
  vi.useFakeTimers(); const b = browser();
  const check = Promise.withResolvers<void>(); b.registration.update.mockReturnValueOnce(check.promise);
  const action = applyUpdateOnLoad(); await vi.advanceTimersByTimeAsync(6000);
  expect(await action).toBe(false);
  b.registration.waiting = b.worker; check.resolve(); await vi.runAllTimersAsync();
  expect(b.worker.postMessage).not.toHaveBeenCalled(); expect(b.reload).not.toHaveBeenCalled();
});

it('removes activation listeners on timeout and ignores late activation', async () => {
  vi.useFakeTimers(); const b = browser(); b.registration.waiting = b.worker;
  const action = applyUpdateOnLoad(); await vi.advanceTimersByTimeAsync(6000);
  expect(await action).toBe(false);
  b.worker.state = 'activated'; b.worker.dispatchEvent(new Event('statechange'));
  expect(b.reload).not.toHaveBeenCalled(); expect(sessionStorage.getItem('growth-update-reload')).toBeNull();
});

it('abandons an installation that becomes redundant', async () => {
  const b = browser(); b.worker.state = 'installing'; b.registration.installing = b.worker;
  const action = applyUpdateOnLoad(); await vi.waitFor(() => expect(b.registration.update).toHaveBeenCalledOnce());
  b.worker.state = 'redundant'; b.worker.dispatchEvent(new Event('statechange'));
  expect(await action).toBe(false); expect(b.worker.postMessage).not.toHaveBeenCalled(); expect(b.reload).not.toHaveBeenCalled();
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
