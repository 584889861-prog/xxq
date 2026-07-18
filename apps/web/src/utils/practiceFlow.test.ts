import { describe, expect, it } from 'vitest';
import type { StudyQuestion } from '../api/client';
import { createStructuredExplanation } from '../testFixtures/structuredExplanation';
import {
  createMemorizeDefaultSelectedAnswers,
  createPracticeFilterOptions,
  createPracticeGroupAnswerItems,
  createPracticeProgressResetRestartExtra,
  createPracticeTypeFilterSummary,
  createQuestionAnswerPanelDefaultActiveKeys,
  createQuestionNavigationItems,
  createWrongAnswerAutoRevealState,
  getCorrectAnswerAutoAdvanceDelayMs,
  getPracticeQuestionTypeAccentClassName,
  hasQuestionAnswerDetail,
  isQuestionTypeVisibleByPracticeTypeFilters,
  normalizePracticeTypeFilterValues,
  resolvePracticeAnswerPresentation,
  shouldAutoSubmitAnswerSelection,
  shouldHandleQuestionNavigationShortcut,
  shouldRevealCurrentPracticeAnswer,
  shouldRevealPracticeOptions,
  shouldRenderPracticeStatusNotice,
} from './practiceFlow';

describe('practice flow helpers', () => {
  it('does not carry stale wrong queue question ids after resetting progress', () => {
    expect(createPracticeProgressResetRestartExtra({
      currentQuestionIds: [1, 2, 3],
      mode: 'wrong',
    })).toEqual({ limit: 3 });
    expect(createPracticeProgressResetRestartExtra({
      currentQuestionIds: [1, 2, 3],
      mode: 'highFrequencyWrong',
    })).toEqual({ limit: 3 });
    expect(createPracticeProgressResetRestartExtra({
      currentQuestionIds: [1, 2, 3],
      mode: 'reviewDue',
    })).toEqual({ limit: 3 });
  });

  it('keeps explicit question ids for non-progress reset sensitive practice ranges', () => {
    expect(createPracticeProgressResetRestartExtra({
      currentQuestionIds: [1, 2, 3],
      mode: 'chapter',
    })).toEqual({ questionIds: [1, 2, 3], limit: 3 });
  });

  it('keeps question navigation in the current session order', () => {
    const questions = [
      createStudyQuestion({ id: 2, questionNumber: 300 }),
      createStudyQuestion({ id: 1, questionNumber: 10 }),
    ];

    const navigationItems = createQuestionNavigationItems(questions, {}, {}, {});

    expect(navigationItems.map((item) => item.question.questionNumber)).toEqual([300, 10]);
    expect(navigationItems.map((item) => item.index)).toEqual([0, 1]);
  });

  it('sorts chapter filter options in courseware order', () => {
    const chapterFilterOptions = createPracticeFilterOptions([
      '网络接入控制',
      'IPSec VPN 技术与应用',
      '防火墙高可靠性技术',
      '网络接入控制',
      '未知章节',
    ], '全部章节');

    expect(chapterFilterOptions.map((option) => option.label)).toEqual([
      '全部章节',
      '防火墙高可靠性技术 (1)',
      'IPSec VPN 技术与应用 (1)',
      '网络接入控制 (2)',
      '未知章节 (1)',
    ]);
  });

  it('uses persisted answer state when local answer results are not available', () => {
    const answeredQuestion = createStudyQuestion({
      id: 1,
      questionNumber: 10,
      referenceAnswer: 'A',
      state: {
        answeredCount: 1,
        lastAnsweredAt: '2026-06-27T08:00:00.000Z',
      },
    });
    const unansweredQuestion = createStudyQuestion({
      id: 2,
      questionNumber: 20,
      referenceAnswer: 'B',
    });
    const questions = [answeredQuestion, unansweredQuestion];

    const navigationItems = createQuestionNavigationItems(questions, {}, {}, {});
    const answerItems = createPracticeGroupAnswerItems({
      answeredQuestions: {},
      answerResults: {},
      currentQuestionId: answeredQuestion.id,
      questionDetailCache: {},
      questions,
    });

    expect(navigationItems.map((item) => item.isAnswered)).toEqual([true, false]);
    expect(answerItems.map((item) => item.isAnswered)).toEqual([true, false]);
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

  it('normalizes multiple question type filters for practice navigation', () => {
    expect(normalizePracticeTypeFilterValues(['单选', '多选', '单选', 'all', ' '])).toEqual(['单选', '多选']);
    expect(normalizePracticeTypeFilterValues('all')).toEqual([]);
  });

  it('matches question types when multiple practice type filters are selected', () => {
    expect(isQuestionTypeVisibleByPracticeTypeFilters('判断', [])).toBe(true);
    expect(isQuestionTypeVisibleByPracticeTypeFilters('单选', ['单选', '多选'])).toBe(true);
    expect(isQuestionTypeVisibleByPracticeTypeFilters('判断', ['单选', '多选'])).toBe(false);
  });

  it('maps question types to stable answer card accent classes', () => {
    expect(getPracticeQuestionTypeAccentClassName('单选')).toBe('typeSingleChoice');
    expect(getPracticeQuestionTypeAccentClassName('多选')).toBe('typeMultipleChoice');
    expect(getPracticeQuestionTypeAccentClassName('填空')).toBe('typeFillBlank');
    expect(getPracticeQuestionTypeAccentClassName('判断')).toBe('typeTrueFalse');
    expect(getPracticeQuestionTypeAccentClassName('拖拽')).toBe('typeDrag');
    expect(getPracticeQuestionTypeAccentClassName('连线')).toBe('typeConnect');
    expect(getPracticeQuestionTypeAccentClassName('未知题型')).toBe('typeOther');
  });

  it('creates a compact summary for multiple practice type filters', () => {
    expect(createPracticeTypeFilterSummary([])).toBeNull();
    expect(createPracticeTypeFilterSummary(['单选', '多选'])).toBe('题型 单选、多选');
  });

  it('does not render the range notice as a dismissible status message', () => {
    expect(shouldRenderPracticeStatusNotice('range')).toBe(false);
    expect(shouldRenderPracticeStatusNotice('answer')).toBe(true);
  });

  it('advances immediately after a correct answer', () => {
    expect(getCorrectAnswerAutoAdvanceDelayMs()).toBe(0);
  });

  it('reveals masked memorize options after the answer is shown', () => {
    expect(shouldRevealPracticeOptions({
      areOptionsRevealed: false,
      displayMode: 'optionsMasked',
      hasRevealedAnswer: false,
      isMemorizeMode: true,
    })).toBe(false);
    expect(shouldRevealPracticeOptions({
      areOptionsRevealed: false,
      displayMode: 'optionsMasked',
      hasRevealedAnswer: true,
      isMemorizeMode: true,
    })).toBe(true);
    expect(shouldRevealPracticeOptions({
      areOptionsRevealed: false,
      displayMode: 'questionFirst',
      hasRevealedAnswer: false,
      isMemorizeMode: true,
    })).toBe(true);
  });

  it('selects the reference answer by default in memorize mode', () => {
    expect(createMemorizeDefaultSelectedAnswers(createStudyQuestion({
      id: 3,
      questionNumber: 30,
      referenceAnswer: 'A，C',
      type: '多选',
      options: [
        createQuestionOption('A', '允许业务流量'),
        createQuestionOption('B', '阻断业务流量'),
        createQuestionOption('C', '记录命中日志'),
      ],
    }))).toEqual(['A', 'C']);
    expect(createMemorizeDefaultSelectedAnswers(createStudyQuestion({
      id: 4,
      questionNumber: 40,
      referenceAnswer: '正确',
      type: '判断',
      options: [
        createQuestionOption('A', '正确'),
        createQuestionOption('B', '错误'),
      ],
    }))).toEqual(['正确']);
    expect(createMemorizeDefaultSelectedAnswers(createStudyQuestion({
      id: 5,
      questionNumber: 50,
      answerText: '回答错误，参考答案：错\n\n防火墙之间是路由器组网，不需要运行 VRRP。',
      type: '判断',
      options: [
        createQuestionOption('A', '对'),
        createQuestionOption('B', '错'),
      ],
    }))).toEqual(['错']);
    expect(createMemorizeDefaultSelectedAnswers(createStudyQuestion({
      id: 6,
      questionNumber: 60,
      referenceAnswer: 'A-2，B-1',
      type: '拖拽',
    }))).toEqual(['A-2', 'B-1']);
  });

  it('reveals both answer and explanation by default in memorize mode', () => {
    expect(resolvePracticeAnswerPresentation({
      isAnswerRevealed: false,
      isExplanationRevealed: false,
      isMemorizeMode: true,
      memorizeDisplayMode: 'questionFirst',
      shouldShowAnswer: false,
    })).toEqual({
      shouldRevealAnswer: true,
      shouldRevealExplanation: true,
    });
    expect(resolvePracticeAnswerPresentation({
      isAnswerRevealed: false,
      isExplanationRevealed: false,
      isMemorizeMode: false,
      memorizeDisplayMode: 'questionFirst',
      shouldShowAnswer: false,
    })).toEqual({
      shouldRevealAnswer: false,
      shouldRevealExplanation: false,
    });
  });

  it('recognizes normal and fully audited ambiguous answer details without trusting an empty answer alone', () => {
    expect(hasQuestionAnswerDetail(createStudyQuestion({
      id: 7,
      questionNumber: 70,
      referenceAnswer: 'A',
    }))).toBe(true);
    expect(hasQuestionAnswerDetail(createStudyQuestion({
      id: 8,
      questionNumber: 80,
      referenceAnswer: '',
    }))).toBe(false);

    const auditedAmbiguousExplanation = createStructuredExplanation();
    auditedAmbiguousExplanation.answerDecision.status = 'ambiguous';
    auditedAmbiguousExplanation.answerDecision.gradingAnswer = null;
    auditedAmbiguousExplanation.review.verdict = 'needs-adjudication';
    auditedAmbiguousExplanation.review.answerConsistent = false;
    const auditedAmbiguousQuestion = createStudyQuestion({
      id: 9,
      questionNumber: 90,
      referenceAnswer: '',
      structuredExplanation: auditedAmbiguousExplanation,
    });

    expect(hasQuestionAnswerDetail(auditedAmbiguousQuestion)).toBe(true);

    delete auditedAmbiguousExplanation.analysisContentHash;
    expect(hasQuestionAnswerDetail(auditedAmbiguousQuestion)).toBe(false);
  });

  it('keeps normal answer reveal from automatically revealing explanation', () => {
    expect(resolvePracticeAnswerPresentation({
      isAnswerRevealed: false,
      isExplanationRevealed: false,
      isMemorizeMode: false,
      memorizeDisplayMode: 'questionFirst',
      shouldShowAnswer: true,
    })).toEqual({
      shouldRevealAnswer: true,
      shouldRevealExplanation: false,
    });
  });

  it('keeps explicit memorize masks effective after the default reveal', () => {
    expect(resolvePracticeAnswerPresentation({
      isAnswerRevealed: false,
      isExplanationRevealed: false,
      isMemorizeMode: true,
      memorizeDisplayMode: 'answerMasked',
      shouldShowAnswer: false,
    })).toEqual({
      shouldRevealAnswer: false,
      shouldRevealExplanation: true,
    });
    expect(resolvePracticeAnswerPresentation({
      isAnswerRevealed: false,
      isExplanationRevealed: false,
      isMemorizeMode: true,
      memorizeDisplayMode: 'explanationMasked',
      shouldShowAnswer: false,
    })).toEqual({
      shouldRevealAnswer: true,
      shouldRevealExplanation: false,
    });
  });

  it('reveals the current answer when the group answer overview is opened before submission', () => {
    expect(shouldRevealCurrentPracticeAnswer({
      answerMode: 'batch',
      hasSubmittedAnswer: false,
      isGroupAnswerOverviewOpen: true,
      shouldRevealWrongAnswer: false,
    })).toBe(true);
  });

  it('reveals answer and explanation after a wrong answer auto reveal', () => {
    expect(createWrongAnswerAutoRevealState()).toEqual({
      shouldRevealAnswer: true,
      shouldRevealExplanation: true,
      shouldOpenAnswerDrawer: false,
    });
  });

  it('opens only the answer panel when the answer is revealed without explanation', () => {
    expect(createQuestionAnswerPanelDefaultActiveKeys({
      isAnswerCorrect: false,
      shouldRevealAnswer: true,
      shouldRevealExplanation: false,
    })).toEqual(['answer']);
  });

  it('creates group answer overview items in session order', () => {
    const questions = [
      createStudyQuestion({ id: 2, questionNumber: 300, referenceAnswer: '错' }),
      createStudyQuestion({ id: 1, questionNumber: 10, referenceAnswer: 'A' }),
    ];

    const answerItems = createPracticeGroupAnswerItems({
      answeredQuestions: { 1: questions[1]! },
      answerResults: { 1: { isCorrect: true } },
      currentQuestionId: 2,
      questionDetailCache: {},
      questions,
    });

    expect(answerItems).toEqual([
      expect.objectContaining({
        isAnswered: false,
        isCurrent: true,
        questionNumber: 300,
        referenceAnswer: '错',
      }),
      expect.objectContaining({
        isAnswered: true,
        isCurrent: false,
        isWrong: false,
        questionNumber: 10,
        referenceAnswer: 'A',
      }),
    ]);
  });
});

function createStudyQuestion(input: {
  answerText?: string;
  id: number;
  questionNumber: number;
  referenceAnswer?: string;
  state?: Partial<StudyQuestion['state']>;
  structuredExplanation?: StudyQuestion['structuredExplanation'];
  type?: string;
  options?: StudyQuestion['options'];
}): StudyQuestion {
  return {
    id: input.id,
    questionNumber: input.questionNumber,
    type: input.type ?? '单选',
    question: `question ${input.questionNumber}`,
    questionHtml: '',
    options: input.options ?? [],
    answerConstraint: null,
    images: [],
    chapter: 'chapter',
    knowledgePoint: 'knowledge',
    difficulty: '中',
    source: '',
    tags: [],
    answerText: input.answerText,
    referenceAnswer: input.referenceAnswer,
    structuredExplanation: input.structuredExplanation,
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
      ...input.state,
    },
  };
}

function createQuestionOption(key: string, text: string): StudyQuestion['options'][number] {
  return {
    key,
    text,
    html: text,
    isReference: false,
    images: [],
  };
}
