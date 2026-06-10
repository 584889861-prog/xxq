import { useEffect, useState } from 'react';

export const MOBILE_BREAKPOINT_PX = 760;

const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX}px)`;
const MEDIA_QUERY_CHANGE_EVENT = 'change';

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(getIsMobileViewport);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const mobileMediaQueryList = window.matchMedia(MOBILE_MEDIA_QUERY);
    function handleMobileViewportChange(event: MediaQueryListEvent) {
      setIsMobile(event.matches);
    }

    setIsMobile(mobileMediaQueryList.matches);
    mobileMediaQueryList.addEventListener(MEDIA_QUERY_CHANGE_EVENT, handleMobileViewportChange);

    return () => {
      mobileMediaQueryList.removeEventListener(MEDIA_QUERY_CHANGE_EVENT, handleMobileViewportChange);
    };
  }, []);

  return isMobile;
}

function getIsMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}
