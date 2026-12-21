// Capture the one-use browser prompt before the settings sheet is loaded.
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pending: InstallPrompt | undefined;
let installed = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    pending = event as InstallPrompt;
    installed = false;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    pending = undefined;
    installed = true;
    notify();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function installState() {
  return installed ? 'installed' : pending ? 'ready' : 'manual';
}

export async function requestInstall() {
  const event = pending;
  if (!event) return 'manual';
  pending = undefined;
  notify();
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } catch {
    return 'manual';
  }
}
