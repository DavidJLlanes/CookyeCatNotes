import { registerSW } from 'virtual:pwa-register';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Nothing being edited: switch to the new version straight away.
      if (!useUi.getState().editor) {
        void update(true);
        return;
      }
      useUi.getState().toast(t.toast.updateReady, { label: t.toast.reload, run: () => void update(true) });
    },
  });
}
