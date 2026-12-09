import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useSettings } from '@/features/settings/settingsStore';
import { useUi } from '@/features/shell/uiStore';
import { t } from '@/i18n';
import { platformAuthAvailable, registerPasskey, verifyPasskey } from './passkey';

/** Private notes stay open this long after a successful check. */
const UNLOCK_MS = 5 * 60 * 1000;

interface PrivacyState {
  /** Device credential id (one per device; never synced). */
  credentialId: string | null;
  unlockedUntil: number;
}

interface PrivacyActions {
  isUnlocked(): boolean;
  /** Resolves true once the device owner is verified (or already was). */
  unlock(): Promise<boolean>;
  lockNow(): void;
}

export const usePrivacy = create<PrivacyState & PrivacyActions>()(
  persist(
    (set, get) => ({
      credentialId: null,
      unlockedUntil: 0,
      isUnlocked: () => Date.now() < get().unlockedUntil,
      async unlock() {
        if (get().isUnlocked()) return true;
        if (!(await platformAuthAvailable())) {
          useUi.getState().toast(t.privacy.unsupported);
          return false;
        }
        let ok = false;
        const id = get().credentialId;
        if (id) ok = await verifyPasskey(id);
        else {
          try {
            set({ credentialId: await registerPasskey(useSettings.getState().name || 'CookyeCat') });
            ok = true;
          } catch {
            ok = false;
          }
        }
        if (ok) {
          set({ unlockedUntil: Date.now() + UNLOCK_MS });
          scheduleRelock();
        } else useUi.getState().toast(t.privacy.failed);
        return ok;
      },
      lockNow: () => set({ unlockedUntil: 0 }),
    }),
    { name: 'ccn.privacy', version: 1, partialize: ({ credentialId }) => ({ credentialId }) },
  ),
);

let relock: ReturnType<typeof setTimeout> | null = null;
function scheduleRelock(): void {
  if (relock) clearTimeout(relock);
  relock = setTimeout(() => usePrivacy.getState().lockNow(), UNLOCK_MS);
}

// Leaving the app locks private notes again.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') usePrivacy.getState().lockNow();
  });
}

/** Re-renders when the lock state changes. */
export function useUnlocked(): boolean {
  return usePrivacy((s) => s.unlockedUntil > Date.now());
}
