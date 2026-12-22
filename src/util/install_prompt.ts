import {useSyncExternalStore} from 'react';

/** The event Chrome and Edge fire when the app can be installed. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

/**
 * Keeps the install offer of the browser for the "Install" button. Called
 * from the entry point, because the browser may fire the event before the
 * app is drawn.
 */
export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Shows our own button instead of the browser's discreet offer.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as {standalone?: boolean}).standalone === true
  );
}

/** iPhone and iPad have no install offer: Safari's Share menu does it. */
function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export type InstallMode = 'prompt' | 'ios' | null;

/** How the app can be installed from here, if it is not installed yet. */
export function useInstallMode(): InstallMode {
  const hasPrompt = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => deferred !== null,
  );
  if (isStandalone()) {
    return null;
  }
  if (hasPrompt) {
    return 'prompt';
  }
  return isIos() ? 'ios' : null;
}

/** Opens the browser's install window. */
export async function promptInstall() {
  const event = deferred;
  if (!event) {
    return;
  }
  await event.prompt();
  const choice = await event.userChoice;
  if (choice.outcome === 'accepted') {
    deferred = null;
    notify();
  }
}
