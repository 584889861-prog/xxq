import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from '../constants';

export interface PracticeSettings {
  autoAdvanceOnCorrect: boolean;
  revealAnswerOnWrong: boolean;
  batchSize: number;
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  autoAdvanceOnCorrect: true,
  revealAnswerOnWrong: true,
  batchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
};

const PRACTICE_SETTINGS_STORAGE_KEY = 'xqq-study.practice-settings';
const PRACTICE_SETTINGS_VERSION = 3;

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
    const shouldUseStoredAutoAdvanceSetting = parsedSettings.version === PRACTICE_SETTINGS_VERSION;
    return {
      autoAdvanceOnCorrect: shouldUseStoredAutoAdvanceSetting && typeof parsedSettings.autoAdvanceOnCorrect === 'boolean'
        ? parsedSettings.autoAdvanceOnCorrect
        : DEFAULT_PRACTICE_SETTINGS.autoAdvanceOnCorrect,
      revealAnswerOnWrong: typeof parsedSettings.revealAnswerOnWrong === 'boolean'
        ? parsedSettings.revealAnswerOnWrong
        : DEFAULT_PRACTICE_SETTINGS.revealAnswerOnWrong,
      batchSize: normalizePracticeBatchSize(parsedSettings.batchSize),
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
    ...practiceSettings,
    version: PRACTICE_SETTINGS_VERSION,
  }));
}

export function normalizePracticeBatchSize(value: unknown): number {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) {
    return DEFAULT_PRACTICE_SETTINGS.batchSize;
  }
  return Math.min(QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS, Math.max(1, Math.trunc(numericValue)));
}
