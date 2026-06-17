import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSavedPracticeSettings, savePracticeSettings } from './practiceSettings';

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
      autoAdvanceOnCorrect: true,
      revealAnswerOnWrong: true,
      batchSize: 50,
    });

    expect(loadSavedPracticeSettings()?.batchSize).toBe(50);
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
