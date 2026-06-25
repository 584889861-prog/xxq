import type { CategoryResponse, DailyTaskItem, StatsOverview } from '../api/client';
import type { PracticeMode } from '../types';

const DASHBOARD_DRILL_DEFAULT_LIMIT = 30;
const DASHBOARD_DRILL_MIN_LIMIT = 1;

const DAILY_TASK_TYPE_LABELS: Record<DailyTaskItem['taskType'], string> = {
  NEW_QUESTION: '新题练习',
  REVIEW: '今日复习',
  WRONG_RETRY: '错题重刷',
  MOCK_EXAM: '模拟考试',
  WEAK_POINT: '薄弱点强化',
  FAVORITE: '收藏题复习',
};

export interface DashboardDailyTaskActionView {
  label: string;
  disabled: boolean;
}

export interface DashboardPracticeAction {
  mode: PracticeMode;
  title: string;
  extra: Record<string, unknown>;
}

export function createDashboardDailyTaskActionView(task: DailyTaskItem): DashboardDailyTaskActionView {
  if (task.status === 'completed') {
    return {
      label: '已完成',
      disabled: true,
    };
  }

  if (!task.actionMode && !task.actionTarget) {
    return {
      label: '暂无可进入任务',
      disabled: true,
    };
  }

  if (task.actionTarget === 'exam') {
    return {
      label: task.completedCount > 0 ? '继续模拟考试' : '开始模拟考试',
      disabled: false,
    };
  }

  const actionVerb = task.completedCount > 0 || task.status === 'in_progress' ? '继续' : '开始';
  return {
    label: `${actionVerb}${task.title || DAILY_TASK_TYPE_LABELS[task.taskType]}`,
    disabled: false,
  };
}

export function createDashboardChapterPracticeAction(
  chapter: CategoryResponse['chapters'][number],
): DashboardPracticeAction {
  return {
    mode: 'chapter',
    title: `${chapter.name}专项练习`,
    extra: {
      chapter: chapter.name,
      limit: getDashboardDrillLimit(chapter.questionCount),
    },
  };
}

export function createDashboardWeakPointPracticeAction(
  weakPoint: StatsOverview['weakKnowledgePoints'][number],
): DashboardPracticeAction {
  return {
    mode: 'knowledge',
    title: `${weakPoint.knowledgePoint}专项练习`,
    extra: {
      knowledgePoint: weakPoint.knowledgePoint,
      limit: DASHBOARD_DRILL_DEFAULT_LIMIT,
    },
  };
}

function getDashboardDrillLimit(questionCount: number): number {
  return Math.max(DASHBOARD_DRILL_MIN_LIMIT, Math.min(questionCount, DASHBOARD_DRILL_DEFAULT_LIMIT));
}
