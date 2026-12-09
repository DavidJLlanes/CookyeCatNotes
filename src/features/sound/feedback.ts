import { useSettings } from '@/features/settings/settingsStore';
import { playSound, type SoundName } from './soundEngine';

const VIBRATION: Partial<Record<SoundName, number | number[]>> = {
  tap: 6,
  soft: 4,
  pick: 8,
  pop: 12,
  toggle: [6, 30, 6],
  drop: 14,
  trash: [10, 40, 16],
};

/** Subtle: the field spans ±0.6 so nothing ever sounds one-eared. */
const PAN_WIDTH = 0.6;

function panOf(at?: Element | number | null): number {
  if (at == null || typeof window === 'undefined') return 0;
  let x: number;
  if (typeof at === 'number') x = at;
  else {
    const r = at.getBoundingClientRect();
    x = r.left + r.width / 2;
  }
  return ((x / Math.max(1, window.innerWidth)) * 2 - 1) * PAN_WIDTH;
}

/**
 * Plays the matching sound and haptic, honouring the user's settings.
 * `at` (an element or a screen x) places the sound where it happened.
 */
export function feedback(name: SoundName, at?: Element | number | null): void {
  const { sounds, haptics } = useSettings.getState();
  if (sounds) playSound(name, panOf(at));
  const pattern = VIBRATION[name];
  if (haptics && pattern !== undefined && 'vibrate' in navigator) navigator.vibrate(pattern);
}
