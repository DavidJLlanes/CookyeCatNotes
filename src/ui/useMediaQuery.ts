import { useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', notify);
      return () => mql.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const MOBILE_QUERY = '(max-width: 720px)';
export const useIsMobile = (): boolean => useMediaQuery(MOBILE_QUERY);
export const useIsTouch = (): boolean => useMediaQuery('(pointer: coarse)');
