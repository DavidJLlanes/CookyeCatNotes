import { registerSW } from 'virtual:pwa-register';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      useUi.getState().toast(t.toast.updateReady, { label: t.toast.reload, run: () => void update(true) });
    },
  });
}
