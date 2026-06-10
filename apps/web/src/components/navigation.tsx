
import {
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  EditOutlined,
  PlayCircleOutlined,
  StarOutlined,
} from '@ant-design/icons';
import type { NavigationItem, ViewName } from '../types';

const VIEW_PATHS: Record<ViewName, string> = {
  dashboard: '/dashboard',
  practice: '/practice',
  wrong: '/wrong',
  favorite: '/favorite',
  exam: '/exam',
  stats: '/stats',
  bank: '/bank',
  plan: '/plan',
};

export const NAVIGATION_ITEMS: NavigationItem[] = [
  { key: 'dashboard', label: '工作台', icon: <BookOutlined />, priority: 'primary' },
  { key: 'practice', label: '顺序刷题', icon: <PlayCircleOutlined />, priority: 'primary' },
  { key: 'wrong', label: '错题本', icon: <CloseCircleOutlined />, priority: 'primary' },
  { key: 'favorite', label: '收藏题', icon: <StarOutlined />, priority: 'secondary' },
  { key: 'exam', label: '模拟考试', icon: <ClockCircleOutlined />, priority: 'secondary' },
  { key: 'stats', label: '数据统计', icon: <BarChartOutlined />, priority: 'secondary' },
  { key: 'bank', label: '题库管理', icon: <EditOutlined />, priority: 'secondary' },
  { key: 'plan', label: '学习计划', icon: <CalendarOutlined />, priority: 'secondary' },
];

export function getNavigationLabel(viewName: ViewName): string {
  return NAVIGATION_ITEMS.find((item) => item.key === viewName)?.label ?? '工作台';
}

export function getViewPath(viewName: ViewName): string {
  return VIEW_PATHS[viewName];
}

export function getViewNameFromPathname(pathname: string): ViewName {
  const normalizedPathname = pathname.replace(/\/+$/u, '') || '/';
  const matchedNavigationItem = NAVIGATION_ITEMS.find((item) => VIEW_PATHS[item.key] === normalizedPathname);
  return matchedNavigationItem?.key ?? 'dashboard';
}
