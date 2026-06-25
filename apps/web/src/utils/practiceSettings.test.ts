import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRACTICE_SETTINGS, loadSavedPracticeSettings, savePracticeSettings } from './practiceSettings';

describe('practice settings persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('distinguishes missing saved settings from default settings', () => {
    vi.stubGlobal('window', { localStorage: createLocalStorageStub() });

    expect(loadSavedPracticeSettings()).toBeNull();
  });

  it('loads saved batch size as a user habit', () => {
    const localStorageStub = createLocalStorageStub();
    vi.stubGlobal('window', { localStorage: localStorageStub });

    savePracticeSettings({
      ...DEFAULT_PRACTICE_SETTINGS,
      autoAdvanceOnCorrect: true,
      revealAnswerOnWrong: true,
      batchSize: 50,
    });

    expect(loadSavedPracticeSettings()?.batchSize).toBe(50);
  });

  it('loads saved speech playback settings as user habits', () => {
    const localStorageStub = createLocalStorageStub();
    vi.stubGlobal('window', { localStorage: localStorageStub });

    savePracticeSettings({
      ...DEFAULT_PRACTICE_SETTINGS,
      autoAdvanceOnCorrect: true,
      revealAnswerOnWrong: true,
      batchSize: 20,
      autoReadQuestion: true,
      autoReadExplanationOnWrong: true,
      speechRate: 1.25,
      speechPitch: 0.85,
      speechVolume: 0.6,
      speechVoiceURI: 'Microsoft Xiaoxiao Online',
    });

    expect(loadSavedPracticeSettings()).toMatchObject({
      autoReadQuestion: true,
      autoReadExplanationOnWrong: true,
      speechRate: 1.25,
      speechPitch: 0.85,
      speechVolume: 0.6,
      speechVoiceURI: 'Microsoft Xiaoxiao Online',
    });
  });
});

function createLocalStorageStub(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}
