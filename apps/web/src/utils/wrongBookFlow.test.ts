import { describe, expect, it } from 'vitest';
import type { WrongBookSummary } from '../api/client';
import { createWrongBookPracticeScope, createWrongBookSubtitle } from './wrongBookFlow';

describe('wrong book flow helpers', () => {
  it('keeps the wrong book subtitle focused on practice counts', () => {
    expect(createWrongBookSubtitle(createWrongBookSummary())).toBe('待复习 351 道，今日新增 2 道。');
  });

  it('creates a concise practice scope for due review questions', () => {
    expect(createWrongBookPracticeScope(createWrongBookSummary())).toEqual({
      mode: 'wrong',
      title: '错题复习',
      sourceLabel: '优先练待复习错题',
      sessionCount: 50,
      description: '本组 50 道，练完再看下一组。',
    });
  });
});

function createWrongBookSummary(): WrongBookSummary {
  return {
    totalWrongCount: 351,
    todayWrongCount: 2,
    repeatedWrongCount: 74,
    dueReviewCount: 351,
    masteredCount: 0,
    highFrequencyWrongCount: 313,
    categories: [],
  };
}
