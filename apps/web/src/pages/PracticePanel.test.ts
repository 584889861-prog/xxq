import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const practicePanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'PracticePanel.tsx');

describe('PracticePanel source contracts', () => {
  it('keeps chapter, type and difficulty filters independent', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toMatch(/function handleChapterFilterChange\(value: string\)/u);
    expect(source).toMatch(/function handleTypeFilterChange\(value: string\)/u);
    expect(source).toMatch(/createRetainedPracticeFilterOptions/u);
    expect(source).not.toMatch(/onChapterFilterChange=\{\(value\) => \{[\s\S]*?setActiveTypeFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/onChapterFilterChange=\{\(value\) => \{[\s\S]*?setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/onTypeFilterChange=\{\(value\) => \{[\s\S]*?setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/setActiveTypeFilter\(PRACTICE_FILTER_ALL_VALUE\);\s*\n\s*\}, \[activeTypeFilter, typeFilterOptions\]\);/u);
    expect(source).not.toMatch(/setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);\s*\n\s*\}, \[activeDifficultyFilter, difficultyFilterOptions\]\);/u);
  });

  it('keeps memorize mode as a full-bank run mode instead of a cram-pack filter', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).not.toContain("onStartPractice('cramPack', '背题模式'");
    expect(source).not.toContain('skipMastered: true }, \'memorize\'');
  });
});
