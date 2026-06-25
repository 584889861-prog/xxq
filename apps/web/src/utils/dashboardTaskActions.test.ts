import { describe, expect, it } from 'vitest';
import type { DailyTaskItem } from '../api/client';
import {
  createDashboardChapterPracticeAction,
  createDashboardDailyTaskActionView,
  createDashboardWeakPointPracticeAction,
} from './dashboardTaskActions';

describe('dashboard task actions', () => {
  it('creates a clear action button label for actionable review tasks', () => {
    const actionView = createDashboardDailyTaskActionView(createDailyTask({
      taskType: 'REVIEW',
      title: '今日复习',
      completedCount: 2,
      totalCount: 371,
      actionMode: 'reviewDue',
    }));

    expect(actionView.label).toBe('继续今日复习');
    expect(actionView.disabled).toBe(false);
  });

  it('disables cards without any task action target', () => {
    const actionView = createDashboardDailyTaskActionView(createDailyTask({
      taskType: 'WEAK_POINT',
      title: '薄弱点强化',
      actionMode: undefined,
    }));

    expect(actionView.label).toBe('暂无可进入任务');
    expect(actionView.disabled).toBe(true);
  });

  it('creates a chapter practice action from dashboard chapter rows', () => {
    const action = createDashboardChapterPracticeAction({
      name: '防火墙基础与安全区域',
      questionCount: 124,
      answered: 14,
      correctRate: 11,
    });

    expect(action).toEqual({
      mode: 'chapter',
      title: '防火墙基础与安全区域专项练习',
      extra: {
        chapter: '防火墙基础与安全区域',
        limit: 30,
      },
    });
  });

  it('creates a knowledge practice action from dashboard weak point rows', () => {
    const action = createDashboardWeakPointPracticeAction({
      knowledgePoint: 'IPSec场景辨析',
      wrongCount: 11,
      answered: 13,
    });

    expect(action).toEqual({
      mode: 'knowledge',
      title: 'IPSec场景辨析专项练习',
      extra: {
        knowledgePoint: 'IPSec场景辨析',
        limit: 30,
      },
    });
  });
});

function createDailyTask(input: Partial<DailyTaskItem>): DailyTaskItem {
  return {
    id: 'task-1',
    taskDate: '2026-06-25',
    taskType: input.taskType ?? 'NEW_QUESTION',
    title: input.title ?? '新题练习',
    description: '',
    totalCount: input.totalCount ?? 10,
    completedCount: input.completedCount ?? 0,
    estimatedMinutes: input.estimatedMinutes ?? 10,
    priority: input.priority ?? 'medium',
    status: input.status ?? 'pending',
    actionMode: input.actionMode,
    actionTarget: input.actionTarget,
    actionExtra: input.actionExtra,
  };
}
