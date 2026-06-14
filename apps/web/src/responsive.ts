import { Grid } from 'antd';

export const MOBILE_BREAKPOINT_PX = 768;

export function useIsMobile(): boolean {
  const breakpointMatches = Grid.useBreakpoint();
  const hasMatchedBreakpoint = Object.values(breakpointMatches).some(Boolean);
  if (hasMatchedBreakpoint) {
    return breakpointMatches.md !== true;
  }
  return typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT_PX : false;
}
