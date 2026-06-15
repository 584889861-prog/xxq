import { describe, expect, it } from 'vitest';
import type { StudyQuestion } from '../api/client';
import {
  createQuestionNavigationItems,
  getCorrectAnswerAutoAdvanceDelayMs,
  shouldAutoSubmitAnswerSelection,
  shouldHandleQuestionNavigationShortcut,
  shouldRenderPracticeStatusNotice,
} from './practiceFlow';

describe('practice flow helpers', () => {
  it('keeps question navigation in the current session order', () => {
    const questions = [
      createStudyQuestion({ id: 2, questionNumber: 300 }),
      createStudyQuestion({ id: 1, questionNumber: 10 }),
    ];

    const navigationItems = createQuestionNavigationItems(questions, {}, {}, {});

    expect(navigationItems.map((item) => item.question.questionNumber)).toEqual([300, 10]);
    expect(navigationItems.map((item) => item.index)).toEqual([0, 1]);
  });

  it('allows arrow navigation from an answer choice after the user has selected an answer', () => {
    expect(shouldHandleQuestionNavigationShortcut({
      hasCurrentAnswerSelection: false,
      isFromAnswerChoiceControl: true,
    })).toBe(false);
    expect(shouldHandleQuestionNavigationShortcut({
      hasCurrentAnswerSelection: true,
      isFromAnswerChoiceControl: true,
    })).toBe(true);
    expect(shouldHandleQuestionNavigationShortcut({
      hasCurrentAnswerSelection: false,
      isFromAnswerChoiceControl: false,
    })).toBe(true);
  });

  it('auto submits single-choice selection when auto advance is enabled', () => {
    expect(shouldAutoSubmitAnswerSelection({
      autoAdvanceOnCorrect: true,
      hasSubmittedAnswer: false,
      hasRevealedAnswer: false,
      isAnswerSubmitting: false,
      isMemorizeMode: false,
      isSpeedMode: false,
      questionType: '单选',
    })).toBe(true);
    expect(shouldAutoSubmitAnswerSelection({
      autoAdvanceOnCorrect: true,
      hasSubmittedAnswer: false,
      hasRevealedAnswer: false,
      isAnswerSubmitting: false,
      isMemorizeMode: false,
      isSpeedMode: false,
      questionType: '多选',
    })).toBe(false);
  });

  it('does not render the range notice as a dismissible status message', () => {
    expect(shouldRenderPracticeStatusNotice('range')).toBe(false);
    expect(shouldRenderPracticeStatusNotice('answer')).toBe(true);
  });

  it('advances immediately after a correct answer', () => {
    expect(getCorrectAnswerAutoAdvanceDelayMs()).toBe(0);
  });
});

function createStudyQuestion(input: { id: number; questionNumber: number }): StudyQuestion {
  return {
    id: input.id,
    questionNumber: input.questionNumber,
    type: '单选',
    question: `question ${input.questionNumber}`,
    questionHtml: '',
    options: [],
    answerConstraint: null,
    images: [],
    chapter: 'chapter',
    knowledgePoint: 'knowledge',
    difficulty: '中',
    source: '',
    tags: [],
    state: {
      questionId: input.id,
      isFavorite: false,
      isImportant: false,
      mastery: null,
      reviewLevel: 0,
      nextReviewAt: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null,
    },
  };
}
