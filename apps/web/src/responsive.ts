import { Grid } from 'antd';

export const MOBILE_BREAKPOINT_PX = 768;

export function useIsMobile(): boolean {
  const breakpointMatches = Grid.useBreakpoint();
  const hasMatchedBreakpoint = Object.values(breakpointMatches).some(Boolean);
  return hasMatchedBreakpoint && breakpointMatches.md !== true;
}
