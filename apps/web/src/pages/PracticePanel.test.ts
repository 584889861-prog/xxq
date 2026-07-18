import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { centerElementInContainerView, createPracticeAiPresentation, focusExplanationContainer } from './PracticePanel';

const practicePanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'PracticePanel.tsx');
const questionViewerPath = resolve(dirname(fileURLToPath(import.meta.url)), '../components/QuestionViewer.tsx');

describe('PracticePanel source contracts', () => {
  it('centers the current desktop question inside the answer card even when it is already visible', () => {
    const scrollEvents: ScrollToOptions[] = [];
    const container = {
      clientHeight: 176,
      getBoundingClientRect: () => ({ top: 100 }),
      scrollTo: (options: ScrollToOptions) => scrollEvents.push(options),
      scrollTop: 200,
    } as unknown as HTMLDivElement;
    const currentQuestionButton = {
      clientHeight: 34,
      getBoundingClientRect: () => ({ top: 160 }),
    } as unknown as HTMLButtonElement;

    centerElementInContainerView(currentQuestionButton, container);

    expect(scrollEvents).toEqual([{
      top: 189,
      left: 0,
      behavior: 'auto',
    }]);
  });

  it('does not import or mount the study companion while keeping practice progress', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source.toLowerCase()).not.toContain('live2d');
    expect(source).not.toContain('看板娘');
    expect(source).not.toContain('陪伴');
    expect(source).not.toContain('correctAnswerStreak');
    expect(source).toContain('const answeredInCurrentGroupCount =');
    expect(source).toContain('answeredCount={answeredInCurrentGroupCount}');
  });

  it('keeps preference summaries out of the answer toolbar', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).not.toContain('practiceSettingsSummary');
    expect(source).not.toContain('createPracticeSettingsSummaryItems');
    expect(source).toContain('className="practiceSettingsTrigger"');
  });

  it('separates formal explanations from AI supplemental content without write-back', () => {
    const explainPresentation = createPracticeAiPresentation('explain');

    expect(explainPresentation.formalExplanationLabel).toBe('正式解析');
    expect(explainPresentation.actionLabel).toBe('AI 补充讲解');
    expect(explainPresentation.resultTitle).toBe('AI 补充讲解');
    expect(explainPresentation.disclaimer).toBe('AI 生成内容仅用于辅助理解，不写回题库、不覆盖正式解析');
    expect(explainPresentation.writesBackToQuestionBank).toBe(false);
    expect(createPracticeAiPresentation('similar').resultTitle).toBe('类似题');
    expect(createPracticeAiPresentation('summary').resultTitle).toBe('章节总结');
    expect(createPracticeAiPresentation('memory').resultTitle).toBe('记忆辅助');

    const questionViewerSource = readFileSync(questionViewerPath, 'utf8');
    expect(questionViewerSource).toContain('可生成 AI 补充讲解');
  });

  it('uses one full-width structured explanation placement without duplicate rendering', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain('structuredExplanationPlacement="answer-panel"');
    expect(source).toContain('showTags={false}');
    expect(source.match(/<StructuredExplanationCard/gu) ?? []).toHaveLength(0);
    expect(source).toContain('explanationFocusTargetRef={desktopExplanationFocusTargetRef}');
    expect(source).toMatch(/\{isMobile && \(\s*<Drawer\s+className="mobileAnswerSheet"/u);
  });

  it('routes answer review to the mobile drawer or the focused desktop explanation', () => {
    const source = readFileSync(practicePanelPath, 'utf8');
    const openAnswerReviewSource = source.match(
      /function openAnswerDrawer\(\)[\s\S]*?function handleAnswerResultFinishAction/u,
    )?.[0];

    expect(openAnswerReviewSource).toBeDefined();
    expect(openAnswerReviewSource).toMatch(/if \(isMobile\) \{\s*setIsAnswerDrawerOpen\(true\);\s*return;\s*\}/u);
    expect(openAnswerReviewSource).toContain('focusDesktopExplanation();');
    expect(openAnswerReviewSource).not.toMatch(/\}\s*setIsAnswerDrawerOpen\(true\);\s*\}/u);
  });

  it.each([
    { prefersReducedMotion: false, expectedScrollBehavior: 'smooth' },
    { prefersReducedMotion: true, expectedScrollBehavior: 'auto' },
  ])(
    'scrolls and focuses the desktop explanation with $expectedScrollBehavior behavior',
    ({ prefersReducedMotion, expectedScrollBehavior }) => {
      const events: string[] = [];
      const target = {
        scrollIntoView: (options: ScrollIntoViewOptions) => events.push(`scroll:${JSON.stringify(options)}`),
        focus: (options: FocusOptions) => events.push(`focus:${JSON.stringify(options)}`),
      } as unknown as HTMLDivElement;

      expect(focusExplanationContainer(target, prefersReducedMotion)).toBe(true);
      expect(events).toEqual([
        `scroll:{"block":"start","inline":"nearest","behavior":"${expectedScrollBehavior}"}`,
        'focus:{"preventScroll":true}',
      ]);
      expect(focusExplanationContainer(null, prefersReducedMotion)).toBe(false);
    },
  );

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

  it('loads only the active memorize question or an explicitly revealed answer, never nearby answer details', () => {
    const source = readFileSync(practicePanelPath, 'utf8');
    const warmQuestionSideDataSource = source.match(
      /function warmQuestionSideData\(anchorIndex: number\)[\s\S]*?function loadQuestionInteractions/u,
    )?.[0];
    const warmNearbyQuestionImagesSource = source.match(
      /function warmNearbyQuestionImages\(anchorIndex: number\)[\s\S]*?function getNearbyQuestionsForImagePrefetch/u,
    )?.[0];
    const memorizeDetailEffectSource = source.match(
      /useEffect\(\(\) => \{\s*if \(!isMemorizeMode \|\| !currentQuestion\)[\s\S]*?questionDetailCache,\s*\n\s*\]\);/u,
    )?.[0];

    expect(warmQuestionSideDataSource).toBeDefined();
    expect(warmQuestionSideDataSource).not.toContain('ensureQuestionDetail');
    expect(warmQuestionSideDataSource).not.toContain('loadQuestionDetail');
    expect(warmNearbyQuestionImagesSource).toBeDefined();
    expect(warmNearbyQuestionImagesSource).not.toContain('ensureQuestionDetail');
    expect(source).not.toContain('MEMORIZE_DETAIL_PREFETCH_LOOKAHEAD');
    expect(source).not.toContain('function loadQuestionDetail');
    expect(source).toMatch(/async function revealCurrentAnswer\(\)[\s\S]*?await ensureQuestionDetail\(targetQuestion\)/u);
    expect(memorizeDetailEffectSource).toBeDefined();
    expect(memorizeDetailEffectSource).toContain('ensureQuestionDetail(targetQuestion)');
    expect(memorizeDetailEffectSource).not.toContain('/answers');
    expect(memorizeDetailEffectSource).not.toContain('submitAnswer');
    expect(source).toContain('const canShowAnswerDrawer = isMemorizeMode');
    expect(source).toMatch(/className="mobileRevealButton"[^>]*loading=\{isCurrentAnswerDetailLoading\}/u);
  });

  it('keeps the approved filters, jump controls and answer card navigation together', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain("const PRACTICE_NAVIGATOR_ADVANCED_TITLE = '筛选与跳题';");
    expect(source).toContain('aria-label="题号导航答题卡"');
    expect(source).toContain('aria-label="移动端题号导航答题卡"');
    expect(source).toContain("const PRACTICE_JUMP_SECTION_TITLE = '跳题';");
    expect(source).toContain('practiceJumpGrid');
    expect(source).toContain('practiceJumpControl');
    expect(source).toContain('jumpGroupPosition');
    expect(source).toContain('jumpQuestionNumber');
    expect(source).toContain('onJumpGroupPosition');
    expect(source).toContain('onJumpQuestionNumber');
    expect(source).toContain('按序号');
    expect(source).toContain('按题号');
  });

  it('auto-dismisses transient answer notices and auto-advance review notices', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain('const AUTO_ADVANCE_REVIEW_NOTICE_DISMISS_DELAY_MS = 5000;');
    expect(source).toContain('const ANSWER_STATUS_NOTICE_DISMISS_DELAY_MS = 5000;');
    expect(source).toMatch(/const autoAdvanceReviewNoticeTimerId = window\.setTimeout\(\(\) => \{\s*setLastAutoAdvanceReviewEntry\(\(currentEntry\) =>/u);
    expect(source).toContain('window.clearTimeout(autoAdvanceReviewNoticeTimerId);');
    expect(source).toContain('}, [lastAutoAdvanceReviewEntry]);');
    expect(source).toContain("practiceStatusNotice.source !== 'answer'");
    expect(source).toMatch(/const answerStatusNoticeTimerId = window\.setTimeout\(\(\) => \{\s*setPracticeStatusNotice\(\(currentNotice\) =>/u);
    expect(source).toContain('window.clearTimeout(answerStatusNoticeTimerId);');
    expect(source).toContain('}, [practiceStatusNotice]);');
  });

  it('renders transient answer feedback in a portal without changing question layout', () => {
    const source = readFileSync(practicePanelPath, 'utf8');

    expect(source).toContain("import { createPortal } from 'react-dom';");
    expect(source).toContain('<PracticeFloatingFeedbackPortal>');
    expect(source).toContain("practiceStatusNotice?.source === 'answer'");
    expect(source).toContain('practiceStatusNotice.questionId !== lastAutoAdvanceReviewEntry?.questionId');
    expect(source).toContain("practiceStatusNotice.source !== 'answer'");
    expect(source).toContain('className="autoAdvanceReviewToast"');
    expect(source).toContain('className={`practiceAnswerFeedbackToast ${floatingAnswerStatusNotice.tone}`}');
    expect(source).toContain('floatingAnswerStatusNotice.tone === \'warning\'');
    expect(source).not.toContain('className="autoAdvanceReviewNotice"');
  });
});
