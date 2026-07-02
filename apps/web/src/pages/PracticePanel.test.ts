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

  it('keeps filtered practice navigation focused on filters and the answer card', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain("const PRACTICE_NAVIGATOR_ADVANCED_TITLE = '筛选';");
    expect(source).toContain('aria-label="题号导航答题卡"');
    expect(source).toContain('aria-label="移动端题号导航答题卡"');
    expect(source).not.toContain("const PRACTICE_JUMP_SECTION_TITLE = '跳题';");
    expect(source).not.toContain('practiceJumpGrid');
    expect(source).not.toContain('practiceJumpControl');
    expect(source).not.toContain('jumpGroupPosition');
    expect(source).not.toContain('jumpQuestionNumber');
    expect(source).not.toContain('onJumpGroupPosition');
    expect(source).not.toContain('onJumpQuestionNumber');
    expect(source).not.toContain('按序号');
    expect(source).not.toContain('按题号');
    expect(source).not.toContain('筛选与跳题');
  });

  it('auto-dismisses transient answer notices and auto-advance review notices', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain('const AUTO_ADVANCE_REVIEW_NOTICE_DISMISS_DELAY_MS = 5000;');
    expect(source).toContain('const ANSWER_STATUS_NOTICE_DISMISS_DELAY_MS = 5000;');
    expect(source).toMatch(/const autoAdvanceReviewNoticeTimerId = window\.setTimeout\(\(\) => \{\s*setLastAutoAdvanceReviewEntry\(\(currentEntry\) =>/u);
    expect(source).toContain('window.clearTimeout(autoAdvanceReviewNoticeTimerId);');
    expect(source).toContain("practiceStatusNotice.source !== 'answer'");
    expect(source).toMatch(/const answerStatusNoticeTimerId = window\.setTimeout\(\(\) => \{\s*setPracticeStatusNotice\(\(currentNotice\) =>/u);
    expect(source).toContain('window.clearTimeout(answerStatusNoticeTimerId);');
  });
});
