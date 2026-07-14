import { compareCoursewareChapterNames } from '@xqq-study/shared';
import type { StudyQuestion } from '../api/client';
import type { MemorizeDisplayMode, PracticeMode } from '../types';
import { getOptionsByKeys, parseOptionKeysFromAnswer, resolveQuestionReferenceAnswer } from './questionHelpers';
import {
  hasCompleteStructuredExplanationQualityGates,
  hasMatchingStructuredExplanationReviewHash,
} from './structuredExplanation';

export type PracticeQuestionAnswerResult = {
  isCorrect: boolean;
};

export type PracticeQuestionNavigationItem = {
  question: StudyQuestion;
  index: number;
  isAnswered: boolean;
  isWrong: boolean;
};
export type PracticeAnswerMode = 'immediate' | 'batch';
export type PracticeGroupAnswerItem = {
  questionId: number;
  questionNumber: number;
  referenceAnswer: string;
  isAnswered: boolean;
  isCurrent: boolean;
  isWrong: boolean;
};
export type WrongAnswerAutoRevealState = {
  shouldRevealAnswer: boolean;
  shouldRevealExplanation: boolean;
  shouldOpenAnswerDrawer: boolean;
};
export type PracticeFilterOption = {
  value: string;
  label: string;
};

const ANSWER_PANEL_KEY = 'answer';
const EXPLANATION_PANEL_KEY = 'explanation';
const QUESTION_ANSWER_PANEL_KEYS = [ANSWER_PANEL_KEY, EXPLANATION_PANEL_KEY];
const QUESTION_ANSWER_ONLY_PANEL_KEYS = [ANSWER_PANEL_KEY];
export const PRACTICE_FILTER_ALL_VALUE = 'all';
const WRONG_ANSWER_AUTO_REVEAL_STATE: WrongAnswerAutoRevealState = {
  shouldRevealAnswer: true,
  shouldRevealExplanation: true,
  shouldOpenAnswerDrawer: false,
};
const CORRECT_ANSWER_AUTO_ADVANCE_DELAY_MS = 0;
const MIN_PERSISTED_ANSWER_COUNT = 1;
const MAPPING_ANSWER_PAIR_PATTERN = /[A-Z]+-\d+/giu;
const PRACTICE_TYPE_FILTER_SUMMARY_SEPARATOR = '、';
const PROGRESS_RESET_FILTERED_PRACTICE_MODES = new Set<PracticeMode>([
  'wrong',
  'highFrequencyWrong',
  'reviewDue',
  'reviewSoon',
  'cramPack',
]);
const PRACTICE_QUESTION_TYPE_ACCENT_CLASS_NAMES = new Map<string, string>([
  ['单选', 'typeSingleChoice'],
  ['多选', 'typeMultipleChoice'],
  ['填空', 'typeFillBlank'],
  ['判断', 'typeTrueFalse'],
  ['拖拽', 'typeDrag'],
  ['连线', 'typeConnect'],
]);
const PRACTICE_QUESTION_TYPE_FALLBACK_ACCENT_CLASS_NAME = 'typeOther';

export function createPracticeProgressResetRestartExtra(input: {
  currentQuestionIds: number[];
  mode: PracticeMode;
}): Record<string, unknown> | undefined {
  const currentPracticeQuestionLimit = input.currentQuestionIds.length;
  if (currentPracticeQuestionLimit === 0) {
    return undefined;
  }

  if (PROGRESS_RESET_FILTERED_PRACTICE_MODES.has(input.mode)) {
    return { limit: currentPracticeQuestionLimit };
  }

  return {
    questionIds: input.currentQuestionIds,
    limit: currentPracticeQuestionLimit,
  };
}

export function createQuestionNavigationItems(
  questions: StudyQuestion[],
  answeredQuestions: Record<number, StudyQuestion>,
  questionStateOverrides: Record<number, StudyQuestion['state']>,
  answerResults: Record<number, PracticeQuestionAnswerResult>,
): PracticeQuestionNavigationItem[] {
  return questions.map((question, index) => {
    const questionState = getPracticeQuestionState(question, answeredQuestions, questionStateOverrides);
    const answerResult = answerResults[question.id];
    return {
      question: {
        ...question,
        state: questionState,
      },
      index,
      isAnswered: Boolean(answerResult) || hasPersistedAnswerState(questionState),
      isWrong: answerResult?.isCorrect === false || questionState.wrongCount > 0,
    };
  });
}

export function getPracticeQuestionState(
  question: StudyQuestion,
  answeredQuestions: Record<number, StudyQuestion>,
  questionStateOverrides: Record<number, StudyQuestion['state']>,
): StudyQuestion['state'] {
  return questionStateOverrides[question.id] ?? answeredQuestions[question.id]?.state ?? question.state;
}

export function shouldHandleQuestionNavigationShortcut(input: {
  hasCurrentAnswerSelection: boolean;
  isFromAnswerChoiceControl: boolean;
}): boolean {
  return !input.isFromAnswerChoiceControl || input.hasCurrentAnswerSelection;
}

export function shouldAutoSubmitAnswerSelection(input: {
  autoAdvanceOnCorrect: boolean;
  hasSubmittedAnswer: boolean;
  hasRevealedAnswer: boolean;
  isAnswerSubmitting: boolean;
  isMemorizeMode: boolean;
  isSpeedMode: boolean;
  questionType: string;
}): boolean {
  return Boolean(
    (input.isSpeedMode || input.autoAdvanceOnCorrect)
    && !input.isMemorizeMode
    && !input.hasSubmittedAnswer
    && !input.isAnswerSubmitting
    && !input.hasRevealedAnswer
    && (input.questionType === '单选' || input.questionType === '判断')
  );
}

export function normalizePracticeTypeFilterValues(value: unknown): string[] {
  const rawTypeFilterValues = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? [value]
      : [];

  return Array.from(new Set(rawTypeFilterValues
    .filter((rawTypeFilterValue): rawTypeFilterValue is string => typeof rawTypeFilterValue === 'string')
    .map((rawTypeFilterValue) => rawTypeFilterValue.trim())
    .filter((typeFilterValue) => typeFilterValue && typeFilterValue !== PRACTICE_FILTER_ALL_VALUE)));
}

export function isQuestionTypeVisibleByPracticeTypeFilters(questionType: string, activeTypeFilters: string[]): boolean {
  return activeTypeFilters.length === 0 || activeTypeFilters.includes(questionType);
}

export function getPracticeQuestionTypeAccentClassName(questionType: string): string {
  return PRACTICE_QUESTION_TYPE_ACCENT_CLASS_NAMES.get(questionType) ?? PRACTICE_QUESTION_TYPE_FALLBACK_ACCENT_CLASS_NAME;
}

export function createPracticeTypeFilterSummary(activeTypeFilters: string[]): string | null {
  return activeTypeFilters.length > 0
    ? `题型 ${activeTypeFilters.join(PRACTICE_TYPE_FILTER_SUMMARY_SEPARATOR)}`
    : null;
}

export function createPracticeFilterOptions(values: string[], allLabel: string): PracticeFilterOption[] {
  const valueCounts = values.reduce<Map<string, number>>((counts, value) => {
    if (!value) {
      return counts;
    }
    counts.set(value, (counts.get(value) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());

  return [
    { value: PRACTICE_FILTER_ALL_VALUE, label: allLabel },
    ...Array.from(valueCounts.entries())
      .sort(([leftValue], [rightValue]) => compareCoursewareChapterNames(leftValue, rightValue))
      .map(([value, count]) => ({
        value,
        label: `${value} (${count})`,
      })),
  ];
}

export function createSpecificPracticeFilterOptions(values: string[]): PracticeFilterOption[] {
  return createPracticeFilterOptions(values, '')
    .filter((option) => option.value !== PRACTICE_FILTER_ALL_VALUE);
}

export function shouldRenderPracticeStatusNotice(source: string | undefined): boolean {
  return source !== 'range';
}

export function getCorrectAnswerAutoAdvanceDelayMs(): number {
  return CORRECT_ANSWER_AUTO_ADVANCE_DELAY_MS;
}

export function createWrongAnswerAutoRevealState(): WrongAnswerAutoRevealState {
  return { ...WRONG_ANSWER_AUTO_REVEAL_STATE };
}

export function createQuestionAnswerPanelDefaultActiveKeys(input: {
  isAnswerCorrect: boolean | undefined;
  shouldRevealAnswer: boolean;
  shouldRevealExplanation: boolean;
}): string[] {
  if (input.shouldRevealExplanation) {
    return [...QUESTION_ANSWER_PANEL_KEYS];
  }
  if (input.shouldRevealAnswer || input.isAnswerCorrect) {
    return [...QUESTION_ANSWER_ONLY_PANEL_KEYS];
  }
  return [...QUESTION_ANSWER_PANEL_KEYS];
}

export function shouldRevealCurrentPracticeAnswer(input: {
  answerMode: PracticeAnswerMode;
  hasSubmittedAnswer: boolean;
  isGroupAnswerOverviewOpen: boolean;
  shouldRevealWrongAnswer: boolean;
}): boolean {
  return input.isGroupAnswerOverviewOpen
    || Boolean(input.hasSubmittedAnswer && (
      input.answerMode === 'immediate'
      || input.shouldRevealWrongAnswer
    ));
}

export function createPracticeGroupAnswerItems(input: {
  answeredQuestions: Record<number, StudyQuestion>;
  answerResults: Record<number, PracticeQuestionAnswerResult>;
  currentQuestionId: number | null;
  questionDetailCache: Record<number, StudyQuestion>;
  questions: StudyQuestion[];
}): PracticeGroupAnswerItem[] {
  return input.questions.map((question) => {
    const detailedQuestion = input.questionDetailCache[question.id] ?? input.answeredQuestions[question.id] ?? question;
    const answerResult = input.answerResults[question.id];
    const questionState = input.answeredQuestions[question.id]?.state ?? input.questionDetailCache[question.id]?.state ?? question.state;
    return {
      questionId: question.id,
      questionNumber: question.questionNumber,
      referenceAnswer: resolveQuestionReferenceAnswer(detailedQuestion),
      isAnswered: Boolean(input.answeredQuestions[question.id] ?? answerResult) || hasPersistedAnswerState(questionState),
      isCurrent: question.id === input.currentQuestionId,
      isWrong: answerResult?.isCorrect === false,
    };
  });
}

function hasPersistedAnswerState(questionState: StudyQuestion['state']): boolean {
  return questionState.answeredCount >= MIN_PERSISTED_ANSWER_COUNT || Boolean(questionState.lastAnsweredAt);
}

export function shouldRevealPracticeOptions(input: {
  areOptionsRevealed: boolean;
  displayMode: MemorizeDisplayMode;
  hasRevealedAnswer: boolean;
  isMemorizeMode: boolean;
}): boolean {
  return !input.isMemorizeMode
    || input.displayMode !== 'optionsMasked'
    || input.areOptionsRevealed
    || input.hasRevealedAnswer;
}

export function createMemorizeDefaultSelectedAnswers(question: StudyQuestion): string[] {
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  if (!referenceAnswer) {
    return [];
  }

  if (question.type === '连线' || question.type === '拖拽') {
    const mappingAnswers = parseMappingAnswers(referenceAnswer);
    if (mappingAnswers.length > 0) {
      return mappingAnswers;
    }
  }

  const referenceOptionKeys = parseOptionKeysFromAnswer(question, referenceAnswer);
  if (referenceOptionKeys.length === 0) {
    return [referenceAnswer];
  }

  if (question.type === '判断') {
    return getOptionsByKeys(question, referenceOptionKeys).map((option) => option.text);
  }

  return referenceOptionKeys;
}

export function hasQuestionAnswerDetail(question: StudyQuestion | undefined): question is StudyQuestion {
  if (!question) {
    return false;
  }
  if (resolveQuestionReferenceAnswer(question)) {
    return true;
  }
  return hasAuditedAmbiguousAnswerDetail(question);
}

function hasAuditedAmbiguousAnswerDetail(question: StudyQuestion): boolean {
  const structuredExplanation = question.structuredExplanation;
  return typeof question.referenceAnswer === 'string'
    && question.referenceAnswer.trim().length === 0
    && structuredExplanation?.answerDecision.status === 'ambiguous'
    && structuredExplanation.answerDecision.sourceAnswer.trim().length > 0
    && structuredExplanation.answerDecision.gradingAnswer === null
    && structuredExplanation.review.verdict === 'needs-adjudication'
    && structuredExplanation.review.answerConsistent === false
    && hasMatchingStructuredExplanationReviewHash(structuredExplanation)
    && hasCompleteStructuredExplanationQualityGates(structuredExplanation);
}

export function resolvePracticeAnswerPresentation(input: {
  isAnswerRevealed: boolean;
  isExplanationRevealed: boolean;
  isMemorizeMode: boolean;
  memorizeDisplayMode: MemorizeDisplayMode;
  shouldShowAnswer: boolean;
}): {
  shouldRevealAnswer: boolean;
  shouldRevealExplanation: boolean;
} {
  if (input.isMemorizeMode) {
    return {
      shouldRevealAnswer: input.shouldShowAnswer
        || input.isAnswerRevealed
        || input.memorizeDisplayMode !== 'answerMasked',
      shouldRevealExplanation: input.shouldShowAnswer
        || input.isExplanationRevealed
        || input.memorizeDisplayMode !== 'explanationMasked',
    };
  }

  return {
    shouldRevealAnswer: input.shouldShowAnswer || input.isAnswerRevealed || input.memorizeDisplayMode === 'answerFirst',
    shouldRevealExplanation: input.isExplanationRevealed,
  };
}

function parseMappingAnswers(referenceAnswer: string): string[] {
  return Array.from(new Set(
    (referenceAnswer.match(MAPPING_ANSWER_PAIR_PATTERN) ?? [])
      .map((mappingAnswer) => mappingAnswer.toUpperCase()),
  ));
}
