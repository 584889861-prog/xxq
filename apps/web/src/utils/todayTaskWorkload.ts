import type { DailyTaskItem } from '../api/client';

export const TODAY_TASK_REQUIRED_MINUTES = 60;
export const TODAY_TASK_EXTENDED_MINUTES = 120;
export const TODAY_TASK_TIME_OPTIONS = [30, TODAY_TASK_REQUIRED_MINUTES, TODAY_TASK_EXTENDED_MINUTES] as const;

const PERCENT_DENOMINATOR = 100;
const MINIMUM_ACTION_COUNT = 1;
const DAILY_TASK_PRIORITY_RANK: Record<DailyTaskItem['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};
const DAILY_TASK_FALLBACK_MINUTES_PER_QUESTION: Record<DailyTaskItem['taskType'], number> = {
  NEW_QUESTION: 0.6,
  REVIEW: 0.6,
  WRONG_RETRY: 0.8,
  MOCK_EXAM: 60,
  WEAK_POINT: 0.8,
  FAVORITE: 0.6,
};

export interface DailyTaskWorkloadItem {
  taskId: string;
  remainingCount: number;
  remainingMinutes: number;
  requiredCount: number;
  requiredMinutes: number;
  optionalCount: number;
  optionalMinutes: number;
  deferredCount: number;
  deferredMinutes: number;
  minutesPerQuestion: number;
}

export interface DailyTaskTimeOption {
  minutes: number;
  count: number;
}

export interface DailyTaskWorkloadPlan {
  items: DailyTaskWorkloadItem[];
  totalRemainingCount: number;
  totalRemainingMinutes: number;
  requiredCount: number;
  requiredMinutes: number;
  optionalCount: number;
  optionalMinutes: number;
  deferredCount: number;
  deferredMinutes: number;
  timeOptions: DailyTaskTimeOption[];
}

export function createDailyTaskWorkloadPlan(dailyTasks: DailyTaskItem[]): DailyTaskWorkloadPlan {
  const allocationByRequiredBudget = allocateTaskCountsByMinutes(dailyTasks, TODAY_TASK_REQUIRED_MINUTES);
  const allocationByExtendedBudget = allocateTaskCountsByMinutes(dailyTasks, TODAY_TASK_EXTENDED_MINUTES);
  const timeOptions = TODAY_TASK_TIME_OPTIONS.map((minutes) => ({
    minutes,
    count: sumAllocatedCount(allocateTaskCountsByMinutes(dailyTasks, minutes)),
  }));
  const items = dailyTasks.map((task) => {
    const remainingCount = getDailyTaskRemainingCount(task);
    const minutesPerQuestion = getDailyTaskMinutesPerQuestion(task);
    const requiredCount = Math.min(remainingCount, allocationByRequiredBudget.get(task.id) ?? 0);
    const extendedCount = Math.min(remainingCount, allocationByExtendedBudget.get(task.id) ?? requiredCount);
    const optionalCount = Math.max(0, extendedCount - requiredCount);
    const deferredCount = Math.max(0, remainingCount - extendedCount);
    return {
      taskId: task.id,
      remainingCount,
      remainingMinutes: estimateCountMinutes(remainingCount, minutesPerQuestion),
      requiredCount,
      requiredMinutes: estimateCountMinutes(requiredCount, minutesPerQuestion),
      optionalCount,
      optionalMinutes: estimateCountMinutes(optionalCount, minutesPerQuestion),
      deferredCount,
      deferredMinutes: estimateCountMinutes(deferredCount, minutesPerQuestion),
      minutesPerQuestion,
    };
  });

  return {
    items,
    totalRemainingCount: sumWorkload(items, 'remainingCount'),
    totalRemainingMinutes: sumWorkload(items, 'remainingMinutes'),
    requiredCount: sumWorkload(items, 'requiredCount'),
    requiredMinutes: sumWorkload(items, 'requiredMinutes'),
    optionalCount: sumWorkload(items, 'optionalCount'),
    optionalMinutes: sumWorkload(items, 'optionalMinutes'),
    deferredCount: sumWorkload(items, 'deferredCount'),
    deferredMinutes: sumWorkload(items, 'deferredMinutes'),
    timeOptions,
  };
}

export function getDailyTaskWorkloadItem(plan: DailyTaskWorkloadPlan, task: DailyTaskItem): DailyTaskWorkloadItem {
  return plan.items.find((item) => item.taskId === task.id) ?? createEmptyWorkloadItem(task.id);
}

export function createDailyTaskActionExtra(task: DailyTaskItem, startCount: number): Record<string, string | number | boolean> | undefined {
  if (!task.actionMode) {
    return task.actionExtra;
  }
  return {
    ...(task.actionExtra ?? {}),
    limit: Math.max(MINIMUM_ACTION_COUNT, startCount),
  };
}

export function getDailyTaskStartCount(workloadItem: DailyTaskWorkloadItem): number {
  return Math.max(
    MINIMUM_ACTION_COUNT,
    workloadItem.requiredCount || Math.min(workloadItem.remainingCount, MINIMUM_ACTION_COUNT)
  );
}

export function getDailyTaskRemainingPercent(task: DailyTaskItem): number {
  if (task.totalCount <= 0) {
    return PERCENT_DENOMINATOR;
  }
  return Math.max(0, Math.min(PERCENT_DENOMINATOR, Math.round((Math.min(task.completedCount, task.totalCount) / task.totalCount) * PERCENT_DENOMINATOR)));
}

function allocateTaskCountsByMinutes(dailyTasks: DailyTaskItem[], minutesBudget: number): Map<string, number> {
  const allocationMap = new Map<string, number>();
  let remainingMinutesBudget = Math.max(0, minutesBudget);
  const orderedTasks = dailyTasks
    .map((task, taskIndex) => ({ task, taskIndex }))
    .sort((left, right) => {
      const priorityDifference = DAILY_TASK_PRIORITY_RANK[left.task.priority] - DAILY_TASK_PRIORITY_RANK[right.task.priority];
      return priorityDifference || left.taskIndex - right.taskIndex;
    });

  for (const { task } of orderedTasks) {
    const remainingCount = getDailyTaskRemainingCount(task);
    if (remainingCount <= 0 || remainingMinutesBudget <= 0) {
      allocationMap.set(task.id, 0);
      continue;
    }

    const minutesPerQuestion = getDailyTaskMinutesPerQuestion(task);
    const allocatedCount = Math.min(
      remainingCount,
      Math.max(remainingMinutesBudget >= minutesPerQuestion ? Math.floor(remainingMinutesBudget / minutesPerQuestion) : 0, 0)
    );
    allocationMap.set(task.id, allocatedCount);
    remainingMinutesBudget = Math.max(0, remainingMinutesBudget - (allocatedCount * minutesPerQuestion));
  }

  return allocationMap;
}

function getDailyTaskRemainingCount(task: DailyTaskItem): number {
  return Math.max(0, task.totalCount - Math.min(task.completedCount, task.totalCount));
}

function getDailyTaskMinutesPerQuestion(task: DailyTaskItem): number {
  if (task.totalCount > 0 && task.estimatedMinutes > 0) {
    return Math.max(0.1, task.estimatedMinutes / task.totalCount);
  }
  return DAILY_TASK_FALLBACK_MINUTES_PER_QUESTION[task.taskType];
}

function estimateCountMinutes(count: number, minutesPerQuestion: number): number {
  if (count <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(count * minutesPerQuestion));
}

function sumAllocatedCount(allocationMap: Map<string, number>): number {
  return Array.from(allocationMap.values()).reduce((sum, count) => sum + count, 0);
}

function sumWorkload(items: DailyTaskWorkloadItem[], key: keyof Pick<DailyTaskWorkloadItem, 'remainingCount' | 'remainingMinutes' | 'requiredCount' | 'requiredMinutes' | 'optionalCount' | 'optionalMinutes' | 'deferredCount' | 'deferredMinutes'>): number {
  return items.reduce((sum, item) => sum + item[key], 0);
}

function createEmptyWorkloadItem(taskId: string): DailyTaskWorkloadItem {
  return {
    taskId,
    remainingCount: 0,
    remainingMinutes: 0,
    requiredCount: 0,
    requiredMinutes: 0,
    optionalCount: 0,
    optionalMinutes: 0,
    deferredCount: 0,
    deferredMinutes: 0,
    minutesPerQuestion: 1,
  };
}
