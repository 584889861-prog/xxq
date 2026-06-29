import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const practicePanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'PracticePanel.tsx');

describe('PracticePanel source contracts', () => {
  it('keeps chapter, type and difficulty filters independent', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toMatch(/function handleChapterFilterChange\(value: string\)/u);
    expect(source).toMatch(/function handleTypeFilterChange\(value: string\[\]\)/u);
    expect(source).toMatch(/setActiveTypeFilters\(normalizePracticeTypeFilterValues\(value\)\)/u);
    expect(source).toMatch(/createRetainedPracticeFilterOptions/u);
    expect(source).not.toMatch(/onChapterFilterChange=\{\(value\) => \{[\s\S]*?setActiveTypeFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/onChapterFilterChange=\{\(value\) => \{[\s\S]*?setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/onTypeFilterChange=\{\(value\) => \{[\s\S]*?setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);[\s\S]*?\}\}/u);
    expect(source).not.toMatch(/setActiveTypeFilters\(\[\]\);\s*\n\s*\}, \[activeTypeFilters, typeFilterOptions\]\);/u);
    expect(source).not.toMatch(/setActiveDifficultyFilter\(PRACTICE_FILTER_ALL_VALUE\);\s*\n\s*\}, \[activeDifficultyFilter, difficultyFilterOptions\]\);/u);
  });

  it('keeps memorize mode as a full-bank run mode instead of a cram-pack filter', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).not.toContain("onStartPractice('cramPack', '背题模式'");
    expect(source).not.toContain('skipMastered: true }, \'memorize\'');
  });

  it('renders the Live2D study companion with local GPL model assets and practice feedback', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain("import { Live2DStudyCompanion } from '../components/Live2DStudyCompanion';");
    expect(source).toContain('<Live2DStudyCompanion');
    expect(source).toContain('isActive={Boolean(currentQuestion)}');
    expect(source).toContain('answeredCount={answeredInCurrentGroupCount}');
    expect(source).toContain('correctStreak={correctAnswerStreak}');
    expect(source).toContain('lastFeedback={live2dPracticeFeedback}');
    expect(source).toContain("setLive2dPracticeFeedback(response.result.isCorrect ? 'correct' : 'wrong');");
    expect(source).toContain('setCorrectAnswerStreak((currentStreak) => currentStreak + 1);');
    expect(source).toContain('setCorrectAnswerStreak(0);');
  });

  it('replaces countdown pressure with positive study progress', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).not.toContain('PRACTICE_QUESTION_COUNTDOWN_SECONDS');
    expect(source).not.toContain('倒计时');
    expect(source).not.toContain('已超时');
    expect(source).toContain('createPositivePracticeProgressLabel');
    expect(source).toContain('positivePracticeProgressLabel');
    expect(source).toContain('progressLabel={positivePracticeProgressLabel}');
    expect(source).toContain('已学习');
    expect(source).toContain('已完成');
  });

  it('triggers configurable celebration and victory sound on correct answers', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain('PracticeCelebrationEffect');
    expect(source).toContain('practiceSettings.celebrationEffectsEnabled');
    expect(source).toContain('practiceSettings.successSoundEnabled');
    expect(source).toContain('setPracticeCelebrationKey((currentKey) => currentKey + 1);');
    expect(source).toContain('playPracticeVictorySound();');
  });
});
