import { useCallback, useSyncExternalStore } from 'react';

/** The web app's phone layout: below Tailwind's md breakpoint (768px). */
export const PHONE_QUERY = '(max-width: 767.98px)';

/** Whether a CSS media query matches, kept live. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  );
}
