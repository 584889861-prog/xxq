import { describe, expect, it } from 'vitest';
import {
  getNavigationLabel,
  getViewNameFromPathname,
  getViewPath,
  MOBILE_NAVIGATION_ITEMS,
  SIDEBAR_NAVIGATION_ITEMS,
} from './navigation';

describe('navigation learning center route', () => {
  it('exposes the learning center as a routed study entry', () => {
    expect(getViewPath('learning')).toBe('/learning');
    expect(getViewNameFromPathname('/learning')).toBe('learning');
    expect(getNavigationLabel('learning')).toBe('学习中心');
    expect(MOBILE_NAVIGATION_ITEMS.some((item) => item.key === 'learning')).toBe(true);
    expect(JSON.stringify(SIDEBAR_NAVIGATION_ITEMS)).toContain('学习中心');
  });
});
