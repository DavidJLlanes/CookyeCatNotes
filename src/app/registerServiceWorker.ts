import { registerSW } from 'virtual:pwa-register';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';

/** Update check while the app stays open. */
const CHECK_EVERY_MS = 60 * 60 * 1000;
/** Min. gap between two checks triggered by returning to the app. */
const MIN_GAP_MS = 5 * 60 * 1000;

/** Something half-written would be lost by a reload: a note, an open sheet (an agenda event…) or a field with focus. */
function busy(): boolean {
  const field = document.activeElement;
  return (
    Boolean(useUi.getState().editor) ||
    document.querySelector('[role="dialog"]') !== null ||
    (field instanceof HTMLElement && (field.isContentEditable || field.matches('input, textarea, select')))
  );
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  let pending = false;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Nothing being written: switch to the new version straight away.
      if (!busy()) {
        void update(true);
        return;
      }
      // Editing: offer it now, and apply it by itself as soon as the app goes
      // to the background with nothing half-written.
      pending = true;
      useUi.getState().toast(t.toast.updateReady, { label: t.toast.reload, run: () => void update(true) });
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // An installed PWA (above all on iPhone) can stay alive for days without
      // a fresh page load, so the browser never looks for a new version. Ask
      // for one whenever the app comes back to the foreground or goes online,
      // and every hour while it stays open.
      let last = Date.now();
      const check = (force = false): void => {
        if (!navigator.onLine || registration.installing) return;
        if (!force && Date.now() - last < MIN_GAP_MS) return;
        last = Date.now();
        registration.update().catch(() => undefined);
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
        else if (pending && !busy()) void update(true);
      });
      window.addEventListener('online', () => check(true));
      window.setInterval(() => check(true), CHECK_EVERY_MS);
    },
  });
}
