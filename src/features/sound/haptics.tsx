import { useSettings } from '@/features/settings/settingsStore';
import { isIos } from '@/features/reminders/notifications';

/**
 * Two very different haptic engines:
 * - Android (and any browser with the Vibration API): navigator.vibrate.
 * - iPhone: Safari has NO vibration API, in any version. Since iOS 17.4/18 a
 *   native `<input type="checkbox" switch>` gives a short system "tick" when
 *   the user's own finger toggles it. Apple blocked toggling it from code in
 *   iOS 26.5, so the switch must sit under the finger: <HapticLayer/> lays an
 *   invisible one over a control and the real tap produces the tick.
 */
export type HapticSupport = 'vibrate' | 'ios-tap' | 'none';

export function hapticSupport(): HapticSupport {
  if (typeof navigator === 'undefined') return 'none';
  // Desktop Chrome has navigator.vibrate but no motor: only touch devices count.
  if (typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches) return 'vibrate';
  if (isIos()) return 'ios-tap';
  return 'none';
}

const support = hapticSupport();

/** Vibration (Android). On iPhone the tick comes from <HapticLayer/> instead. */
export function vibrate(pattern: number | number[]): boolean {
  if (support !== 'vibrate') return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

/**
 * Invisible native switch covering its (positioned) parent. Only rendered on
 * iPhone with "Vibración" on. The tap still reaches the parent's handlers:
 * the label's click bubbles normally, the switch's own click is stopped.
 */
export function HapticLayer() {
  const on = useSettings((s) => s.haptics);
  if (support !== 'ios-tap' || !on) return null;
  return (
    <label
      data-haptic-layer=""
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', borderRadius: 'inherit' }}
    >
      <input
        type="checkbox"
        // React doesn't know the attribute yet: pass it lowercase.
        {...{ switch: '' }}
        tabIndex={-1}
        style={{ position: 'absolute', width: 1, height: 1, margin: 0, visibility: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      />
    </label>
  );
}
