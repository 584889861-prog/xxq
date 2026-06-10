import { useEffect } from 'react';

export function useWindowEvent<K extends keyof WindowEventMap>(
  eventName: K,
  listener: (event: WindowEventMap[K]) => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return undefined;
    }

    window.addEventListener(eventName, listener);
    return () => window.removeEventListener(eventName, listener);
  }, [enabled, eventName, listener]);
}
