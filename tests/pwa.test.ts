import { afterEach, expect, it, vi } from 'vitest';
import { createPwaService } from '../src/services/pwa';

const services: ReturnType<typeof createPwaService>[] = [];
function browser() {
  vi.useFakeTimers();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { readyState: 'complete', hidden: false });
  const display = Object.assign(new EventTarget(), { matches: false });
  const worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: vi.fn() });
  const registration = Object.assign(new EventTarget(), { active: null as typeof worker | null, installing: worker as typeof worker | null, waiting: null as typeof worker | null, update: vi.fn(async () => undefined) });
  const serviceWorker = { register: vi.fn(async () => registration), getRegistration: vi.fn(async (): Promise<typeof registration | undefined> => undefined) };
  const navigator = { onLine: true, serviceWorker };
  vi.stubGlobal('window', window); vi.stubGlobal('document', document); vi.stubGlobal('navigator', navigator); vi.stubGlobal('matchMedia', () => display);
  const pwa = createPwaService(); services.push(pwa);
  return { window, document, display, worker, registration, serviceWorker, navigator, pwa };
}
afterEach(() => { services.splice(0).forEach((service) => service.dispose()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('retains an early install event across subscribers and consumes it once from a click', async () => {
  const b = browser(); b.pwa.captureInstall(); b.pwa.captureInstall();
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => undefined), userChoice: Promise.resolve({ outcome: 'dismissed' }) });
  b.window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(b.pwa.getSnapshot().canInstall).toBe(true);
  const listener = vi.fn(); const unsubscribe = b.pwa.subscribe(listener); unsubscribe();
  const choice = b.pwa.install(); expect(event.prompt).toHaveBeenCalledOnce();
  expect(await choice).toBe('dismissed'); expect(await b.pwa.install()).toBe('unavailable');
  expect(listener).not.toHaveBeenCalled();
  b.window.dispatchEvent(new Event('appinstalled')); expect(b.pwa.getSnapshot().installed).toBe(true);
});

it('recognizes standalone display and never prompts again', async () => {
  const b = browser(); b.display.matches = true; b.pwa.captureInstall();
  expect(b.pwa.getSnapshot().installed).toBe(true); expect(await b.pwa.install()).toBe('unavailable');
});

it('starts once after page load and only marks offline ready after activation', async () => {
  const b = browser(); b.document.readyState = 'loading'; b.pwa.startOffline(); b.pwa.startOffline();
  expect(b.serviceWorker.register).not.toHaveBeenCalled();
  b.window.dispatchEvent(new Event('load')); await vi.advanceTimersByTimeAsync(0);
  expect(b.serviceWorker.register).toHaveBeenCalledExactlyOnceWith('/sw.js', { scope: '/', updateViaCache: 'none' });
  expect(b.pwa.getSnapshot().offline).toBe('preparing');
  b.worker.state = 'activated'; b.registration.active = b.worker; b.registration.installing = null; b.worker.dispatchEvent(new Event('statechange'));
  expect(b.pwa.getSnapshot().offline).toBe('ready');
});

it('retries interrupted setup after reconnect, without a reload or overlapping downloads', async () => {
  const b = browser(); b.serviceWorker.register.mockRejectedValueOnce(new Error('network'));
  b.pwa.startOffline(); await vi.advanceTimersByTimeAsync(0);
  expect(b.pwa.getSnapshot().offline).toBe('retrying');
  b.navigator.onLine = false; await vi.advanceTimersByTimeAsync(15000);
  expect(b.serviceWorker.register).toHaveBeenCalledOnce();
  b.navigator.onLine = true; b.window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0);
  expect(b.serviceWorker.register).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(300_000);
  b.window.dispatchEvent(new Event('online')); b.document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0);
  expect(b.serviceWorker.register).toHaveBeenCalledTimes(2); expect(b.registration.update).not.toHaveBeenCalled();
  expect(b.worker.postMessage).not.toHaveBeenCalled();
});

it('recognizes cached offline readiness and checks on return without repeated network calls', async () => {
  const b = browser(); b.registration.active = b.worker; b.registration.installing = null;
  b.serviceWorker.getRegistration.mockResolvedValue(b.registration); b.navigator.onLine = false;
  b.pwa.startOffline(); await vi.advanceTimersByTimeAsync(0);
  expect(b.pwa.getSnapshot().offline).toBe('ready'); expect(b.serviceWorker.register).not.toHaveBeenCalled();
  b.navigator.onLine = true; b.window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0);
  expect(b.registration.update).toHaveBeenCalledOnce();
  b.document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0);
  expect(b.registration.update).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(300_000);
  b.registration.waiting = b.worker; b.document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0);
  expect(b.pwa.getSnapshot().updateReady).toBe(true); expect(b.worker.postMessage).not.toHaveBeenCalled();
});

it('retries a failed precache installation and cancels listeners on disposal', async () => {
  const b = browser(); b.pwa.startOffline(); await vi.advanceTimersByTimeAsync(0);
  b.worker.state = 'redundant'; b.registration.installing = null; b.worker.dispatchEvent(new Event('statechange'));
  expect(b.pwa.getSnapshot().offline).toBe('retrying');
  await vi.advanceTimersByTimeAsync(15000); expect(b.serviceWorker.register).toHaveBeenCalledTimes(2);
  b.pwa.dispose(); b.window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(300_000);
  expect(b.serviceWorker.register).toHaveBeenCalledTimes(2);
});

it('backs off persistent failures and skips work while hidden', async () => {
  const b = browser(); b.serviceWorker.register.mockRejectedValue(new Error('network'));
  b.pwa.startOffline(); await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(15000); expect(b.serviceWorker.register).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(29999); expect(b.serviceWorker.register).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1); expect(b.serviceWorker.register).toHaveBeenCalledTimes(3);
  b.document.hidden = true; await vi.advanceTimersByTimeAsync(60000);
  expect(b.serviceWorker.register).toHaveBeenCalledTimes(3);
  b.document.hidden = false; b.document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0);
  expect(b.serviceWorker.register).toHaveBeenCalledTimes(4);
});
