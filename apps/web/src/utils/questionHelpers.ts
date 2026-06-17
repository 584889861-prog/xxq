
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
