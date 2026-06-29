import { describe, expect, it } from 'vitest';
import {
  COMPANION_DIALOG_LIBRARY,
  createCompanionMessage,
  selectCompanionDialogLine,
} from './live2dStudyCompanionDialog';

describe('live2d study companion dialog', () => {
  it('keeps a reusable line library for practice companionship', () => {
    expect(COMPANION_DIALOG_LIBRARY.tap.length).toBeGreaterThanOrEqual(5);
    expect(COMPANION_DIALOG_LIBRARY.studyPrompt.length).toBeGreaterThanOrEqual(5);
    expect(COMPANION_DIALOG_LIBRARY.correct[0]).toContain('答对');
    expect(COMPANION_DIALOG_LIBRARY.wrong[0]).toContain('错题');
  });

  it('creates status messages from practice progress and feedback', () => {
    expect(createCompanionMessage({
      answeredCount: 0,
      correctStreak: 0,
      isActive: false,
      lastFeedback: 'idle',
    })).toBe('选一组题，我们轻轻开始。');
    expect(createCompanionMessage({
      answeredCount: 4,
      correctStreak: 0,
      isActive: true,
      lastFeedback: 'idle',
    })).toBe('已经完成 4 题，节奏不错。');
    expect(createCompanionMessage({
      answeredCount: 5,
      correctStreak: 3,
      isActive: true,
      lastFeedback: 'correct',
    })).toBe('连续答对 3 题，手感已经起来了。');
  });

  it('selects deterministic tap and study prompt lines from context', () => {
    const context = {
      answeredCount: 6,
      correctStreak: 0,
      isActive: true,
      lastFeedback: 'idle' as const,
    };

    expect(selectCompanionDialogLine('tap', context, 0)).toBe('我在呢。要不要再做一题给我看看？');
    expect(selectCompanionDialogLine('studyPrompt', context, 1)).toBe('你已经推进 6 题了，这不是一点点进度。');
  });
});
