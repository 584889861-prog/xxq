import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPracticeSettingsSummaryItems,
  DEFAULT_PRACTICE_SETTINGS,
  loadPracticeSettings,
  loadSavedPracticeSettings,
  savePracticeSettings,
} from './practiceSettings';

const PRACTICE_SETTINGS_STORAGE_KEY = 'xqq-study.practice-settings';
const LEGACY_COMPANION_STORAGE_KEYS = [
  'xqq-study.live2d-companion-visible',
  'xqq-study.live2d-companion-outfit',
  'xqq-study.live2d-companion-wardrobe',
  'xqq-study.live2d-companion-bond',
  'xqq-study.live2d-companion-settings',
] as const;
const LEGACY_COMPANION_SENTINEL = 'preserve-exactly';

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
      celebrationEffectsEnabled: false,
      successSoundEnabled: false,
    });

    expect(loadSavedPracticeSettings()).toMatchObject({
      celebrationEffectsEnabled: false,
      successSoundEnabled: false,
    });
  });

  it('ignores and never persists the legacy companion preference', () => {
    const localStorageStub = createLocalStorageStub();
    vi.stubGlobal('window', { localStorage: localStorageStub });
    localStorageStub.setItem(PRACTICE_SETTINGS_STORAGE_KEY, JSON.stringify({
      version: 5,
      live2dCompanionEnabled: true,
    }));

    expect(loadPracticeSettings()).not.toHaveProperty('live2dCompanionEnabled');

    const settingsWithLegacyCompanionPreference = {
      ...DEFAULT_PRACTICE_SETTINGS,
      live2dCompanionEnabled: true,
    };
    savePracticeSettings(settingsWithLegacyCompanionPreference);

    expect(JSON.parse(localStorageStub.getItem(PRACTICE_SETTINGS_STORAGE_KEY) ?? '{}'))
      .not.toHaveProperty('live2dCompanionEnabled');
  });

  it('does not read, write, delete or migrate legacy companion storage keys', () => {
    const trackedLocalStorage = createTrackedLocalStorageStub([
      [PRACTICE_SETTINGS_STORAGE_KEY, JSON.stringify({ version: 5 })],
      ...LEGACY_COMPANION_STORAGE_KEYS.map((storageKey) => [storageKey, LEGACY_COMPANION_SENTINEL] as const),
    ]);
    vi.stubGlobal('window', { localStorage: trackedLocalStorage.storage });

    loadPracticeSettings();
    savePracticeSettings(DEFAULT_PRACTICE_SETTINGS);

    expect(trackedLocalStorage.getItem).toHaveBeenCalledTimes(1);
    expect(trackedLocalStorage.getItem).toHaveBeenCalledWith(PRACTICE_SETTINGS_STORAGE_KEY);
    expect(trackedLocalStorage.setItem).toHaveBeenCalledTimes(1);
    expect(trackedLocalStorage.setItem).toHaveBeenCalledWith(PRACTICE_SETTINGS_STORAGE_KEY, expect.any(String));
    expect(trackedLocalStorage.removeItem).not.toHaveBeenCalled();
    LEGACY_COMPANION_STORAGE_KEYS.forEach((storageKey) => {
      expect(trackedLocalStorage.readStoredValue(storageKey)).toBe(LEGACY_COMPANION_SENTINEL);
      expect(trackedLocalStorage.getItem).not.toHaveBeenCalledWith(storageKey);
      expect(trackedLocalStorage.setItem).not.toHaveBeenCalledWith(storageKey, expect.any(String));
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
      '答错显示解析',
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

function createTrackedLocalStorageStub(initialEntries: ReadonlyArray<readonly [string, string]>) {
  const values = new Map<string, string>(initialEntries);
  const getItem = vi.fn((key: string) => values.get(key) ?? null);
  const removeItem = vi.fn((key: string) => {
    values.delete(key);
  });
  const setItem = vi.fn((key: string, value: string) => {
    values.set(key, value);
  });
  return {
    storage: {
      get length() {
        return values.size;
      },
      clear: () => values.clear(),
      getItem,
      key: (index: number) => Array.from(values.keys())[index] ?? null,
      removeItem,
      setItem,
    } satisfies Storage,
    getItem,
    removeItem,
    setItem,
    readStoredValue: (key: string) => values.get(key) ?? null,
  };
}
