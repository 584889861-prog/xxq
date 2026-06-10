
import {
  BranchesOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  EditOutlined,
  FieldTimeOutlined,
  FileDoneOutlined,
  FireOutlined,
  FundProjectionScreenOutlined,
  HeartOutlined,
  LineChartOutlined,
  PlayCircleOutlined,
  ReadOutlined,
  ReconciliationOutlined,
  RobotOutlined,
  ScheduleOutlined,
  SwapOutlined,
  ThunderboltOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import type { NavigationItem, ViewName } from '../types';

export type SidebarMenuActionKey =
  | 'practice-random'
  | 'practice-unattempted'
  | 'practice-high-frequency'
  | 'practice-cram-pack'
  | 'review-center'
  | 'review-smart-repeat'
  | 'review-ebbinghaus';

export interface SidebarNavigationItem {
  key: string;
  label: string;
  icon: ReactNode;
  viewName?: ViewName;
  actionKey?: SidebarMenuActionKey;
  children?: SidebarNavigationItem[];
}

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
  { key: 'dashboard', label: '工作台', icon: <DashboardOutlined />, priority: 'primary' },
  { key: 'practice', label: '顺序刷题', icon: <PlayCircleOutlined />, priority: 'primary' },
  { key: 'wrong', label: '错题本', icon: <CloseCircleOutlined />, priority: 'primary' },
  { key: 'favorite', label: '收藏题', icon: <HeartOutlined />, priority: 'secondary' },
  { key: 'exam', label: '模拟考试', icon: <FileDoneOutlined />, priority: 'secondary' },
  { key: 'stats', label: '数据统计', icon: <LineChartOutlined />, priority: 'secondary' },
  { key: 'bank', label: '题库管理', icon: <EditOutlined />, priority: 'secondary' },
  { key: 'plan', label: '学习计划', icon: <ScheduleOutlined />, priority: 'secondary' },
];

export const MOBILE_NAVIGATION_ITEMS: NavigationItem[] = [
  { key: 'dashboard', label: '工作台', icon: <DashboardOutlined />, priority: 'primary' },
  { key: 'practice', label: '练习', icon: <ReadOutlined />, priority: 'primary' },
  { key: 'wrong', label: '复习', icon: <CloseCircleOutlined />, priority: 'primary' },
  { key: 'exam', label: '考试', icon: <FileDoneOutlined />, priority: 'secondary' },
  { key: 'plan', label: '计划', icon: <ScheduleOutlined />, priority: 'secondary' },
];

export const SIDEBAR_NAVIGATION_ITEMS: SidebarNavigationItem[] = [
  { key: 'dashboard', label: '工作台', icon: <DashboardOutlined />, viewName: 'dashboard' },
  {
    key: 'practiceGroup',
    label: '练习中心',
    icon: <ReadOutlined />,
    children: [
      { key: 'practice', label: '顺序刷题', icon: <PlayCircleOutlined />, viewName: 'practice' },
      { key: 'practice-random', label: '乱序刷题', icon: <SwapOutlined />, actionKey: 'practice-random' },
      { key: 'practice-unattempted', label: '未做题', icon: <UnorderedListOutlined />, actionKey: 'practice-unattempted' },
      { key: 'practice-high-frequency', label: '高频题', icon: <ThunderboltOutlined />, actionKey: 'practice-high-frequency' },
      { key: 'practice-cram-pack', label: '必背题包', icon: <FireOutlined />, actionKey: 'practice-cram-pack' },
    ],
  },
  {
    key: 'reviewGroup',
    label: '复习中心',
    icon: <ReconciliationOutlined />,
    children: [
      { key: 'wrong', label: '错题本', icon: <CloseCircleOutlined />, viewName: 'wrong' },
      { key: 'favorite', label: '收藏题', icon: <HeartOutlined />, viewName: 'favorite' },
      { key: 'review-center', label: '综合复习', icon: <BranchesOutlined />, actionKey: 'review-center' },
      { key: 'review-smart-repeat', label: '智能组题', icon: <RobotOutlined />, actionKey: 'review-smart-repeat' },
      { key: 'review-ebbinghaus', label: '艾宾浩斯复习', icon: <FieldTimeOutlined />, actionKey: 'review-ebbinghaus' },
    ],
  },
  {
    key: 'examGroup',
    label: '考试中心',
    icon: <FileDoneOutlined />,
    children: [
      { key: 'exam', label: '模拟考试', icon: <ClockCircleOutlined />, viewName: 'exam' },
    ],
  },
  {
    key: 'analyticsGroup',
    label: '数据分析',
    icon: <FundProjectionScreenOutlined />,
    children: [
      { key: 'stats', label: '数据统计', icon: <LineChartOutlined />, viewName: 'stats' },
    ],
  },
  {
    key: 'bankGroup',
    label: '题库',
    icon: <DatabaseOutlined />,
    children: [
      { key: 'bank', label: '题库管理', icon: <EditOutlined />, viewName: 'bank' },
    ],
  },
  {
    key: 'planGroup',
    label: '学习计划',
    icon: <ScheduleOutlined />,
    children: [
      { key: 'plan', label: '学习计划', icon: <CalendarOutlined />, viewName: 'plan' },
    ],
  },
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

export function isViewName(value: string): value is ViewName {
  return value in VIEW_PATHS;
}
