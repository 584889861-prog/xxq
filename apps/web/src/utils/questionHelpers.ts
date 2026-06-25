
import type { StudyQuestion } from '../api/client';
import {
  ANSWER_CHOICE_GROUP_SELECTOR,
  CHART_PERCENT_MAX,
  CHART_PERCENT_MIN,
  KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR,
  MASTERY_LEVELS,
  OPTION_LABEL_CODE_OFFSET,
} from '../appConstants';
import type { AiSimilarQuestionDraft } from '../types';

const OPTION_SUMMARY_TEXT_LIMIT = 96;
const REFERENCE_ANSWER_TEXT_PATTERN = /参考答案[：:]\s*([^<\r\n]+)/u;

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isKeyboardEventFromTextInput(event: KeyboardEvent): boolean {
  if (!(event.target instanceof HTMLElement)) {
    return false;
  }

  const ignoredTarget = event.target.closest(KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR);
  if (!(ignoredTarget instanceof HTMLElement)) {
    return false;
  }

  if (ignoredTarget.tagName.toUpperCase() !== 'INPUT') {
    return true;
  }

  const inputType = ignoredTarget.getAttribute('type')?.toLowerCase() ?? 'text';
  return !NON_TEXT_INPUT_TYPES.has(inputType);
}

export function isKeyboardEventFromAnswerChoiceControl(event: KeyboardEvent): boolean {
  return event.target instanceof HTMLElement
    && Boolean(event.target.closest(ANSWER_CHOICE_GROUP_SELECTOR));
}

export function getNormalizedKeyboardKey(event: KeyboardEvent): string {
  return event.key.toUpperCase();
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return CHART_PERCENT_MIN;
  }

  return Math.min(CHART_PERCENT_MAX, Math.max(CHART_PERCENT_MIN, Math.round(value)));
}

export function getMasteryLevel(question: StudyQuestion) {
  if (question.state.mastery === '掌握') {
    return MASTERY_LEVELS[5];
  }
  if (question.state.mastery === '模糊') {
    return question.state.correctCount > question.state.wrongCount ? MASTERY_LEVELS[4] : MASTERY_LEVELS[3];
  }
  if (question.state.mastery === '不会') {
    return question.state.answeredCount > 0 ? MASTERY_LEVELS[1] : MASTERY_LEVELS[2];
  }
  return MASTERY_LEVELS[0];
}

export function hasSelectedAnswer(question: StudyQuestion, selectedAnswers: string[]): boolean {
  if (question.type === '填空' || question.type === '拖拽' || question.type === '连线') {
    return selectedAnswers.some((answer) => answer.trim().length > 0);
  }

  return selectedAnswers.length > 0;
}

export function speakText(text: string) {
  if (!('speechSynthesis' in window)) {
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  window.speechSynthesis.speak(utterance);
}

export function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatSimilarQuestionDraft(draft: AiSimilarQuestionDraft): string {
  return [
    draft.type ? `题型：${draft.type}` : '',
    `题目：${draft.question}`,
    draft.options?.length
      ? `选项：\n${draft.options.map((option, index) => `${String.fromCharCode(OPTION_LABEL_CODE_OFFSET + index)}. ${option}`).join('\n')}`
      : '',
    `参考答案：${draft.referenceAnswer}`,
    `解析：${draft.explanation}`,
  ].filter(Boolean).join('\n');
}

export type ReferenceAnswerOptionSummary = {
  key: string;
  text: string;
  label: string;
};
export type AnswerOptionReview = {
  correctOptionKeys: string[];
  wrongOptionKeys: string[];
};

export function resolveQuestionReferenceAnswer(question: StudyQuestion): string {
  const directReferenceAnswer = question.referenceAnswer?.trim();
  if (directReferenceAnswer) {
    return directReferenceAnswer;
  }

  const extractedAnswer = extractReferenceAnswerFromText(question.answerHtml)
    || extractReferenceAnswerFromText(question.answerText);
  if (extractedAnswer) {
    return extractedAnswer;
  }

  const referenceOptions = question.options.filter((option) => option.isReference);
  if (referenceOptions.length === 0) {
    return '';
  }

  return referenceOptions
    .map((option) => question.type === '判断' ? stripHtmlText(option.text) : option.key || stripHtmlText(option.text))
    .filter(Boolean)
    .join('，');
}

export function createReferenceAnswerOptionSummaries(question: StudyQuestion): ReferenceAnswerOptionSummary[] {
  return getOptionsByKeys(question, parseOptionKeysFromAnswer(question, resolveQuestionReferenceAnswer(question)))
    .map((option) => ({
      key: option.key,
      text: stripHtmlText(option.text),
      label: formatOptionSummary(option),
    }));
}

export function createQuestionAnswerKeyPointItems(question: StudyQuestion): string[] {
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  const referenceAnswerOptionSummaries = createReferenceAnswerOptionSummaries(question);
  const correctAnswerPoint = referenceAnswerOptionSummaries.length > 0
    ? `正确项：${referenceAnswerOptionSummaries.map((summary) => summary.label).join('；')}`
    : referenceAnswer ? `正确答案：${referenceAnswer}` : '';

  return [
    correctAnswerPoint,
    question.knowledgePoint ? `考点：${question.knowledgePoint}` : '',
    question.chapter ? `章节：${question.chapter}` : '',
    question.tags.length > 0 ? `标签：${question.tags.join('、')}` : '',
  ].filter(Boolean);
}

export function createAnswerOptionReview(question: StudyQuestion): AnswerOptionReview {
  const correctOptionKeys = parseOptionKeysFromAnswer(question, resolveQuestionReferenceAnswer(question));
  const correctOptionKeySet = new Set(correctOptionKeys);
  const wrongOptionKeys = question.options
    .map((option) => option.key.trim().toUpperCase())
    .filter((optionKey) => optionKey && !correctOptionKeySet.has(optionKey));

  return {
    correctOptionKeys,
    wrongOptionKeys,
  };
}

export function parseOptionKeysFromAnswer(question: StudyQuestion, answer: string): string[] {
  const optionKeySet = createOptionKeySet(question);
  const normalizedAnswer = stripHtmlText(answer).trim();
  if (!normalizedAnswer) {
    return [];
  }

  const matchedTextOption = question.options.find((option) => normalizeAnswerToken(option.text) === normalizeAnswerToken(normalizedAnswer));
  if (matchedTextOption) {
    return [matchedTextOption.key];
  }

  const compactAnswer = normalizedAnswer
    .replace(/[,\s，、;；|/\\]+/gu, '')
    .toUpperCase();
  if (compactAnswer && [...compactAnswer].every((char) => optionKeySet.has(char))) {
    return uniqueValues([...compactAnswer]);
  }

  const answerTokens = normalizedAnswer.toUpperCase().match(/[A-Z]+/gu) ?? [];
  const optionKeys = answerTokens.flatMap((token) => {
    if (optionKeySet.has(token)) {
      return [token];
    }
    if ([...token].every((char) => optionKeySet.has(char))) {
      return [...token];
    }
    return [];
  });

  return uniqueValues(optionKeys);
}

export function parseSelectedOptionKeys(question: StudyQuestion, selectedAnswers: string[]): string[] {
  const optionKeySet = createOptionKeySet(question);
  const optionKeys = selectedAnswers.flatMap((selectedAnswer) => {
    const selectedToken = normalizeAnswerToken(selectedAnswer);
    if (optionKeySet.has(selectedToken)) {
      return [selectedToken];
    }
    const matchedOption = question.options.find((option) => normalizeAnswerToken(option.text) === selectedToken);
    return matchedOption ? [matchedOption.key] : [];
  });

  return uniqueValues(optionKeys);
}

export function getOptionsByKeys(question: StudyQuestion, optionKeys: string[]): StudyQuestion['options'] {
  const optionKeySet = new Set(optionKeys);
  return question.options.filter((option) => optionKeySet.has(option.key.trim().toUpperCase()));
}

export function formatOptionSummary(option: StudyQuestion['options'][number]): string {
  const optionText = stripHtmlText(option.text);
  const summaryText = optionText.length > OPTION_SUMMARY_TEXT_LIMIT
    ? `${optionText.slice(0, OPTION_SUMMARY_TEXT_LIMIT)}...`
    : optionText;
  return option.key ? `${option.key}. ${summaryText}` : summaryText;
}

export function stripHtmlText(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/giu, '')
    .replace(/<style[\s\S]*?<\/style>/giu, '')
    .replace(/<[^>]+>/gu, '')
    .replace(/&nbsp;/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function createOptionKeySet(question: StudyQuestion): Set<string> {
  return new Set(question.options.map((option) => option.key.trim().toUpperCase()).filter(Boolean));
}

function normalizeAnswerToken(value: string): string {
  return stripHtmlText(value)
    .replace(/[.。:：]/gu, '')
    .trim()
    .toUpperCase();
}

function extractReferenceAnswerFromText(value: string | undefined): string {
  const answerMatch = value?.match(REFERENCE_ANSWER_TEXT_PATTERN);
  const extractedAnswer = stripHtmlText(answerMatch?.[1] ?? '');
  return extractedAnswer.replace(/[。；;]\s*$/u, '').trim();
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values));
}
