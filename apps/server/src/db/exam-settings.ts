import { DEFAULT_EXAM_QUESTION_TYPE_POINTS } from '../constants.js';

export interface ExamAnswerScoreInput {
  questionType: string;
  isCorrect: boolean;
}

const DEFAULT_EXAM_QUESTION_TYPE_POINT = 1;

export function normalizeExamQuestionTypes(questionTypes: string[] | undefined): string[] {
  if (!questionTypes) {
    return [];
  }
  return Array.from(new Set(questionTypes.map((questionType) => questionType.trim()).filter(Boolean)));
}

export function normalizeExamQuestionTypePoints(questionTypePoints: Record<string, number> | undefined): Record<string, number> {
  if (!questionTypePoints) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(questionTypePoints)
      .map(([questionType, point]) => [questionType.trim(), Number(point)] as const)
      .filter(([questionType, point]) => questionType && Number.isFinite(point) && point > 0)
  );
}

export function calculateWeightedExamScore(
  answers: ExamAnswerScoreInput[],
  questionTypePoints: Record<string, number>,
): number {
  const totalPoints = answers.reduce((pointSum, answer) => pointSum + getQuestionTypePoint(questionTypePoints, answer.questionType), 0);
  if (totalPoints <= 0) {
    return 0;
  }

  const correctPoints = answers.reduce((pointSum, answer) => (
    answer.isCorrect ? pointSum + getQuestionTypePoint(questionTypePoints, answer.questionType) : pointSum
  ), 0);
  return Math.round((correctPoints / totalPoints) * 100);
}

export function getQuestionTypePoint(questionTypePoints: Record<string, number>, questionType: string): number {
  const configuredPoint = questionTypePoints[questionType];
  if (typeof configuredPoint === 'number' && Number.isFinite(configuredPoint) && configuredPoint > 0) {
    return configuredPoint;
  }
  return DEFAULT_EXAM_QUESTION_TYPE_POINTS[questionType as keyof typeof DEFAULT_EXAM_QUESTION_TYPE_POINTS]
    ?? DEFAULT_EXAM_QUESTION_TYPE_POINT;
}
