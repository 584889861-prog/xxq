import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from '../constants';

export interface PracticeSettings {
  autoAdvanceOnCorrect: boolean;
  revealAnswerOnWrong: boolean;
  batchSize: number;
  autoReadQuestion: boolean;
  autoReadExplanationOnWrong: boolean;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  speechVoiceURI: string | null;
  celebrationEffectsEnabled: boolean;
  successSoundEnabled: boolean;
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  autoAdvanceOnCorrect: true,
  revealAnswerOnWrong: true,
  batchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
  autoReadQuestion: false,
  autoReadExplanationOnWrong: false,
  speechRate: 1,
  speechPitch: 1,
  speechVolume: 1,
  speechVoiceURI: null,
  celebrationEffectsEnabled: true,
  successSoundEnabled: true,
};

const PRACTICE_SETTINGS_STORAGE_KEY = 'xqq-study.practice-settings';
const PRACTICE_SETTINGS_VERSION = 5;
const AUTO_ADVANCE_SETTING_MIN_VERSION = 3;
const MIN_SPEECH_RATE = 0.5;
const MAX_SPEECH_RATE = 2;
const MIN_SPEECH_PITCH = 0;
const MAX_SPEECH_PITCH = 2;
const MIN_SPEECH_VOLUME = 0;
const MAX_SPEECH_VOLUME = 1;

export function loadPracticeSettings(): PracticeSettings {
  return loadSavedPracticeSettings() ?? DEFAULT_PRACTICE_SETTINGS;
}

export function loadSavedPracticeSettings(): PracticeSettings | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const rawSettings = window.localStorage.getItem(PRACTICE_SETTINGS_STORAGE_KEY);
    if (!rawSettings) {
      return null;
    }
    const parsedSettings = JSON.parse(rawSettings) as Partial<PracticeSettings> & { version?: number };
    const shouldUseStoredAutoAdvanceSetting = typeof parsedSettings.version === 'number'
      && parsedSettings.version >= AUTO_ADVANCE_SETTING_MIN_VERSION;
    return {
      autoAdvanceOnCorrect: shouldUseStoredAutoAdvanceSetting && typeof parsedSettings.autoAdvanceOnCorrect === 'boolean'
        ? parsedSettings.autoAdvanceOnCorrect
        : DEFAULT_PRACTICE_SETTINGS.autoAdvanceOnCorrect,
      revealAnswerOnWrong: typeof parsedSettings.revealAnswerOnWrong === 'boolean'
        ? parsedSettings.revealAnswerOnWrong
        : DEFAULT_PRACTICE_SETTINGS.revealAnswerOnWrong,
      batchSize: normalizePracticeBatchSize(parsedSettings.batchSize),
      autoReadQuestion: typeof parsedSettings.autoReadQuestion === 'boolean'
        ? parsedSettings.autoReadQuestion
        : DEFAULT_PRACTICE_SETTINGS.autoReadQuestion,
      autoReadExplanationOnWrong: typeof parsedSettings.autoReadExplanationOnWrong === 'boolean'
        ? parsedSettings.autoReadExplanationOnWrong
        : DEFAULT_PRACTICE_SETTINGS.autoReadExplanationOnWrong,
      speechRate: normalizeSpeechRate(parsedSettings.speechRate),
      speechPitch: normalizeSpeechPitch(parsedSettings.speechPitch),
      speechVolume: normalizeSpeechVolume(parsedSettings.speechVolume),
      speechVoiceURI: typeof parsedSettings.speechVoiceURI === 'string' && parsedSettings.speechVoiceURI.trim()
        ? parsedSettings.speechVoiceURI
        : DEFAULT_PRACTICE_SETTINGS.speechVoiceURI,
      celebrationEffectsEnabled: typeof parsedSettings.celebrationEffectsEnabled === 'boolean'
        ? parsedSettings.celebrationEffectsEnabled
        : DEFAULT_PRACTICE_SETTINGS.celebrationEffectsEnabled,
      successSoundEnabled: typeof parsedSettings.successSoundEnabled === 'boolean'
        ? parsedSettings.successSoundEnabled
        : DEFAULT_PRACTICE_SETTINGS.successSoundEnabled,
    };
  } catch {
    return null;
  }
}

export function savePracticeSettings(practiceSettings: PracticeSettings): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(PRACTICE_SETTINGS_STORAGE_KEY, JSON.stringify({
    autoAdvanceOnCorrect: practiceSettings.autoAdvanceOnCorrect,
    revealAnswerOnWrong: practiceSettings.revealAnswerOnWrong,
    batchSize: practiceSettings.batchSize,
    autoReadQuestion: practiceSettings.autoReadQuestion,
    autoReadExplanationOnWrong: practiceSettings.autoReadExplanationOnWrong,
    speechRate: practiceSettings.speechRate,
    speechPitch: practiceSettings.speechPitch,
    speechVolume: practiceSettings.speechVolume,
    speechVoiceURI: practiceSettings.speechVoiceURI,
    celebrationEffectsEnabled: practiceSettings.celebrationEffectsEnabled,
    successSoundEnabled: practiceSettings.successSoundEnabled,
    version: PRACTICE_SETTINGS_VERSION,
  }));
}

export function createPracticeSettingsSummaryItems(practiceSettings: PracticeSettings, isSpeechSupported: boolean): string[] {
  const summaryItems = [`每组 ${normalizePracticeBatchSize(practiceSettings.batchSize)} 题`];
  if (practiceSettings.autoAdvanceOnCorrect) {
    summaryItems.push('答对自动下一题');
  }
  if (practiceSettings.revealAnswerOnWrong) {
    summaryItems.push('答错显示解析');
  }
  if (practiceSettings.celebrationEffectsEnabled) {
    summaryItems.push('答对烟花');
  }
  if (practiceSettings.successSoundEnabled) {
    summaryItems.push('胜利提示音');
  }
  if (!isSpeechSupported) {
    summaryItems.push('语音不可用');
    return summaryItems;
  }

  const speechSummaryItems: string[] = [];
  if (practiceSettings.autoReadQuestion) {
    speechSummaryItems.push('自动读题');
  }
  if (practiceSettings.revealAnswerOnWrong && practiceSettings.autoReadExplanationOnWrong) {
    speechSummaryItems.push('错题读解析');
  }
  if (speechSummaryItems.length > 0) {
    summaryItems.push(speechSummaryItems.join('、'));
  }
  return summaryItems;
}

export function normalizePracticeBatchSize(value: unknown): number {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) {
    return DEFAULT_PRACTICE_SETTINGS.batchSize;
  }
  return Math.min(QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS, Math.max(1, Math.trunc(numericValue)));
}

function normalizeSpeechRate(value: unknown): number {
  return normalizeSpeechNumber(value, MIN_SPEECH_RATE, MAX_SPEECH_RATE, DEFAULT_PRACTICE_SETTINGS.speechRate);
}

function normalizeSpeechPitch(value: unknown): number {
  return normalizeSpeechNumber(value, MIN_SPEECH_PITCH, MAX_SPEECH_PITCH, DEFAULT_PRACTICE_SETTINGS.speechPitch);
}

function normalizeSpeechVolume(value: unknown): number {
  return normalizeSpeechNumber(value, MIN_SPEECH_VOLUME, MAX_SPEECH_VOLUME, DEFAULT_PRACTICE_SETTINGS.speechVolume);
}

function normalizeSpeechNumber(value: unknown, minValue: number, maxValue: number, fallbackValue: number): number {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) {
    return fallbackValue;
  }
  return Math.min(maxValue, Math.max(minValue, numericValue));
}
