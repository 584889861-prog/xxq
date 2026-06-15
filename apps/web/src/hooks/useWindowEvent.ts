import { useEffect } from 'react';

export function useWindowEvent<K extends keyof WindowEventMap>(
  eventName: K,
  listener: (event: WindowEventMap[K]) => void,
  enabled = true,
  options?: AddEventListenerOptions,
) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return undefined;
    }

    window.addEventListener(eventName, listener, options);
    return () => window.removeEventListener(eventName, listener, options);
  }, [enabled, eventName, listener, options]);
}
