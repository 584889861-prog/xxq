import type { JudgementResult, NormalizedAnswer, QuestionType } from './types.js';

const MAPPING_ANSWER_PATTERN = /^[A-Z]+-\d+$/i;
const COMPACT_MULTIPLE_CHOICE_ANSWER_PATTERN = /^[A-Z]{2,}$/i;
const TRUE_FALSE_ANSWER_ALIASES = new Map<string, string>([
  ['A', '对'],
  ['B', '错'],
  ['正确', '对'],
  ['错误', '错'],
  ['对', '对'],
  ['错', '错'],
]);
const FILL_ANSWER_EQUIVALENT_TEXTS: ReadonlyArray<readonly [string, string]> = [
  ['模版', '模板'],
];

export function normalizeReferenceAnswer(rawAnswer: string, questionType: QuestionType): NormalizedAnswer {
  return {
    type: questionType,
    raw: rawAnswer,
    values: normalizeAnswerValues(questionType, [rawAnswer])
  };
}

export function judgeAnswer(
  questionType: QuestionType,
  referenceAnswer: NormalizedAnswer,
  submittedAnswers: string[]
): JudgementResult {
  const submittedValues = normalizeAnswerValues(questionType, submittedAnswers);
  const referenceValues = referenceAnswer.values;
  const isCorrect = answersEqual(questionType, referenceValues, submittedValues);

  return {
    isCorrect,
    submittedValues,
    referenceValues,
  };
}

export function normalizeAnswerValues(questionType: QuestionType, answerValues: string[]): string[] {
  const flattenedAnswers = questionType === '填空'
    ? answerValues
      .map((answerValue) => normalizeSingleValue(questionType, answerValue))
      .filter((answerValue) => answerValue.length > 0)
    : answerValues
      .flatMap((answerValue) => splitAnswerValue(questionType, answerValue))
      .map((answerValue) => normalizeSingleValue(questionType, answerValue))
      .filter((answerValue) => answerValue.length > 0);

  if (questionType === '多选' || questionType === '拖拽' || questionType === '连线') {
    return [...new Set(flattenedAnswers)];
  }

  return flattenedAnswers.slice(0, 1);
}

function splitAnswerValue(questionType: QuestionType, answerValue: string): string[] {
  const trimmedAnswer = answerValue.trim();
  if (trimmedAnswer.length === 0) {
    return [];
  }

  if (MAPPING_ANSWER_PATTERN.test(trimmedAnswer)) {
    return [trimmedAnswer];
  }

  const separatedAnswers = trimmedAnswer.split(/[，,、\s]+/u).filter((separatedAnswer) => separatedAnswer.length > 0);
  if (questionType === '多选') {
    return separatedAnswers.flatMap(splitCompactMultipleChoiceAnswer);
  }

  return separatedAnswers;
}

function splitCompactMultipleChoiceAnswer(answerValue: string): string[] {
  if (!COMPACT_MULTIPLE_CHOICE_ANSWER_PATTERN.test(answerValue)) {
    return [answerValue];
  }

  return Array.from(answerValue);
}

function normalizeSingleValue(questionType: QuestionType, answerValue: string): string {
  const compactValue = answerValue.trim().replace(/\s+/gu, '');

  if (questionType === '判断') {
    return normalizeTrueFalseValue(compactValue);
  }

  if (questionType === '填空') {
    return compactValue.normalize('NFKC');
  }

  return compactValue.toUpperCase();
}

function normalizeTrueFalseValue(answerValue: string): string {
  return TRUE_FALSE_ANSWER_ALIASES.get(answerValue.toUpperCase()) ?? answerValue;
}

function answersEqual(questionType: QuestionType, referenceValues: string[], submittedValues: string[]): boolean {
  if (referenceValues.length !== submittedValues.length) {
    return false;
  }

  if (questionType === '多选' || questionType === '拖拽' || questionType === '连线') {
    const submittedSet = new Set(submittedValues);
    return referenceValues.every((referenceValue) => submittedSet.has(referenceValue));
  }

  if (questionType === '填空') {
    return normalizeFillValue(referenceValues[0] ?? '') === normalizeFillValue(submittedValues[0] ?? '');
  }

  return referenceValues[0] === submittedValues[0];
}

function normalizeFillValue(answerValue: string): string {
  return normalizeEquivalentFillText(answerValue.trim().replace(/\s+/gu, '').normalize('NFKC').toLocaleLowerCase());
}

function normalizeEquivalentFillText(answerValue: string): string {
  return FILL_ANSWER_EQUIVALENT_TEXTS.reduce(
    (normalizedAnswerValue, [searchText, replaceText]) => normalizedAnswerValue.split(searchText).join(replaceText),
    answerValue,
  );
}
