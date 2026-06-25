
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
const SPEECH_SENTENCE_END_PATTERN = /[。！？!?；;：:]$/u;
const QUESTION_IMAGE_SPEECH_HINT = '本题包含图片，请查看图示。';
const EMPTY_EXPLANATION_SPEECH_TEXT = '本题暂无文字解析，请查看答案或图片参考。';
const QUESTION_TYPE_SPEECH_LABEL_PATTERN = /(?:单选|多选|判断|填空|拖拽|连线)\s*题?/u;
const QUESTION_TYPE_SPEECH_PREFIX_PATTERN = new RegExp(
  `^(?:[（(【\\[]\\s*)?${QUESTION_TYPE_SPEECH_LABEL_PATTERN.source}(?:\\s*[）)】\\]])?\\s*[.．。:：,，、;；\\s]+`,
  'u',
);
const QUESTION_TYPE_SPEECH_SUFFIX_PATTERN = new RegExp(
  `[（(【\\[]\\s*${QUESTION_TYPE_SPEECH_LABEL_PATTERN.source}\\s*[）)】\\]]\\s*$`,
  'u',
);
const QUESTION_STEM_CLEANUP_MAX_ATTEMPTS = 3;
const QUESTION_NUMBER_PREFIX_TRAILING_DOT_PATTERN = '[.．。]';
const QUESTION_NUMBER_PREFIX_TRAILING_SEPARATOR_PATTERN = '[、,，:：;；)）\\-]';
const OPTION_KEY_PREFIX_SEPARATOR_PATTERN = '[.．。、,，:：;；)）\\-]';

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

export interface SpeechPlaybackOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  voiceURI?: string | null;
}

export function speakText(text: string, options: SpeechPlaybackOptions = {}): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return false;
  }
  const speechText = text.trim();
  if (!speechText) {
    return false;
  }
  const speechSynthesis = window.speechSynthesis;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(speechText);
  utterance.lang = 'zh-CN';
  utterance.rate = options.rate ?? 1;
  utterance.pitch = options.pitch ?? 1;
  utterance.volume = options.volume ?? 1;
  const selectedVoice = options.voiceURI
    ? speechSynthesis.getVoices().find((voice) => voice.voiceURI === options.voiceURI)
    : null;
  if (selectedVoice) {
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice.lang || utterance.lang;
  }
  speechSynthesis.speak(utterance);
  return true;
}

export function cancelSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function createQuestionSpeechText(question: StudyQuestion): string {
  const questionTextParts = [
    `第 ${question.questionNumber} 题。`,
    ensureSpeechSentence(createQuestionStemSpeechText(question)),
    hasQuestionImage(question) ? QUESTION_IMAGE_SPEECH_HINT : '',
    ...question.options.map(createOptionSpeechText),
  ].filter(Boolean);
  return normalizeSpeechText(questionTextParts.join(''));
}

export function createMemorizeQuestionSpeechText(question: StudyQuestion): string {
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  const referenceOptionKeys = parseOptionKeysFromAnswer(question, referenceAnswer);
  const referenceOptions = getOptionsByKeys(question, referenceOptionKeys);
  const answerSpeechParts = referenceOptions.length > 0
    ? referenceOptions.map(createCorrectOptionSpeechText)
    : [createReferenceAnswerSpeechText(referenceAnswer)];
  const speechTextParts = [
    `第 ${question.questionNumber} 题。`,
    ensureSpeechSentence(createQuestionStemSpeechText(question)),
    hasQuestionImage(question) ? QUESTION_IMAGE_SPEECH_HINT : '',
    ...answerSpeechParts,
    '解析。',
    ensureSpeechSentence(createQuestionExplanationSpeechText(question)),
  ].filter(Boolean);

  return normalizeSpeechText(speechTextParts.join(''));
}

export function createQuestionExplanationSpeechText(question: StudyQuestion): string {
  const explanationText = [
    stripHtmlText(question.explanation ?? ''),
    stripHtmlText(question.explanationHtml ?? ''),
  ].filter(Boolean).join(' ');
  return normalizeSpeechText(explanationText || EMPTY_EXPLANATION_SPEECH_TEXT);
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

function createOptionSpeechText(option: StudyQuestion['options'][number]): string {
  const optionText = removeOptionKeySpeechPrefix(stripHtmlText(option.html || option.text), option.key);
  if (!optionText) {
    return '';
  }
  return option.key ? `选项 ${option.key}，${optionText}。` : `${optionText}。`;
}

function createCorrectOptionSpeechText(option: StudyQuestion['options'][number]): string {
  const optionText = removeOptionKeySpeechPrefix(stripHtmlText(option.html || option.text), option.key);
  if (!optionText) {
    return '';
  }
  return option.key ? `正确选项 ${option.key}，${optionText}。` : `${optionText}。`;
}

function createReferenceAnswerSpeechText(referenceAnswer: string): string {
  const referenceAnswerText = stripHtmlText(referenceAnswer);
  return referenceAnswerText ? ensureSpeechSentence(`正确答案，${referenceAnswerText}`) : '';
}

function createQuestionStemSpeechText(question: StudyQuestion): string {
  let speechText = stripHtmlText(question.questionHtml || question.question);
  for (let cleanupAttempt = 0; cleanupAttempt < QUESTION_STEM_CLEANUP_MAX_ATTEMPTS; cleanupAttempt += 1) {
    const previousSpeechText = speechText;
    speechText = removeQuestionNumberSpeechPrefix(speechText, question.questionNumber);
    speechText = removeQuestionTypeSpeechLabels(speechText);
    if (speechText === previousSpeechText) {
      break;
    }
  }
  return speechText;
}

function removeQuestionNumberSpeechPrefix(value: string, questionNumber: number): string {
  const escapedQuestionNumber = escapeRegExp(String(questionNumber));
  const questionNumberPrefixPattern = new RegExp(
    `^(?:第\\s*${escapedQuestionNumber}\\s*题\\s*(?:[.．。:：,，、;；\\-]\\s*)?|[（(]\\s*${escapedQuestionNumber}\\s*[）)]\\s*(?:[.．。:：,，、;；\\-]\\s*)?|${escapedQuestionNumber}\\s*${QUESTION_NUMBER_PREFIX_TRAILING_SEPARATOR_PATTERN}\\s*|${escapedQuestionNumber}\\s*${QUESTION_NUMBER_PREFIX_TRAILING_DOT_PATTERN}\\s*(?![0-9A-Za-z]))`,
    'u',
  );
  return normalizeSpeechText(value.replace(questionNumberPrefixPattern, ''));
}

function removeQuestionTypeSpeechLabels(value: string): string {
  return normalizeSpeechText(
    value
      .replace(QUESTION_TYPE_SPEECH_PREFIX_PATTERN, '')
      .replace(QUESTION_TYPE_SPEECH_SUFFIX_PATTERN, ''),
  );
}

function removeOptionKeySpeechPrefix(value: string, optionKey: string): string {
  const normalizedOptionText = normalizeSpeechText(value);
  const trimmedOptionKey = optionKey.trim();
  if (!trimmedOptionKey) {
    return normalizedOptionText;
  }

  const escapedOptionKey = escapeRegExp(trimmedOptionKey);
  const optionKeyPrefixPattern = new RegExp(
    `^(?:[（(]\\s*${escapedOptionKey}\\s*[）)]\\s*|${escapedOptionKey}\\s*${OPTION_KEY_PREFIX_SEPARATOR_PATTERN}\\s*)`,
    'iu',
  );
  return normalizeSpeechText(normalizedOptionText.replace(optionKeyPrefixPattern, ''));
}

function hasQuestionImage(question: StudyQuestion): boolean {
  return question.images.some((image) => image.field === 'questionHtml');
}

function normalizeSpeechText(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function ensureSpeechSentence(value: string): string {
  const normalizedValue = normalizeSpeechText(value);
  if (!normalizedValue || SPEECH_SENTENCE_END_PATTERN.test(normalizedValue)) {
    return normalizedValue;
  }
  return `${normalizedValue}。`;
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values));
}
