interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
interface PwaState {
  installed: boolean;
  canInstall: boolean;
  offline: 'preparing' | 'ready' | 'retrying' | 'unsupported';
  updateReady: boolean;
}

/** One lifecycle for the whole page, including welcome/auth screens. No account data. */
export function createPwaService() {
  let state: PwaState = { installed: false, canInstall: false, offline: 'preparing', updateReady: false };
  const listeners = new Set<() => void>();
  const cleanup: (() => void)[] = [];
  const watched = new WeakSet<ServiceWorker>();
  let prompt: InstallEvent | null = null;
  let registration: ServiceWorkerRegistration | undefined;
  let listening = false, started = false, disposed = false, busy = false, initialized = false;
  let lastCheck = 0, failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const emit = (change: Partial<PwaState>) => {
    if (disposed) return;
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const listen = (target: EventTarget, type: string, callback: EventListener) => {
    target.addEventListener(type, callback);
    cleanup.push(() => target.removeEventListener(type, callback));
  };
  const failed = () => {
    if (disposed) return;
    emit({ offline: registration?.active ? 'ready' : 'retrying' });
    clearTimeout(retry);
    // Back off to five minutes; reconnect can retry sooner. Never reload open forms.
    retry = setTimeout(() => void check(true), Math.min(300_000, 15_000 * 2 ** Math.min(failures++, 5)));
  };
  const inspect = () => {
    if (!registration || disposed) return;
    emit({ updateReady: Boolean(registration.waiting), offline: registration.active ? 'ready' : 'preparing' });
    const worker = registration.installing;
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    const changed = () => {
      if (disposed) return;
      if (worker.state === 'redundant') {
        if (!registration?.active) registration = undefined;
        failed(); return;
      }
      emit({
        updateReady: Boolean(registration?.waiting),
        offline: registration?.active || worker.state === 'activated' ? 'ready' : 'preparing',
      });
      if (worker.state === 'activated' || worker.state === 'installed') {
        failures = 0;
        clearTimeout(retry);
      }
    };
    listen(worker, 'statechange', changed);
    changed();
  };
  async function check(force = false) {
    if (disposed || !initialized || busy || document.hidden) return;
    if (!navigator.onLine) {
      if (!registration?.active) emit({ offline: 'retrying' });
      return;
    }
    if (!force && Date.now() - lastCheck < 300_000) return;
    if (registration?.installing) return; // Let slow downloads finish, without parallel attempts.
    busy = true;
    lastCheck = Date.now();
    clearTimeout(retry);
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
        if (disposed) return;
        listen(registration, 'updatefound', inspect);
      } else if (!registration.waiting) {
        await registration.update();
      }
      inspect();
    } catch {
      // A failed first installation can remove its registration entirely.
      if (!registration?.active) registration = undefined;
      failed();
    }
    finally { busy = false; }
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    captureInstall() {
      if (listening) return;
      listening = true;
      const display = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
      const standalone = () => emit({ installed: display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone) });
      standalone();
      listen(display, 'change', standalone);
      listen(window, 'beforeinstallprompt', (event) => {
        event.preventDefault();
        prompt = event as InstallEvent;
        emit({ canInstall: true });
      });
      listen(window, 'appinstalled', () => { prompt = null; emit({ installed: true, canInstall: false }); });
    },
    startOffline() {
      if (started || disposed) return;
      started = true;
      if (!('serviceWorker' in navigator)) { emit({ offline: 'unsupported' }); return; }
      listen(window, 'online', () => void check(state.offline === 'retrying'));
      listen(document, 'visibilitychange', () => { if (!document.hidden) void check(state.offline === 'retrying'); });
      const initialize = async () => {
        if (initialized || disposed) return;
        try {
          registration = await navigator.serviceWorker.getRegistration();
          if (disposed) return;
          initialized = true;
          if (registration) { listen(registration, 'updatefound', inspect); inspect(); }
          if (registration?.active && navigator.onLine) lastCheck = Date.now();
          // Existing workers were checked by applyUpdateOnLoad. Avoid a duplicate download.
          if (!registration?.active && !registration?.installing) await check(true);
        } catch { initialized = true; failed(); }
      };
      // Wait for initial resources, so offline preparation doesn't delay the first screen.
      if (document.readyState === 'complete') void initialize();
      else listen(window, 'load', () => void initialize());
    },
    async install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
      const event = prompt;
      if (!event || state.installed) return 'unavailable';
      prompt = null;
      emit({ canInstall: false });
      try {
        // Must run directly in the click handler, before any await.
        await event.prompt();
        return (await event.userChoice).outcome;
      } catch { return 'unavailable'; }
    },
    dispose() {
      disposed = true;
      clearTimeout(retry);
      cleanup.forEach((remove) => remove());
      listeners.clear();
    },
  };
}

export const pwa = createPwaService();
