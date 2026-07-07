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

  it('exposes AI trainer question bank as a visible sidebar action', () => {
    const practiceGroup = SIDEBAR_NAVIGATION_ITEMS.find((item) => item.key === 'practiceGroup');
    const practiceChildren = practiceGroup?.children ?? [];

    expect(practiceChildren.map((item) => item.key).slice(0, 3)).toEqual([
      'learning',
      'practice',
      'practice-ai-trainer',
    ]);
    expect(getSidebarActionKey('practice-ai-trainer')).toBe('practice-ai-trainer');
  });
});
