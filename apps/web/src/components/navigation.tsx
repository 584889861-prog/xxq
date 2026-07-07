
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
  NotificationOutlined,
  PlayCircleOutlined,
  ReadOutlined,
  ReconciliationOutlined,
  RobotOutlined,
  ScheduleOutlined,
  SettingOutlined,
  SwapOutlined,
  ThunderboltOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import type { PracticeLaunchProfileKey } from '@xqq-study/shared';
import type { NavigationItem, PracticeState, ViewName } from '../types';

export type SidebarMenuActionKey = PracticeLaunchProfileKey;

export interface SidebarNavigationItem {
  key: string;
  label: string;
  icon: ReactNode;
  viewName?: ViewName;
  actionKey?: SidebarMenuActionKey;
  children?: SidebarNavigationItem[];
}

interface NavigationTreeItem {
  key: string;
  label: string;
  icon: ReactNode;
  viewName?: ViewName;
  actionKey?: SidebarMenuActionKey;
  priority?: NavigationItem['priority'];
  mobile?: {
    label?: string;
    icon?: ReactNode;
  };
  children?: NavigationTreeItem[];
}

const VIEW_PATHS: Record<ViewName, string> = {
  dashboard: '/dashboard',
  learning: '/learning',
  practice: '/practice',
  review: '/review',
  wrong: '/wrong',
  favorite: '/favorite',
  exam: '/exam',
  stats: '/stats',
  bank: '/bank',
  plan: '/plan',
  updates: '/updates',
};

const NAVIGATION_TREE: NavigationTreeItem[] = [
  {
    key: 'dashboard',
    label: '工作台',
    icon: <DashboardOutlined />,
    viewName: 'dashboard',
    priority: 'primary',
    mobile: {},
  },
  {
    key: 'practiceGroup',
    label: '学习与练习',
    icon: <ReadOutlined />,
    children: [
      {
        key: 'learning',
        label: '学习中心',
        icon: <ReadOutlined />,
        viewName: 'learning',
        priority: 'primary',
        mobile: { label: '学习', icon: <ReadOutlined /> },
      },
      {
        key: 'practice',
        label: '顺序刷题',
        icon: <PlayCircleOutlined />,
        viewName: 'practice',
        priority: 'primary',
        mobile: { label: '练习', icon: <ReadOutlined /> },
      },
      { key: 'practice-ai-trainer', label: '人工智能题库', icon: <RobotOutlined />, actionKey: 'practice-ai-trainer' },
      { key: 'practice-random', label: '乱序刷题', icon: <SwapOutlined />, actionKey: 'practice-random' },
      { key: 'practice-unattempted', label: '未做题', icon: <UnorderedListOutlined />, actionKey: 'practice-unattempted' },
      { key: 'practice-high-frequency', label: '高频题', icon: <ThunderboltOutlined />, actionKey: 'practice-high-frequency' },
      { key: 'practice-difficulty', label: '按难度练习', icon: <LineChartOutlined />, actionKey: 'practice-difficulty' },
      { key: 'recite-memory', label: '背题模式', icon: <ReadOutlined />, actionKey: 'recite-memory' },
      { key: 'practice-cram-pack', label: '必背题包', icon: <FireOutlined />, actionKey: 'practice-cram-pack' },
    ],
  },
  {
    key: 'reviewGroup',
    label: '复习中心',
    icon: <ReconciliationOutlined />,
    children: [
      {
        key: 'review',
        label: '记忆复习',
        icon: <FieldTimeOutlined />,
        viewName: 'review',
        priority: 'primary',
        mobile: { label: '复习' },
      },
      { key: 'wrong', label: '错题本', icon: <CloseCircleOutlined />, viewName: 'wrong', priority: 'secondary' },
      { key: 'favorite', label: '收藏题', icon: <HeartOutlined />, viewName: 'favorite', priority: 'secondary' },
      { key: 'review-center', label: '综合复习', icon: <BranchesOutlined />, actionKey: 'review-center' },
      { key: 'review-smart-repeat', label: '智能组题', icon: <RobotOutlined />, actionKey: 'review-smart-repeat' },
    ],
  },
  {
    key: 'examGroup',
    label: '考试中心',
    icon: <FileDoneOutlined />,
    children: [
      {
        key: 'exam',
        label: '模拟考试',
        icon: <ClockCircleOutlined />,
        viewName: 'exam',
        priority: 'secondary',
        mobile: { label: '考试', icon: <FileDoneOutlined /> },
      },
    ],
  },
  {
    key: 'analyticsGroup',
    label: '数据分析',
    icon: <FundProjectionScreenOutlined />,
    children: [
      {
        key: 'stats',
        label: '学习数据',
        icon: <LineChartOutlined />,
        viewName: 'stats',
        priority: 'secondary',
        mobile: { label: '数据', icon: <LineChartOutlined /> },
      },
    ],
  },
  {
    key: 'bankGroup',
    label: '题库',
    icon: <DatabaseOutlined />,
    children: [
      { key: 'bank', label: '题库/章节练习', icon: <EditOutlined />, viewName: 'bank', priority: 'secondary' },
    ],
  },
  {
    key: 'planGroup',
    label: '计划中心',
    icon: <ScheduleOutlined />,
    children: [
      {
        key: 'plan',
        label: '学习计划',
        icon: <CalendarOutlined />,
        viewName: 'plan',
        priority: 'secondary',
        mobile: { label: '计划', icon: <CalendarOutlined /> },
      },
    ],
  },
  {
    key: 'systemGroup',
    label: '系统',
    icon: <SettingOutlined />,
    children: [
      { key: 'updates', label: '更新日志', icon: <NotificationOutlined />, viewName: 'updates', priority: 'secondary' },
    ],
  },
];

const VIEW_NAVIGATION_ITEMS = flattenNavigationTree(NAVIGATION_TREE)
  .filter((item): item is NavigationTreeItem & { viewName: ViewName } => Boolean(item.viewName));

export const NAVIGATION_ITEMS: NavigationItem[] = VIEW_NAVIGATION_ITEMS.map((item) => ({
  key: item.viewName,
  label: item.label,
  icon: item.icon,
  priority: item.priority ?? 'secondary',
}));

export const MOBILE_NAVIGATION_ITEMS: NavigationItem[] = VIEW_NAVIGATION_ITEMS
  .filter((item) => item.mobile)
  .map((item) => ({
    key: item.viewName,
    label: item.mobile?.label ?? item.label,
    icon: item.mobile?.icon ?? item.icon,
    priority: item.priority ?? 'secondary',
  }));

export const SIDEBAR_NAVIGATION_ITEMS: SidebarNavigationItem[] = NAVIGATION_TREE.map(toSidebarNavigationItem);

export function getNavigationLabel(viewName: ViewName): string {
  return NAVIGATION_ITEMS.find((item) => item.key === viewName)?.label ?? '工作台';
}

export function getRuntimePageTitle(viewName: ViewName, options: { practiceState?: PracticeState | null } = {}): string {
  if ((viewName === 'practice' || viewName === 'wrong' || viewName === 'favorite') && options.practiceState) {
    return options.practiceState.title;
  }
  return getNavigationLabel(viewName);
}

export function getViewPath(viewName: ViewName): string {
  return VIEW_PATHS[viewName];
}

export function getViewNameFromPathname(pathname: string): ViewName {
  return findViewNameByPathname(pathname) ?? 'dashboard';
}

export function findViewNameByPathname(pathname: string): ViewName | null {
  const normalizedPathname = pathname.replace(/\/+$/u, '') || '/';
  const matchedNavigationItem = NAVIGATION_ITEMS.find((item) => VIEW_PATHS[item.key] === normalizedPathname);
  return matchedNavigationItem?.key ?? null;
}

export function getSidebarActionKey(key: string): SidebarMenuActionKey | null {
  const matchedNavigationItem = flattenNavigationTree(NAVIGATION_TREE).find((item) => item.key === key);
  return matchedNavigationItem?.actionKey ?? null;
}

export function isViewName(value: string): value is ViewName {
  return value in VIEW_PATHS;
}

function flattenNavigationTree(items: NavigationTreeItem[]): NavigationTreeItem[] {
  return items.flatMap((item) => [item, ...flattenNavigationTree(item.children ?? [])]);
}

function toSidebarNavigationItem(item: NavigationTreeItem): SidebarNavigationItem {
  return {
    key: item.key,
    label: item.label,
    icon: item.icon,
    viewName: item.viewName,
    actionKey: item.actionKey,
    children: item.children?.map(toSidebarNavigationItem),
  };
}
