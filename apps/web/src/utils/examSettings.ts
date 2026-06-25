export interface CreateExamStartOptionsInput {
  questionCount: number;
  durationMinutes: number;
  selectedQuestionTypes: string[];
  questionTypePoints: Record<string, number>;
  defaultQuestionTypePoints: Record<string, number>;
  minQuestionCount: number;
  maxQuestionCount: number;
  maxDurationMinutes: number;
  minQuestionTypePoint: number;
  maxQuestionTypePoint: number;
}

export interface NormalizedExamStartOptions {
  questionCount: number;
  durationMinutes: number;
  questionTypes: string[];
  questionTypePoints: Record<string, number>;
}

export function createExamStartOptions(input: CreateExamStartOptionsInput): NormalizedExamStartOptions | null {
  const questionTypes = Array.from(new Set(input.selectedQuestionTypes.map((questionType) => questionType.trim()).filter(Boolean)));
  if (questionTypes.length === 0) {
    return null;
  }

  return {
    questionCount: clampInteger(input.questionCount, input.minQuestionCount, input.maxQuestionCount),
    durationMinutes: clampInteger(input.durationMinutes, 1, input.maxDurationMinutes),
    questionTypes,
    questionTypePoints: Object.fromEntries(questionTypes.map((questionType) => [
      questionType,
      clampInteger(
        input.questionTypePoints[questionType] ?? input.defaultQuestionTypePoints[questionType] ?? input.minQuestionTypePoint,
        input.minQuestionTypePoint,
        input.maxQuestionTypePoint,
      ),
    ])),
  };
}

function clampInteger(value: number, minValue: number, maxValue: number): number {
  if (!Number.isFinite(value)) {
    return minValue;
  }
  return Math.min(maxValue, Math.max(minValue, Math.trunc(value)));
}
