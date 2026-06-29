import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPracticeSettingsSummaryItems,
  DEFAULT_PRACTICE_SETTINGS,
  loadSavedPracticeSettings,
  savePracticeSettings,
} from './practiceSettings';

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

  it('loads positive reward settings as user habits', () => {
    const localStorageStub = createLocalStorageStub();
    vi.stubGlobal('window', { localStorage: localStorageStub });

    savePracticeSettings({
      ...DEFAULT_PRACTICE_SETTINGS,
      live2dCompanionEnabled: false,
      celebrationEffectsEnabled: false,
      successSoundEnabled: false,
    });

    expect(loadSavedPracticeSettings()).toMatchObject({
      live2dCompanionEnabled: false,
      celebrationEffectsEnabled: false,
      successSoundEnabled: false,
    });
  });

  it('creates compact summary items for the collapsed practice controls', () => {
    expect(createPracticeSettingsSummaryItems({
      ...DEFAULT_PRACTICE_SETTINGS,
      autoAdvanceOnCorrect: true,
      revealAnswerOnWrong: true,
      batchSize: 30,
      autoReadQuestion: true,
      autoReadExplanationOnWrong: true,
    }, true)).toEqual([
      '每组 30 题',
      '答对自动下一题',
      '答错展开参考答案',
      '看板娘鼓励',
      '答对烟花',
      '胜利提示音',
      '自动读题、错题读解析',
    ]);
    expect(createPracticeSettingsSummaryItems({
      ...DEFAULT_PRACTICE_SETTINGS,
      autoAdvanceOnCorrect: false,
      revealAnswerOnWrong: false,
      batchSize: 20,
      autoReadQuestion: true,
      autoReadExplanationOnWrong: true,
    }, false)).toEqual([
      '每组 20 题',
      '看板娘鼓励',
      '答对烟花',
      '胜利提示音',
      '语音不可用',
    ]);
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
