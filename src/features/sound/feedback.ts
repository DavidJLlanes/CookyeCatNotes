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

/** Plays the matching sound and haptic, honouring the user's settings. */
export function feedback(name: SoundName): void {
  const { sounds, haptics } = useSettings.getState();
  if (sounds) playSound(name);
  const pattern = VIBRATION[name];
  if (haptics && pattern !== undefined && 'vibrate' in navigator) navigator.vibrate(pattern);
}
