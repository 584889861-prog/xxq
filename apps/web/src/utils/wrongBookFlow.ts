import type { WrongBookSummary } from '../api/client';
import type { PracticeMode } from '../types';

const WRONG_BOOK_PAGE_LIMIT = 50;

export interface WrongBookPracticeScope {
  mode: PracticeMode;
  title: string;
  sourceLabel: string;
  sessionCount: number;
  description: string;
}

export function createWrongBookSubtitle(summary: WrongBookSummary | null): string {
  if (!summary) {
    return '正在加载错题队列。';
  }
  return `待复习 ${summary.dueReviewCount} 道，今日新增 ${summary.todayWrongCount} 道。`;
}

export function createWrongBookPracticeScope(summary: WrongBookSummary | null): WrongBookPracticeScope {
  const availableWrongCount = summary
    ? Math.max(
      summary.totalWrongCount,
      summary.dueReviewCount,
      summary.repeatedWrongCount,
      summary.highFrequencyWrongCount,
    )
    : 0;
  if (!summary || availableWrongCount <= 0) {
    return {
      mode: 'wrong',
      title: '错题练习',
      sourceLabel: '暂无可练错题',
      sessionCount: 0,
      description: '答错题目后会自动进入这里。',
    };
  }

  const hasDueReviewQuestions = summary.dueReviewCount > 0;
  const sourceCount = hasDueReviewQuestions ? summary.dueReviewCount : availableWrongCount;
  const sessionCount = Math.min(sourceCount, WRONG_BOOK_PAGE_LIMIT);
  return {
    mode: 'wrong',
    title: hasDueReviewQuestions ? '错题复习' : '错题练习',
    sourceLabel: hasDueReviewQuestions ? '优先练待复习错题' : '练历史错题',
    sessionCount,
    description: `本组 ${sessionCount} 道，练完再看下一组。`,
  };
}
