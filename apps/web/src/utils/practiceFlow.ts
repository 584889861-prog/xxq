import type { StudyQuestion } from '../api/client';

export type PracticeQuestionAnswerResult = {
  isCorrect: boolean;
};

export type PracticeQuestionNavigationItem = {
  question: StudyQuestion;
  index: number;
  isAnswered: boolean;
  isWrong: boolean;
};

const CORRECT_ANSWER_AUTO_ADVANCE_DELAY_MS = 0;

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
      isAnswered: Boolean(answerResult),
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

export function shouldRenderPracticeStatusNotice(source: string | undefined): boolean {
  return source !== 'range';
}

export function getCorrectAnswerAutoAdvanceDelayMs(): number {
  return CORRECT_ANSWER_AUTO_ADVANCE_DELAY_MS;
}
