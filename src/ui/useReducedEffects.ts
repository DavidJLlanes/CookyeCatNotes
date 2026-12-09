import { useSettings } from '@/features/settings/settingsStore';
import { useMediaQuery } from './useMediaQuery';

export function useReducedEffects(): boolean {
  const preference = useSettings((s) => s.reducedMotion);
  return useMediaQuery('(prefers-reduced-motion: reduce)') || preference;
}
