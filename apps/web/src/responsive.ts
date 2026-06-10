import { configResponsive, useResponsive } from 'ahooks';

export const MOBILE_BREAKPOINT_PX = 760;

const DESKTOP_BREAKPOINT_PX = MOBILE_BREAKPOINT_PX + 1;
const RESPONSIVE_BREAKPOINTS = {
  mobile: 0,
  desktop: DESKTOP_BREAKPOINT_PX,
} as const;

configResponsive(RESPONSIVE_BREAKPOINTS);

export function useIsMobile(): boolean {
  const responsiveInfo = useResponsive();

  return !responsiveInfo.desktop;
}
