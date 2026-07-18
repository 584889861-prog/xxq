import { describe, expect, it } from 'vitest';
import {
  getNavigationLabel,
  getSidebarActionKey,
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

  it('uses practice as the direct AI trainer entry on desktop and mobile', () => {
    const practiceGroup = SIDEBAR_NAVIGATION_ITEMS.find((item) => item.key === 'practiceGroup');
    const practiceChildren = practiceGroup?.children ?? [];

    expect(practiceChildren.map((item) => item.key).slice(0, 2)).toEqual(['learning', 'practice']);
    expect(MOBILE_NAVIGATION_ITEMS.some((item) => item.key === 'practice')).toBe(true);
    expect(MOBILE_NAVIGATION_ITEMS.find((item) => item.key === 'practice')?.label).toBe('人工智能刷题');
    expect(JSON.stringify(SIDEBAR_NAVIGATION_ITEMS)).not.toContain('practice-ai-trainer');
    expect(getNavigationLabel('practice')).toBe('人工智能刷题');
    expect(getSidebarActionKey('practice-ai-trainer')).toBeNull();
  });
});
