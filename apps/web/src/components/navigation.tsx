
import { BarChart3, Bookmark, BookOpen, CalendarDays, Edit3, Play, Timer, XCircle } from 'lucide-react';
import type { NavigationItem, ViewName } from '../types';

export const NAVIGATION_ITEMS: NavigationItem[] = [
  { key: 'dashboard', label: '工作台', icon: <BookOpen size={18} />, priority: 'primary' },
  { key: 'practice', label: '顺序刷题', icon: <Play size={18} />, priority: 'primary' },
  { key: 'wrong', label: '错题本', icon: <XCircle size={18} />, priority: 'primary' },
  { key: 'favorite', label: '收藏题', icon: <Bookmark size={18} />, priority: 'secondary' },
  { key: 'exam', label: '模拟考试', icon: <Timer size={18} />, priority: 'secondary' },
  { key: 'stats', label: '数据统计', icon: <BarChart3 size={18} />, priority: 'secondary' },
  { key: 'bank', label: '题库管理', icon: <Edit3 size={18} />, priority: 'secondary' },
  { key: 'plan', label: '学习计划', icon: <CalendarDays size={18} />, priority: 'secondary' },
];

export function getNavigationLabel(viewName: ViewName): string {
  return NAVIGATION_ITEMS.find((item) => item.key === viewName)?.label ?? '工作台';
}
