import type { DailyTaskItem, TodayTaskAction } from '../api/client';
import type { PracticeMode, PracticeRunMode } from '../types';

const REVIEW_PRACTICE_TITLE = '今日复习';
const MEMORY_REVIEW_PRACTICE_TITLE = '记忆复习';
const REVIEW_PRACTICE_MODES = new Set<PracticeMode>(['reviewDue', 'reviewSoon']);

interface PracticeLaunchTitleInput {
  actionMode?: PracticeMode;
  actionRunMode?: PracticeRunMode;
  fallbackTitle: string;
  taskType?: DailyTaskItem['taskType'];
}

export function getPracticeLaunchTitle(input: PracticeLaunchTitleInput): string {
  if (!isReviewPractice(input)) {
    return input.fallbackTitle;
  }
  return input.actionRunMode === 'memorize' ? MEMORY_REVIEW_PRACTICE_TITLE : REVIEW_PRACTICE_TITLE;
}

export function getDailyTaskPracticeLaunchTitle(task: DailyTaskItem): string {
  return getPracticeLaunchTitle({
    actionMode: task.actionMode,
    fallbackTitle: task.title,
    taskType: task.taskType,
  });
}

export function getTodayActionPracticeLaunchTitle(action: TodayTaskAction): string {
  return getPracticeLaunchTitle({
    actionMode: action.actionMode,
    actionRunMode: action.actionRunMode,
    fallbackTitle: action.title,
  });
}

function isReviewPractice(input: PracticeLaunchTitleInput): boolean {
  return input.taskType === 'REVIEW' || Boolean(input.actionMode && REVIEW_PRACTICE_MODES.has(input.actionMode));
}
