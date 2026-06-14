
import { type TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ClearOutlined,
  FlagOutlined,
  FormOutlined,
  LeftOutlined,
  MessageOutlined,
  ReloadOutlined,
  RightOutlined,
  RobotOutlined,
  SearchOutlined,
  SettingOutlined,
  StarOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import {
  Button as AntdButton,
  Collapse,
  Drawer,
  Input,
  InputNumber,
  List,
  Popconfirm,
  Progress,
  Select,
  Spin,
  Switch,
  Tabs,
} from 'antd';
import type { AiMemoryKind } from '@xqq-study/shared';
import { apiRequest, apiStreamText, type QuestionInteractions, type StudyQuestion } from '../api/client';
import {
  AI_EXPLAIN_QUICK_PROMPTS,
  AI_MEMORY_ACTIONS,
  ANSWER_SUBMIT_SHORTCUT_KEY,
  BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE,
  BACK_TOP_MOBILE_FLOATING_ACTION_BOTTOM_OFFSET,
  INTERACTION_PREVIEW_LIMIT,
  NEXT_QUESTION_SHORTCUT_KEY,
  PREVIOUS_QUESTION_SHORTCUT_KEY,
  SPEED_ANSWER_KEYS,
  SPEED_MODE_NEXT_DELAY_MS,
} from '../appConstants';
import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from '../constants';
import { EmptyPanel } from '../components/EmptyPanel';
import { AiResult } from '../components/AiResult';
import { IconButton } from '../components/IconButton';
import { PageHeader } from '../components/PageHeader';
import { ProgressPill } from '../components/ProgressPill';
import { QuestionAnswerPanel, QuestionViewer } from '../components/QuestionViewer';
import { Segmented } from '../components/Segmented';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { useWindowEvent } from '../hooks/useWindowEvent';
import { useIsMobile } from '../responsive';
import type { AiSimilarQuestionDraft, MemorizeDisplayMode, PracticeMode, PracticeRunMode, PracticeState } from '../types';
import {
  formatSimilarQuestionDraft,
  getMasteryLevel,
  getNormalizedKeyboardKey,
  formatDuration,
  hasSelectedAnswer,
  isKeyboardEventFromTextInput,
  speakText,
} from '../utils/questionHelpers';
import { scheduleQuestionImagePrefetch } from '../utils/imagePreloader';

type InteractionType = 'notes' | 'feedback' | 'comments';
type AiToolType = 'explain' | 'similar' | 'summary' | 'memory';
type PracticeStatusFilter = 'all' | 'unanswered' | 'answered' | 'wrong' | 'favorite';
type PracticeSettings = {
  autoAdvanceOnCorrect: boolean;
  revealAnswerOnWrong: boolean;
  batchSize: number;
};
type PracticeBooleanSettingKey = Exclude<keyof PracticeSettings, 'batchSize'>;
type QuestionNavigationItem = {
  question: StudyQuestion;
  index: number;
  isAnswered: boolean;
  isWrong: boolean;
};
type PracticeFilterOption = {
  value: string;
  label: string;
};
type SubmitAnswerOptions = {
  advanceAfterSubmit?: boolean;
  answers?: string[];
};
type AutoAdvanceReviewEntry = {
  index: number;
  questionId: number;
  questionNumber: number;
};
type PracticeStatusNoticeTone = 'info' | 'success' | 'warning';
type PracticeStatusNoticeAction = 'clearFiltersAndJump' | 'startQuestionNumberPractice';
type PracticeStatusNoticeSource = 'range' | 'jump' | 'answer' | 'state';
type PracticeStatusNotice = {
  tone: PracticeStatusNoticeTone;
  title: string;
  description: string;
  action?: PracticeStatusNoticeAction;
  actionLabel?: string;
  questionId?: number;
  source?: PracticeStatusNoticeSource;
  targetQuestionNumber?: number;
};

const INTERACTION_TYPE_LABELS: Record<InteractionType, string> = {
  notes: '笔记',
  feedback: '纠错',
  comments: '评论',
};

const INTERACTION_TAB_ITEMS = Object.entries(INTERACTION_TYPE_LABELS).map(([key, label]) => ({
  key,
  label,
}));
const AI_TOOL_NOTIFICATION_TITLES: Record<AiToolType, string> = {
  explain: 'AI 讲题已生成',
  similar: '类似题已生成',
  summary: '章节总结已生成',
  memory: '记忆内容已生成',
};
const PRACTICE_SETTINGS_STORAGE_KEY = 'xqq-study.practice-settings';
const PRACTICE_SETTINGS_VERSION = 3;
const PRACTICE_FILTER_ALL_VALUE = 'all';
const WRONG_BASIC_MASTERED_CORRECT_STREAK = 2;
const WRONG_MASTERED_CORRECT_STREAK = 3;
const WRONG_HIGH_RISK_THRESHOLD = 3;
const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  autoAdvanceOnCorrect: true,
  revealAnswerOnWrong: true,
  batchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
};
const PRACTICE_BATCH_SIZE_PRESETS = [10, 20, 50] as const;
const WRONG_QUEUE_REFRESH_MODES = new Set<PracticeMode>(['wrong', 'highFrequencyWrong', 'reviewDue', 'reviewSoon']);
const RESET_PRACTICE_PROGRESS_TITLE = '清空练习进度';
const RESET_PRACTICE_PROGRESS_DESCRIPTION = '此操作会清空所有日常练习进度并刷新当前题组，不能从页面撤销；不删除收藏、错题原因或模拟考试记录。';
const RESET_PRACTICE_PROGRESS_CONFIRM_TEXT = '清空';
const RESET_PRACTICE_PROGRESS_SUCCESS_MESSAGE = '练习进度已清空，当前题组已刷新';
const RESET_PRACTICE_PROGRESS_ERROR_MESSAGE = '清空练习进度失败';
const PRACTICE_FILTER_SECTION_TITLE = '筛选';
const PRACTICE_JUMP_SECTION_TITLE = '跳题';
const PRACTICE_SETTINGS_SECTION_TITLE = '设置';
const QUESTION_STATE_UPDATED_MESSAGE = '题目状态已更新';
const PRACTICE_RANGE_NOTICE_TITLE = '当前练习范围';
const PRACTICE_JUMP_RESET_FILTER_LABEL = '清除筛选后跳转';
const PRACTICE_JUMP_START_QUESTION_GROUP_LABEL = '创建题号题组';
const PRACTICE_JUMP_FOCUSED_GROUP_TITLE = '题号专项';
const PRACTICE_AI_EXPLANATION_ACTION_LABEL = '查看 AI 讲解';
const WRONG_QUEUE_MASTERED_REFRESH_MESSAGE = '已标记掌握，当前错题队列已刷新';
const WRONG_QUEUE_ANSWER_REFRESH_MESSAGE = '已答对并移出当前错题队列，队列已刷新';
const PRACTICE_STATUS_FILTER_OPTIONS: Array<{ value: PracticeStatusFilter; label: string }> = [
  { value: 'all', label: '全部状态' },
  { value: 'unanswered', label: '未答' },
  { value: 'answered', label: '已答' },
  { value: 'wrong', label: '错题' },
  { value: 'favorite', label: '收藏' },
];
const PRACTICE_STATUS_FILTER_LABELS: Record<PracticeStatusFilter, string> = PRACTICE_STATUS_FILTER_OPTIONS.reduce(
  (labels, option) => ({ ...labels, [option.value]: option.label }),
  {} as Record<PracticeStatusFilter, string>,
);
const PERCENT_DENOMINATOR = 100;
const MEMORIZE_DETAIL_PREFETCH_LOOKAHEAD = 2;
const QUESTION_IMAGE_PREFETCH_LOOKAHEAD = 2;
const QUESTION_IMAGE_PREFETCH_LOOKBEHIND = 1;
const QUESTION_IMAGE_PREFETCH_MAX_IMAGES_PER_QUESTION = 8;
const QUESTION_IMAGE_PREFETCH_MAX_TOTAL_IMAGES = 12;
const QUESTION_CONTEXT_PREVIEW_LIMIT = 118;
const QUESTION_SWIPE_MIN_DISTANCE_PX = 72;
const QUESTION_SWIPE_MAX_VERTICAL_DISTANCE_PX = 96;
const QUESTION_SWIPE_DIRECTION_RATIO = 1.35;
const MOBILE_ACTION_VISIBILITY_BOTTOM_GUTTER_PX = 84;
const MOBILE_QUESTION_BAR_ACTIVATION_OFFSET_PX = 72;
const MOBILE_QUESTION_SHEET_PAGE_SIZE = 120;
const PRACTICE_QUESTION_COUNTDOWN_SECONDS = 90;
const AUTO_ADVANCE_RESULT_HOLD_MS = 1_800;
const QUESTION_NUMBER_INPUT_MAX = QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS;
const PRACTICE_VIEWPORT_SCROLL_RESET_POSITION = 0;
const DESKTOP_PRACTICE_SCROLL_CONTAINER_SELECTOR = '.proAppShell .ant-pro-layout-content';
const MOBILE_PRACTICE_SCROLL_CONTAINER_SELECTOR = '.mobileAppContent';
const PRACTICE_SCROLL_CONTAINER_SELECTORS = [
  DESKTOP_PRACTICE_SCROLL_CONTAINER_SELECTOR,
  MOBILE_PRACTICE_SCROLL_CONTAINER_SELECTOR,
] as const;
const QUESTION_NAVIGATION_SCROLL_CENTER_DIVISOR = 2;

export function PracticePanel({
  practiceState,
  onStartPractice,
  onRefresh,
  onError
}: {
  practiceState: PracticeState;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onRefresh: (options?: { force?: boolean }) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message, notification } = useAppFeedback();
  const isMobile = useIsMobile();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeChapterFilter, setActiveChapterFilter] = useState(PRACTICE_FILTER_ALL_VALUE);
  const [activeTypeFilter, setActiveTypeFilter] = useState(PRACTICE_FILTER_ALL_VALUE);
  const [activeDifficultyFilter, setActiveDifficultyFilter] = useState(PRACTICE_FILTER_ALL_VALUE);
  const [activeStatusFilter, setActiveStatusFilter] = useState<PracticeStatusFilter>('all');
  const [questionSearchKeyword, setQuestionSearchKeyword] = useState('');
  const [jumpQuestionNumber, setJumpQuestionNumber] = useState<number | null>(null);
  const [jumpGroupPosition, setJumpGroupPosition] = useState<number | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [answeredQuestions, setAnsweredQuestions] = useState<Record<number, StudyQuestion>>({});
  const [questionStateOverrides, setQuestionStateOverrides] = useState<Record<number, StudyQuestion['state']>>({});
  const [answerMode, setAnswerMode] = useState<'immediate' | 'batch'>('immediate');
  const [showBatchAnswers, setShowBatchAnswers] = useState(false);
  const [memorizeDisplayMode, setMemorizeDisplayMode] = useState<MemorizeDisplayMode>('optionsMasked');
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [isExplanationRevealed, setIsExplanationRevealed] = useState(false);
  const [areOptionsRevealed, setAreOptionsRevealed] = useState(false);
  const [interactionText, setInteractionText] = useState('');
  const [interactionType, setInteractionType] = useState<InteractionType>('notes');
  const [interactions, setInteractions] = useState<QuestionInteractions | null>(null);
  const [interactionCache, setInteractionCache] = useState<Record<number, QuestionInteractions>>({});
  const [questionDetailCache, setQuestionDetailCache] = useState<Record<number, StudyQuestion>>({});
  const [aiContent, setAiContent] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isAnswerDrawerOpen, setIsAnswerDrawerOpen] = useState(false);
  const [isQuestionSheetOpen, setIsQuestionSheetOpen] = useState(false);
  const [isMobilePracticeToolsOpen, setIsMobilePracticeToolsOpen] = useState(false);
  const [answerResults, setAnswerResults] = useState<Record<number, { isCorrect: boolean }>>({});
  const [pendingAutoAdvanceQuestionId, setPendingAutoAdvanceQuestionId] = useState<number | null>(null);
  const [lastAutoAdvanceReviewEntry, setLastAutoAdvanceReviewEntry] = useState<AutoAdvanceReviewEntry | null>(null);
  const [practiceStatusNotice, setPracticeStatusNotice] = useState<PracticeStatusNotice | null>(null);
  const [practiceSettings, setPracticeSettings] = useState<PracticeSettings>(loadPracticeSettings);
  const [isAnswerSubmitting, setIsAnswerSubmitting] = useState(false);
  const [isResettingPracticeProgress, setIsResettingPracticeProgress] = useState(false);
  const [isRefreshingPracticeQueue, setIsRefreshingPracticeQueue] = useState(false);
  const [answerDetailLoadingQuestionId, setAnswerDetailLoadingQuestionId] = useState<number | null>(null);
  const [shouldShowMobileQuestionBar, setShouldShowMobileQuestionBar] = useState(false);
  const [mobileQuestionSheetPageIndex, setMobileQuestionSheetPageIndex] = useState(0);
  const [currentQuestionElapsedSeconds, setCurrentQuestionElapsedSeconds] = useState(0);
  const interactionRequestIdsRef = useRef<Set<number>>(new Set());
  const questionDetailRequestsRef = useRef<Map<number, Promise<StudyQuestion>>>(new Map());
  const answerSubmitLockRef = useRef(false);
  const answerRevealRequestQuestionIdRef = useRef<number | null>(null);
  const autoAdvanceTimerIdRef = useRef<number | null>(null);
  const initialQuestionPositionedSessionIdRef = useRef<number | null>(null);
  const activeFilterSignatureRef = useRef('');
  const questionSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const currentQuestionNumberButtonRef = useRef<HTMLButtonElement | null>(null);
  const primaryQuestionActionsRef = useRef<HTMLDivElement | null>(null);
  const practiceQuestionColumnRef = useRef<HTMLDivElement | null>(null);
  const scheduleMobileQuestionBarVisibilityUpdateRef = useRef<(() => void) | null>(null);
  const currentQuestion = practiceState.questions[currentIndex];
  const answeredQuestion = currentQuestion ? answeredQuestions[currentQuestion.id] : null;
  const isMemorizeMode = practiceState.runMode === 'memorize';
  const isSpeedMode = practiceState.runMode === 'speed';
  const hasSubmittedAnswer = Boolean(answeredQuestion);
  const hasRevealedCurrentAnswer = isAnswerRevealed || isExplanationRevealed;
  const isQuestionTimerActive = Boolean(currentQuestion && !hasSubmittedAnswer && !hasRevealedCurrentAnswer && !isAnswerSubmitting);

  useEffect(() => {
    setCurrentIndex(0);
    setActiveChapterFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveTypeFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveStatusFilter('all');
    setQuestionSearchKeyword('');
    setJumpQuestionNumber(null);
    setJumpGroupPosition(null);
    setSelectedAnswers([]);
    setAnsweredQuestions({});
    setAnswerResults({});
    setPendingAutoAdvanceQuestionId(null);
    setLastAutoAdvanceReviewEntry(null);
    setQuestionStateOverrides({});
    setInteractionCache({});
    setQuestionDetailCache({});
    setShowBatchAnswers(false);
    setIsAnswerDrawerOpen(false);
    setIsMobilePracticeToolsOpen(false);
    setAnswerDetailLoadingQuestionId(null);
    setCurrentQuestionElapsedSeconds(0);
    initialQuestionPositionedSessionIdRef.current = null;
    activeFilterSignatureRef.current = '';
    setPracticeStatusNotice(createPracticeRangeNotice(practiceState));
    setMemorizeDisplayMode(practiceState.runMode === 'memorize' ? 'optionsMasked' : 'questionFirst');
    resetStudyModeRevealState();
    clearScheduledAutoAdvance();
  }, [practiceState.runMode, practiceState.session.id]);

  useEffect(() => {
    const animationFrameId = window.requestAnimationFrame(resetPracticeViewportScrollPosition);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [practiceState.session.id]);

  useEffect(() => {
    savePracticeSettings(practiceSettings);
  }, [practiceSettings]);

  useEffect(() => {
    setCurrentQuestionElapsedSeconds(0);
  }, [currentQuestion?.id, practiceState.session.id]);

  useEffect(() => {
    if (!isQuestionTimerActive) {
      return;
    }
    const timerId = window.setInterval(() => {
      setCurrentQuestionElapsedSeconds((currentSeconds) => currentSeconds + 1);
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [isQuestionTimerActive, currentQuestion?.id]);

  useEffect(() => {
    if (!isMobile) {
      setShouldShowMobileQuestionBar(false);
      return;
    }

    let animationFrameId: number | null = null;

    function updateMobileQuestionBarVisibility() {
      animationFrameId = null;
      const practiceQuestionColumnElement = practiceQuestionColumnRef.current;
      if (practiceQuestionColumnElement === null) {
        setShouldShowMobileQuestionBar(false);
        return;
      }

      const questionColumnBounds = practiceQuestionColumnElement.getBoundingClientRect();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const hasReachedQuestionColumn = questionColumnBounds.top < viewportHeight - MOBILE_QUESTION_BAR_ACTIVATION_OFFSET_PX;
      const hasQuestionColumnBelowTop = questionColumnBounds.bottom > MOBILE_QUESTION_BAR_ACTIVATION_OFFSET_PX;
      setShouldShowMobileQuestionBar(hasReachedQuestionColumn && hasQuestionColumnBelowTop);
    }

    function scheduleVisibilityUpdate() {
      if (animationFrameId !== null) {
        return;
      }
      animationFrameId = window.requestAnimationFrame(updateMobileQuestionBarVisibility);
    }

    scheduleMobileQuestionBarVisibilityUpdateRef.current = scheduleVisibilityUpdate;
    scheduleVisibilityUpdate();

    return () => {
      if (scheduleMobileQuestionBarVisibilityUpdateRef.current === scheduleVisibilityUpdate) {
        scheduleMobileQuestionBarVisibilityUpdateRef.current = null;
      }
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }
    };
  }, [currentQuestion?.id, isMobile]);

  useEffect(() => {
    if (isMobile) {
      return;
    }
    const primaryQuestionActionsElement = primaryQuestionActionsRef.current;
    if (primaryQuestionActionsElement === null) {
      setShouldShowMobileQuestionBar(false);
      return;
    }
    const observedPrimaryQuestionActions: HTMLDivElement = primaryQuestionActionsElement;

    let animationFrameId: number | null = null;

    function updateMobileQuestionBarVisibility() {
      animationFrameId = null;
      const actionBounds = observedPrimaryQuestionActions.getBoundingClientRect();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const usableViewportBottom = viewportHeight - MOBILE_ACTION_VISIBILITY_BOTTOM_GUTTER_PX;
      const isPrimaryActionVisible = actionBounds.bottom > 0 && actionBounds.top < usableViewportBottom;
      setShouldShowMobileQuestionBar(!isPrimaryActionVisible);
    }

    function scheduleVisibilityUpdate() {
      if (animationFrameId !== null) {
        return;
      }
      animationFrameId = window.requestAnimationFrame(updateMobileQuestionBarVisibility);
    }

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(scheduleVisibilityUpdate);

    scheduleMobileQuestionBarVisibilityUpdateRef.current = scheduleVisibilityUpdate;
    scheduleVisibilityUpdate();
    resizeObserver?.observe(observedPrimaryQuestionActions);

    return () => {
      scheduleMobileQuestionBarVisibilityUpdateRef.current = null;
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }
      resizeObserver?.disconnect();
    };
  }, [currentQuestion?.id, isMobile]);

  useEffect(() => {
    if (!isMobile || !shouldShowMobileQuestionBar) {
      document.documentElement.style.removeProperty(BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE);
      return;
    }

    document.documentElement.style.setProperty(
      BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE,
      `${BACK_TOP_MOBILE_FLOATING_ACTION_BOTTOM_OFFSET}px`,
    );

    return () => {
      document.documentElement.style.removeProperty(BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE);
    };
  }, [isMobile, shouldShowMobileQuestionBar]);

  useEffect(() => {
    setAiContent('');
    setIsAnswerDrawerOpen(false);
    if (!currentQuestion) {
      setInteractions(null);
      return;
    }
    setInteractions(interactionCache[currentQuestion.id] ?? null);
    warmQuestionSideData(currentIndex);
    warmNearbyQuestionImages(currentIndex);
  }, [currentQuestion?.id, currentIndex, isMemorizeMode, practiceState.session.id]);

  useEffect(() => () => {
    if (autoAdvanceTimerIdRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerIdRef.current);
      autoAdvanceTimerIdRef.current = null;
    }
  }, []);

  function handlePracticeKeyDown(event: KeyboardEvent) {
    if (!currentQuestion) {
      return;
    }

    if (isKeyboardEventFromTextInput(event)) {
      return;
    }

    const normalizedKey = getNormalizedKeyboardKey(event);
    const isPracticeShortcut = normalizedKey === NEXT_QUESTION_SHORTCUT_KEY
      || normalizedKey === PREVIOUS_QUESTION_SHORTCUT_KEY
      || normalizedKey === ANSWER_SUBMIT_SHORTCUT_KEY
      || SPEED_ANSWER_KEYS.includes(normalizedKey as (typeof SPEED_ANSWER_KEYS)[number]);

    if (!isPracticeShortcut) {
      return;
    }

    if (normalizedKey === NEXT_QUESTION_SHORTCUT_KEY) {
      event.preventDefault();
      void goToAdjacentQuestion(1);
      return;
    }
    if (normalizedKey === PREVIOUS_QUESTION_SHORTCUT_KEY) {
      event.preventDefault();
      void goToAdjacentQuestion(-1);
      return;
    }
    if (normalizedKey === ANSWER_SUBMIT_SHORTCUT_KEY && !isMemorizeMode && selectedAnswers.length > 0 && !hasSubmittedAnswer) {
      event.preventDefault();
      void submitAnswer();
      return;
    }
    if (!SPEED_ANSWER_KEYS.includes(normalizedKey as (typeof SPEED_ANSWER_KEYS)[number])) {
      return;
    }
    if (isMemorizeMode) {
      return;
    }

    const targetOption = currentQuestion.options.find((option) => option.key.toUpperCase() === normalizedKey);
    if (!targetOption) {
      return;
    }

    event.preventDefault();
    if (currentQuestion.type === '多选') {
      setSelectedAnswers((currentAnswers) => (
        currentAnswers.includes(targetOption.key)
          ? currentAnswers.filter((answer) => answer !== targetOption.key)
          : [...currentAnswers, targetOption.key]
      ));
    } else {
      handleSelectedAnswersChange(currentQuestion.type === '判断' ? [targetOption.text] : [targetOption.key]);
    }
  }

  useWindowEvent('keydown', handlePracticeKeyDown, Boolean(currentQuestion));
  useWindowEvent('scroll', handleMobileViewportChange, isMobile);
  useWindowEvent('resize', handleMobileViewportChange, isMobile);

  function handleMobileViewportChange() {
    scheduleMobileQuestionBarVisibilityUpdateRef.current?.();
  }

  function resetStudyModeRevealState() {
    answerRevealRequestQuestionIdRef.current = null;
    setIsAnswerRevealed(false);
    setIsExplanationRevealed(false);
    setAreOptionsRevealed(false);
  }

  function clearScheduledAutoAdvance() {
    if (autoAdvanceTimerIdRef.current === null) {
      return;
    }
    window.clearTimeout(autoAdvanceTimerIdRef.current);
    autoAdvanceTimerIdRef.current = null;
    setPendingAutoAdvanceQuestionId(null);
  }

  function goToQuestion(targetIndex: number) {
    clearScheduledAutoAdvance();
    const safeTargetIndex = Math.min(Math.max(targetIndex, 0), practiceState.questions.length - 1);
    setCurrentIndex(safeTargetIndex);
    setSelectedAnswers([]);
    setIsAnswerDrawerOpen(false);
    resetStudyModeRevealState();
  }

  function getAdjacentQuestionIndex(step: -1 | 1): number | null {
    const filteredPosition = filteredQuestionNavigationItems.findIndex((item) => item.index === currentIndex);
    if (filteredPosition >= 0) {
      return filteredQuestionNavigationItems[filteredPosition + step]?.index ?? null;
    }
    const targetIndex = currentIndex + step;
    if (targetIndex < 0 || targetIndex >= practiceState.questions.length) {
      return null;
    }
    return targetIndex;
  }

  async function goToAdjacentQuestion(step: -1 | 1) {
    if (step === 1 && canSubmitCurrentQuestionBeforeNavigation()) {
      await submitAnswer({ advanceAfterSubmit: true });
      return;
    }

    const adjacentQuestionIndex = getAdjacentQuestionIndex(step);
    if (adjacentQuestionIndex === null) {
      return;
    }
    goToQuestion(adjacentQuestionIndex);
  }

  function goToNextQuestionOrFinish() {
    const nextQuestionIndex = getAdjacentQuestionIndex(1);
    if (nextQuestionIndex !== null) {
      goToQuestion(nextQuestionIndex);
      return;
    }
    setIsAnswerDrawerOpen(false);
    message.info('本组练习已完成');
  }

  function scheduleAutoAdvanceAfterCorrect(answeredQuestionForReview: StudyQuestion) {
    const nextQuestionIndex = getAdjacentQuestionIndex(1);
    if (nextQuestionIndex === null) {
      message.success('答对了，本组练习已完成');
      return;
    }
    const reviewEntry: AutoAdvanceReviewEntry = {
      index: currentIndex,
      questionId: answeredQuestionForReview.id,
      questionNumber: answeredQuestionForReview.questionNumber,
    };
    setPendingAutoAdvanceQuestionId(answeredQuestionForReview.id);
    message.success('答对了，短暂停留后进入下一题');
    autoAdvanceTimerIdRef.current = window.setTimeout(() => {
      autoAdvanceTimerIdRef.current = null;
      setPendingAutoAdvanceQuestionId(null);
      setLastAutoAdvanceReviewEntry(reviewEntry);
      goToQuestion(nextQuestionIndex);
    }, AUTO_ADVANCE_RESULT_HOLD_MS);
  }

  function returnToAutoAdvancedQuestion() {
    if (!lastAutoAdvanceReviewEntry) {
      return;
    }
    const reviewEntry = lastAutoAdvanceReviewEntry;
    setLastAutoAdvanceReviewEntry(null);
    goToQuestion(reviewEntry.index);
    setIsAnswerRevealed(true);
    setIsExplanationRevealed(true);
    setIsAnswerDrawerOpen(isMobile);
  }

  function updatePracticeSetting(settingKey: PracticeBooleanSettingKey, value: boolean) {
    setPracticeSettings((currentSettings) => ({
      ...currentSettings,
      [settingKey]: value,
    }));
  }

  function updatePracticeBatchSize(batchSize: unknown) {
    setPracticeSettings((currentSettings) => ({
      ...currentSettings,
      batchSize: normalizePracticeBatchSize(batchSize),
    }));
  }

  function canSubmitCurrentQuestionBeforeNavigation(): boolean {
    return Boolean(
      currentQuestion
      && !isMemorizeMode
      && !hasSubmittedAnswer
      && !isAnswerSubmitting
      && !isAnswerRevealed
      && !isExplanationRevealed
      && hasSelectedAnswer(currentQuestion, selectedAnswers)
    );
  }

  function handleSelectedAnswersChange(nextSelectedAnswers: string[]) {
    setSelectedAnswers(nextSelectedAnswers);
    if (!currentQuestion || currentQuestion.type === '多选' || !shouldAutoSubmitSelection()) {
      return;
    }
    void submitAnswer({ answers: nextSelectedAnswers });
  }

  function shouldAutoSubmitSelection(): boolean {
    return Boolean(
      currentQuestion
      && isSpeedMode
      && !isMemorizeMode
      && !hasSubmittedAnswer
      && !isAnswerSubmitting
      && !isAnswerRevealed
      && !isExplanationRevealed
      && (currentQuestion.type === '单选' || currentQuestion.type === '判断')
    );
  }

  async function submitAnswer(options: SubmitAnswerOptions = {}) {
    if (!currentQuestion || answerSubmitLockRef.current) {
      return;
    }
    const answersForSubmission = options.answers ?? selectedAnswers;
    if (!hasSelectedAnswer(currentQuestion, answersForSubmission)) {
      return;
    }
    answerSubmitLockRef.current = true;
    setIsAnswerSubmitting(true);
    try {
      const response = await apiRequest<{ result: { isCorrect: boolean }; question: StudyQuestion; state: StudyQuestion['state'] }>(
        `/api/practice/sessions/${practiceState.session.id}/answers`,
        {
          method: 'POST',
          body: JSON.stringify({
            questionId: currentQuestion.id,
            answers: answersForSubmission,
            elapsedSeconds: currentQuestionElapsedSeconds,
          }),
        },
      );
      setAnsweredQuestions((current) => ({ ...current, [currentQuestion.id]: response.question }));
      setAnswerResults((current) => ({ ...current, [currentQuestion.id]: { isCorrect: response.result.isCorrect } }));
      setQuestionStateOverrides((current) => ({ ...current, [currentQuestion.id]: response.state }));
      setQuestionDetailCache((current) => ({ ...current, [currentQuestion.id]: response.question }));
      setPracticeStatusNotice({
        tone: response.result.isCorrect ? 'success' : 'warning',
        title: response.result.isCorrect ? '本题已答对' : '本题已答错',
        description: response.result.isCorrect
          ? `题号 #${response.question.questionNumber} 的结果已保存，可继续下一题或回看解析。`
          : `题号 #${response.question.questionNumber} 的结果已保存，先查看参考答案和解析后再继续。`,
        questionId: response.question.id,
        source: 'answer',
      });
      if (response.result.isCorrect && WRONG_QUEUE_REFRESH_MODES.has(practiceState.session.mode as PracticeMode)) {
        await refreshCurrentPracticeQueue(WRONG_QUEUE_ANSWER_REFRESH_MESSAGE, {
          excludeQuestionId: currentQuestion.id,
        });
        return;
      }
      refreshDashboardInBackground();
      if (options.advanceAfterSubmit) {
        showAnswerResultMessage(response.result.isCorrect, getAdjacentQuestionIndex(1) !== null);
        window.setTimeout(goToNextQuestionOrFinish, SPEED_MODE_NEXT_DELAY_MS);
        return;
      }
      if (response.result.isCorrect && (isSpeedMode || practiceSettings.autoAdvanceOnCorrect)) {
        scheduleAutoAdvanceAfterCorrect(response.question);
        return;
      }
      if (!response.result.isCorrect && practiceSettings.revealAnswerOnWrong) {
        message.warning('答错了，先看答案和解析');
        setIsAnswerDrawerOpen(isMobile);
        return;
      }
      if (answerMode === 'immediate') {
        setIsAnswerDrawerOpen(isMobile);
        return;
      }
      message.success('答案已提交');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '提交失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      answerSubmitLockRef.current = false;
      setIsAnswerSubmitting(false);
    }
  }

  function showAnswerResultMessage(isCorrect: boolean, willAdvance: boolean): void {
    if (isCorrect) {
      message.success(willAdvance ? '答对了，已保存并进入下一题' : '答对了');
      return;
    }
    message.warning(willAdvance ? '答错了，已保存并进入下一题' : '答错了');
  }

  async function refreshCurrentPracticeQueue(
    successMessage: string,
    options: { excludeQuestionId?: number } = {},
  ) {
    setIsRefreshingPracticeQueue(true);
    try {
      const nextQuestionIds = practiceState.questions
        .map((question) => question.id)
        .filter((questionId) => questionId !== options.excludeQuestionId);
      const extra = nextQuestionIds.length > 0
        ? { questionIds: nextQuestionIds, limit: nextQuestionIds.length }
        : undefined;
      await onRefresh({ force: true });
      await onStartPractice(practiceState.session.mode as PracticeMode, practiceState.title, extra, practiceState.runMode);
      message.success(successMessage);
    } finally {
      setIsRefreshingPracticeQueue(false);
    }
  }

  function refreshDashboardInBackground() {
    void onRefresh({ force: false }).catch((error: unknown) => {
      onError(error instanceof Error ? error.message : '刷新统计失败');
    });
  }

  async function resetPracticeProgress() {
    setIsResettingPracticeProgress(true);
    try {
      const currentQuestionIds = practiceState.questions.map((question) => question.id);
      const restartExtra = currentQuestionIds.length > 0
        ? { questionIds: currentQuestionIds, limit: currentQuestionIds.length }
        : undefined;
      await apiRequest('/api/practice/progress', { method: 'DELETE' });
      await onStartPractice(
        practiceState.session.mode as PracticeMode,
        practiceState.title,
        restartExtra,
        practiceState.runMode,
      );
      await onRefresh({ force: true });
      message.success(RESET_PRACTICE_PROGRESS_SUCCESS_MESSAGE);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : RESET_PRACTICE_PROGRESS_ERROR_MESSAGE;
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsResettingPracticeProgress(false);
    }
  }

  async function updateState(questionId: number, patch: Record<string, unknown>): Promise<StudyQuestion['state'] | null> {
    try {
      const response = await apiRequest<{ state: StudyQuestion['state'] }>(`/api/questions/${questionId}/state`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setQuestionStateOverrides((current) => ({ ...current, [questionId]: response.state }));
      setAnsweredQuestions((current) => {
        const existingQuestion = current[questionId];
        return existingQuestion ? { ...current, [questionId]: { ...existingQuestion, state: response.state } } : current;
      });
      if (patch.mastery === '掌握' && WRONG_QUEUE_REFRESH_MODES.has(practiceState.session.mode as PracticeMode)) {
        await refreshCurrentPracticeQueue(WRONG_QUEUE_MASTERED_REFRESH_MESSAGE, { excludeQuestionId: questionId });
        return response.state;
      }
      refreshDashboardInBackground();
      message.success(QUESTION_STATE_UPDATED_MESSAGE);
      return response.state;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '更新状态失败';
      message.error(errorMessage);
      onError(errorMessage);
      return null;
    }
  }

  async function toggleFavoriteState(question: StudyQuestion) {
    const nextFavoriteState = !question.state.isFavorite;
    const updatedState = await updateState(question.id, { isFavorite: nextFavoriteState });
    if (!updatedState) {
      return;
    }
    setPracticeStatusNotice({
      tone: 'success',
      title: nextFavoriteState ? '已收藏本题' : '已取消收藏',
      description: nextFavoriteState
        ? `题号 #${question.questionNumber} 已加入收藏题，可从 H5 菜单或复习中心进入收藏题。`
        : `题号 #${question.questionNumber} 已从收藏题移除，当前练习位置不变。`,
    });
  }

  async function toggleImportantState(question: StudyQuestion) {
    const nextImportantState = !question.state.isImportant;
    const updatedState = await updateState(question.id, { isImportant: nextImportantState });
    if (!updatedState) {
      return;
    }
    setPracticeStatusNotice({
      tone: 'success',
      title: nextImportantState ? '已标记重点题' : '已取消重点标记',
      description: `题号 #${question.questionNumber} 的重点状态已保存，可继续答题或在题目标记中调整熟练度。`,
    });
  }

  async function markMastery(mastery: '掌握' | '模糊' | '不会') {
    if (!currentQuestion) {
      return;
    }
    const updatedState = await updateState(currentQuestion.id, { mastery });
    if (updatedState && (isMemorizeMode || isSpeedMode)) {
      void goToAdjacentQuestion(1);
    }
  }

  function warmQuestionSideData(anchorIndex: number) {
    const currentTargetQuestion = practiceState.questions[anchorIndex];
    if (currentTargetQuestion) {
      loadQuestionInteractions(currentTargetQuestion);
    }

    if (!isMemorizeMode) {
      return;
    }

    for (let offset = 0; offset <= MEMORIZE_DETAIL_PREFETCH_LOOKAHEAD; offset += 1) {
      const targetQuestion = practiceState.questions[anchorIndex + offset];
      if (targetQuestion) {
        loadQuestionDetail(targetQuestion);
      }
    }
  }

  function loadQuestionInteractions(targetQuestion: StudyQuestion) {
    if (interactionCache[targetQuestion.id] || interactionRequestIdsRef.current.has(targetQuestion.id)) {
      return;
    }
    interactionRequestIdsRef.current.add(targetQuestion.id);
    void apiRequest<QuestionInteractions>(`/api/questions/${targetQuestion.id}/interactions`)
      .then((response) => {
        setInteractionCache((current) => current[targetQuestion.id] ? current : { ...current, [targetQuestion.id]: response });
        if (currentQuestion?.id === targetQuestion.id) {
          setInteractions(response);
        }
      })
      .catch(() => {
        if (currentQuestion?.id === targetQuestion.id) {
          setInteractions(null);
        }
      })
      .finally(() => {
        interactionRequestIdsRef.current.delete(targetQuestion.id);
      });
  }

  function loadQuestionDetail(targetQuestion: StudyQuestion) {
    void ensureQuestionDetail(targetQuestion).catch(() => undefined);
  }

  function warmNearbyQuestionImages(anchorIndex: number) {
    const nearbyQuestions = getNearbyQuestionsForImagePrefetch(anchorIndex);
    if (nearbyQuestions.length === 0) {
      return;
    }

    scheduleQuestionImagePrefetch(nearbyQuestions, {
      maxImagesPerQuestion: QUESTION_IMAGE_PREFETCH_MAX_IMAGES_PER_QUESTION,
      maxTotalImages: QUESTION_IMAGE_PREFETCH_MAX_TOTAL_IMAGES,
    });

    const nearbyDetailRequests = nearbyQuestions.map((targetQuestion) => ensureQuestionDetail(targetQuestion).catch(() => targetQuestion));
    void Promise.all(nearbyDetailRequests).then((detailedQuestions) => {
      scheduleQuestionImagePrefetch(detailedQuestions, {
        maxImagesPerQuestion: QUESTION_IMAGE_PREFETCH_MAX_IMAGES_PER_QUESTION,
        maxTotalImages: QUESTION_IMAGE_PREFETCH_MAX_TOTAL_IMAGES,
      });
    });
  }

  function getNearbyQuestionsForImagePrefetch(anchorIndex: number) {
    const nearbyQuestions: StudyQuestion[] = [];
    const startIndex = Math.max(0, anchorIndex - QUESTION_IMAGE_PREFETCH_LOOKBEHIND);
    const endIndex = Math.min(practiceState.questions.length - 1, anchorIndex + QUESTION_IMAGE_PREFETCH_LOOKAHEAD);

    for (let questionIndex = startIndex; questionIndex <= endIndex; questionIndex += 1) {
      const targetQuestion = practiceState.questions[questionIndex];
      if (targetQuestion) {
        nearbyQuestions.push(questionDetailCache[targetQuestion.id] ?? answeredQuestions[targetQuestion.id] ?? targetQuestion);
      }
    }

    return nearbyQuestions;
  }

  function ensureQuestionDetail(targetQuestion: StudyQuestion): Promise<StudyQuestion> {
    const cachedQuestion = questionDetailCache[targetQuestion.id] ?? answeredQuestions[targetQuestion.id];
    if (hasQuestionAnswerDetail(cachedQuestion)) {
      return Promise.resolve(cachedQuestion);
    }

    const existingRequest = questionDetailRequestsRef.current.get(targetQuestion.id);
    if (existingRequest) {
      return existingRequest;
    }

    const requestPromise = apiRequest<{ question: StudyQuestion }>(`/api/questions/${targetQuestion.id}`)
      .then((response) => {
        setQuestionDetailCache((current) => (
          hasQuestionAnswerDetail(current[targetQuestion.id])
            ? current
            : { ...current, [targetQuestion.id]: response.question }
        ));
        return response.question;
      })
      .finally(() => {
        questionDetailRequestsRef.current.delete(targetQuestion.id);
      });
    questionDetailRequestsRef.current.set(targetQuestion.id, requestPromise);
    return requestPromise;
  }

  async function revealCurrentAnswer() {
    if (!currentQuestion) {
      return;
    }

    clearScheduledAutoAdvance();
    const targetQuestion = currentQuestion;
    answerRevealRequestQuestionIdRef.current = targetQuestion.id;
    setAnswerMode('immediate');
    setAnswerDetailLoadingQuestionId(targetQuestion.id);
    try {
      await ensureQuestionDetail(targetQuestion);
      if (answerRevealRequestQuestionIdRef.current !== targetQuestion.id) {
        return;
      }
      setIsAnswerRevealed(true);
      setIsExplanationRevealed(true);
      setIsAnswerDrawerOpen(isMobile);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '加载答案失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setAnswerDetailLoadingQuestionId((currentQuestionId) => (
        currentQuestionId === targetQuestion.id ? null : currentQuestionId
      ));
    }
  }

  async function addInteraction() {
    if (!currentQuestion) {
      return;
    }

    if (interactionText.trim().length === 0) {
      message.warning('请输入互动内容');
      return;
    }
    const endpoint = interactionType === 'notes'
      ? 'notes'
      : interactionType === 'feedback'
        ? 'feedback'
        : 'comments';
    try {
      await apiRequest(`/api/questions/${currentQuestion.id}/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify({ content: interactionText.trim() }),
      });
      setInteractionText('');
      const updatedInteractions = await apiRequest<QuestionInteractions>(`/api/questions/${currentQuestion.id}/interactions`);
      setInteractions(updatedInteractions);
      setInteractionCache((current) => ({ ...current, [currentQuestion.id]: updatedInteractions }));
      message.success(`${INTERACTION_TYPE_LABELS[interactionType]}已保存`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '保存互动失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runAiTool(tool: AiToolType, options: { prompt?: string; kind?: AiMemoryKind } = {}) {
    if (!currentQuestion) {
      return;
    }
    setIsAiLoading(true);
    setAiContent('');
    try {
      if (tool === 'summary') {
        const content = await apiStreamText('/api/ai/summary/stream', {
          method: 'POST',
          body: JSON.stringify({ chapter: currentQuestion.chapter }),
        }, setAiContent);
        setAiContent(content);
        showAiSuccessNotification(tool);
        return;
      }

      if (tool === 'memory') {
        const content = await apiStreamText('/api/ai/memory/stream', {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQuestion.id, kind: options.kind ?? 'mnemonic' }),
        }, setAiContent);
        setAiContent(content);
        showAiSuccessNotification(tool);
        return;
      }

      if (tool === 'similar') {
        const variantSeed = `${currentQuestion.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const response = await apiRequest<{ question: AiSimilarQuestionDraft }>('/api/ai/similar', {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQuestion.id, variantSeed }),
        });
        setAiContent(formatSimilarQuestionDraft(response.question));
        showAiSuccessNotification(tool);
        return;
      }

      const content = await apiStreamText('/api/ai/explain/stream', {
        method: 'POST',
        body: JSON.stringify({ questionId: currentQuestion.id, prompt: options.prompt }),
      }, setAiContent);
      setAiContent(content);
      showAiSuccessNotification(tool);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'AI 生成失败';
      setAiContent(errorMessage);
      notification.error({ message: 'AI 生成失败', description: errorMessage });
      onError(errorMessage);
    } finally {
      setIsAiLoading(false);
    }
  }

  function showAiSuccessNotification(tool: AiToolType) {
    notification.success({
      message: AI_TOOL_NOTIFICATION_TITLES[tool],
      description: '可在 AI 辅助面板查看结果。',
    });
  }

  const currentAnswerResult = currentQuestion ? answerResults[currentQuestion.id] : undefined;
  const shouldRevealWrongAnswer = currentAnswerResult?.isCorrect === false && practiceSettings.revealAnswerOnWrong;
  const shouldShowAnswer = hasSubmittedAnswer && (answerMode === 'immediate' || showBatchAnswers || shouldRevealWrongAnswer);
  const questionNavigationItems = useMemo<QuestionNavigationItem[]>(() => (
    practiceState.questions.map((question, index) => {
      const questionState = getPracticeQuestionState(question, answeredQuestions, questionStateOverrides);
      const answerResult = answerResults[question.id];
      return {
        question: {
          ...question,
          state: questionState,
        },
        index,
        isAnswered: Boolean(answerResult),
        isWrong: answerResult?.isCorrect === false || questionState.wrongCount > 0,
      };
    }).sort(compareQuestionNavigationItems)
  ), [answerResults, answeredQuestions, practiceState.questions, questionStateOverrides]);
  const chapterFilterOptions = useMemo(
    () => createPracticeFilterOptions(practiceState.questions.map((question) => question.chapter), '全部章节'),
    [practiceState.questions],
  );
  const chapterFilteredQuestionNavigationItems = useMemo(() => (
    questionNavigationItems.filter((item) => (
      activeChapterFilter === PRACTICE_FILTER_ALL_VALUE || item.question.chapter === activeChapterFilter
    ))
  ), [activeChapterFilter, questionNavigationItems]);
  const typeFilterOptions = useMemo(
    () => createPracticeFilterOptions(chapterFilteredQuestionNavigationItems.map((item) => item.question.type), '全部题型'),
    [chapterFilteredQuestionNavigationItems],
  );
  const difficultyFilterOptions = useMemo(
    () => createPracticeFilterOptions(
      questionNavigationItems
        .filter((item) => (
          (activeChapterFilter === PRACTICE_FILTER_ALL_VALUE || item.question.chapter === activeChapterFilter)
          && (activeTypeFilter === PRACTICE_FILTER_ALL_VALUE || item.question.type === activeTypeFilter)
        ))
        .map((item) => item.question.difficulty),
      '全部难度'
    ),
    [activeChapterFilter, activeTypeFilter, questionNavigationItems],
  );
  const filteredQuestionNavigationItems = useMemo(() => (
    questionNavigationItems.filter((item) => (
      isQuestionVisibleByPracticeFilters(
        item,
        activeChapterFilter,
        activeTypeFilter,
        activeDifficultyFilter,
        activeStatusFilter,
        questionSearchKeyword,
      )
    ))
  ), [activeChapterFilter, activeDifficultyFilter, activeStatusFilter, activeTypeFilter, questionNavigationItems, questionSearchKeyword]);
  const displayTotalCount = filteredQuestionNavigationItems.length;
  const activeFilterSignature = [
    practiceState.session.id,
    activeChapterFilter,
    activeTypeFilter,
    activeDifficultyFilter,
    activeStatusFilter,
    questionSearchKeyword.trim(),
  ].join('|');
  const currentFilteredPosition = filteredQuestionNavigationItems.findIndex((item) => item.index === currentIndex);
  const currentDisplayPosition = currentFilteredPosition >= 0 ? currentFilteredPosition + 1 : 0;
  const answeredInCurrentGroupCount = filteredQuestionNavigationItems.filter((item) => item.isAnswered).length;
  const currentPositionPercent = displayTotalCount === 0
    ? 0
    : Math.round((currentDisplayPosition / displayTotalCount) * PERCENT_DENOMINATOR);
  const answeredProgressPercent = displayTotalCount === 0
    ? 0
    : Math.round((answeredInCurrentGroupCount / displayTotalCount) * PERCENT_DENOMINATOR);
  const mobileQuestionSheetPageCount = getQuestionSheetPageCount(displayTotalCount);
  const safeMobileQuestionSheetPageIndex = clampQuestionSheetPageIndex(mobileQuestionSheetPageIndex, displayTotalCount);
  const mobileQuestionSheetPageStart = safeMobileQuestionSheetPageIndex * MOBILE_QUESTION_SHEET_PAGE_SIZE;
  const mobileQuestionSheetPageEnd = Math.min(displayTotalCount, mobileQuestionSheetPageStart + MOBILE_QUESTION_SHEET_PAGE_SIZE);
  const mobileQuestionSheetPageItems = filteredQuestionNavigationItems.slice(
    mobileQuestionSheetPageStart,
    mobileQuestionSheetPageEnd,
  );

  useEffect(() => {
    if (activeTypeFilter === PRACTICE_FILTER_ALL_VALUE) {
      return;
    }
    if (typeFilterOptions.some((option) => option.value === activeTypeFilter)) {
      return;
    }
    setActiveTypeFilter(PRACTICE_FILTER_ALL_VALUE);
  }, [activeTypeFilter, typeFilterOptions]);

  useEffect(() => {
    if (activeDifficultyFilter === PRACTICE_FILTER_ALL_VALUE) {
      return;
    }
    if (difficultyFilterOptions.some((option) => option.value === activeDifficultyFilter)) {
      return;
    }
    setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
  }, [activeDifficultyFilter, difficultyFilterOptions]);

  useEffect(() => {
    if (initialQuestionPositionedSessionIdRef.current === practiceState.session.id) {
      return;
    }
    const firstAvailableQuestion = filteredQuestionNavigationItems.find((item) => !item.isAnswered)
      ?? filteredQuestionNavigationItems[0];
    if (!firstAvailableQuestion) {
      return;
    }
    initialQuestionPositionedSessionIdRef.current = practiceState.session.id;
    if (firstAvailableQuestion.index !== currentIndex) {
      goToQuestion(firstAvailableQuestion.index);
    }
  }, [currentIndex, filteredQuestionNavigationItems, practiceState.session.id]);

  useEffect(() => {
    const didActiveFilterChange = activeFilterSignatureRef.current !== activeFilterSignature;
    activeFilterSignatureRef.current = activeFilterSignature;
    const nextRangeNotice = createPracticeRangeNoticeFromItems(
      practiceState.title,
      filteredQuestionNavigationItems,
      createActiveFilterSummary(
        activeChapterFilter,
        activeTypeFilter,
        activeDifficultyFilter,
        activeStatusFilter,
        questionSearchKeyword,
      ),
    );
    setPracticeStatusNotice((currentNotice) => {
      if (currentNotice?.source === 'answer' && currentNotice.questionId === currentQuestion?.id && !didActiveFilterChange) {
        return currentNotice;
      }
      if (
        currentNotice?.source === 'jump'
        && !didActiveFilterChange
        && (
          currentNotice.targetQuestionNumber === undefined
          || currentNotice.targetQuestionNumber === currentQuestion?.questionNumber
        )
      ) {
        return currentNotice;
      }
      return nextRangeNotice;
    });
  }, [activeFilterSignature, activeChapterFilter, activeDifficultyFilter, activeStatusFilter, activeTypeFilter, currentQuestion?.id, currentQuestion?.questionNumber, filteredQuestionNavigationItems, practiceState.title, questionSearchKeyword]);

  useEffect(() => {
    if (filteredQuestionNavigationItems.length === 0) {
      return;
    }
    if (filteredQuestionNavigationItems.some((item) => item.index === currentIndex)) {
      return;
    }
    const firstFilteredQuestion = filteredQuestionNavigationItems[0];
    if (!firstFilteredQuestion) {
      return;
    }
    goToQuestion(firstFilteredQuestion.index);
  }, [currentIndex, filteredQuestionNavigationItems]);

  useEffect(() => {
    setMobileQuestionSheetPageIndex((currentPageIndex) => (
      clampQuestionSheetPageIndex(currentPageIndex, filteredQuestionNavigationItems.length)
    ));
  }, [filteredQuestionNavigationItems.length]);

  useEffect(() => {
    if (!isQuestionSheetOpen) {
      return;
    }
    const currentQuestionSheetPosition = filteredQuestionNavigationItems.findIndex((item) => item.index === currentIndex);
    setMobileQuestionSheetPageIndex(
      currentQuestionSheetPosition >= 0
        ? Math.floor(currentQuestionSheetPosition / MOBILE_QUESTION_SHEET_PAGE_SIZE)
        : 0,
    );
  }, [currentIndex, isQuestionSheetOpen, filteredQuestionNavigationItems]);

  useEffect(() => {
    if (!isQuestionSheetOpen || !currentQuestionNumberButtonRef.current) {
      return;
    }
    currentQuestionNumberButtonRef.current.scrollIntoView({
      block: 'center',
      inline: 'center',
    });
  }, [currentIndex, isQuestionSheetOpen, filteredQuestionNavigationItems]);

  if (!currentQuestion) {
    return (
      <>
        <PracticeSettingsPanel
          practiceMode={practiceState.session.mode as PracticeMode}
          practiceRunMode={practiceState.runMode}
          practiceSettings={practiceSettings}
          currentRangeCount={displayTotalCount}
          isResettingPracticeProgress={isResettingPracticeProgress}
          onStartPractice={onStartPractice}
          onBatchSizeChange={updatePracticeBatchSize}
          onSettingChange={updatePracticeSetting}
          onResetPracticeProgress={resetPracticeProgress}
        />
        <EmptyPanel title={practiceState.title} text="当前模式暂无可练习题目" />
      </>
    );
  }

  const currentQuestionDetail = questionDetailCache[currentQuestion.id];
  const displayQuestion = answeredQuestion ?? {
    ...currentQuestion,
    ...(currentQuestionDetail ?? {}),
    state: questionStateOverrides[currentQuestion.id] ?? currentQuestion.state,
  };
  const masteryLevel = getMasteryLevel(displayQuestion);
  const shouldShowViewerAnswer = shouldShowAnswer || isMemorizeMode || hasRevealedCurrentAnswer;
  const shouldRevealAnswer = shouldShowAnswer || isAnswerRevealed || memorizeDisplayMode === 'answerFirst';
  const shouldRevealExplanation = shouldShowAnswer || isExplanationRevealed;
  const shouldRevealOptions = !isMemorizeMode || memorizeDisplayMode !== 'optionsMasked' || areOptionsRevealed;
  const shouldDisableAnswerControl = hasSubmittedAnswer || isMemorizeMode || hasRevealedCurrentAnswer;
  const shouldUseSubmitAction = !isMemorizeMode && !hasSubmittedAnswer && !hasRevealedCurrentAnswer;
  const canSubmitAnswer = shouldUseSubmitAction && hasSelectedAnswer(displayQuestion, selectedAnswers);
  const canShowAnswerDrawer = isMemorizeMode || hasSubmittedAnswer || showBatchAnswers || hasRevealedCurrentAnswer;
  const isCurrentAnswerDetailLoading = answerDetailLoadingQuestionId === currentQuestion.id;
  const previousQuestionIndex = getAdjacentQuestionIndex(-1);
  const nextQuestionIndex = getAdjacentQuestionIndex(1);
  const isCurrentAutoSubmitQuestion = isSpeedMode && shouldUseSubmitAction && isAutoSubmitQuestion(displayQuestion);
  const shouldShowManualSubmitButton = shouldUseSubmitAction && !isCurrentAutoSubmitQuestion;
  const questionContextPreview = createQuestionContextPreview(displayQuestion);
  const countdownRemainingSeconds = Math.max(PRACTICE_QUESTION_COUNTDOWN_SECONDS - currentQuestionElapsedSeconds, 0);
  const timerLabel = `${isMemorizeMode ? '思考' : '用时'} ${formatDuration(currentQuestionElapsedSeconds)}`;
  const countdownLabel = countdownRemainingSeconds > 0
    ? `倒计时 ${formatDuration(countdownRemainingSeconds)}`
    : '已超时';

  function openAnswerDrawer() {
    clearScheduledAutoAdvance();
    if (isMemorizeMode) {
      void revealCurrentAnswer();
      return;
    } else if (answerMode === 'batch') {
      setShowBatchAnswers(true);
    } else {
      setIsAnswerRevealed(true);
      setIsExplanationRevealed(true);
    }
    setIsAnswerDrawerOpen(true);
  }

  function showPracticeStatusNotice(notice: PracticeStatusNotice): void {
    setPracticeStatusNotice(notice);
    if (isMobile) {
      setIsMobilePracticeToolsOpen(false);
    }
  }

  function jumpToGroupPosition() {
    if (!jumpGroupPosition) {
      return;
    }
    const targetGroupPosition = Math.trunc(jumpGroupPosition);
    if (filteredQuestionNavigationItems.length === 0) {
      showPracticeStatusNotice({
        tone: 'warning',
        title: '当前筛选没有可跳转题目',
        description: '请先清除或放宽章节、题型、难度、状态筛选后再按本组序号跳转。',
        source: 'jump',
      });
      return;
    }
    if (targetGroupPosition < 1 || targetGroupPosition > filteredQuestionNavigationItems.length) {
      showPracticeStatusNotice({
        tone: 'warning',
        title: `本组序号 ${targetGroupPosition} 不可用`,
        description: `当前筛选只有 1-${filteredQuestionNavigationItems.length} 的本组序号；如果想按题库原始编号跳转，请使用“题库题号”。`,
        source: 'jump',
      });
      return;
    }

    const matchedQuestionItem = filteredQuestionNavigationItems[targetGroupPosition - 1];
    if (!matchedQuestionItem) {
      return;
    }
    goToQuestion(matchedQuestionItem.index);
    showPracticeStatusNotice({
      tone: 'success',
      title: `已跳转到本组序号 ${targetGroupPosition}`,
      description: `对应题库题号 #${matchedQuestionItem.question.questionNumber}，当前筛选共 ${filteredQuestionNavigationItems.length} 题。`,
      source: 'jump',
    });
  }

  function jumpToQuestionNumber() {
    if (!jumpQuestionNumber) {
      return;
    }
    const targetQuestionNumber = Math.trunc(jumpQuestionNumber);
    if (targetQuestionNumber < 1 || targetQuestionNumber > QUESTION_NUMBER_INPUT_MAX) {
      showPracticeStatusNotice({
        tone: 'warning',
        title: `题库中没有题号 #${targetQuestionNumber}`,
        description: `题库题号范围是 #1-#${QUESTION_NUMBER_INPUT_MAX}，请换一个题号后再跳转。`,
        source: 'jump',
      });
      return;
    }

    const matchedQuestionItem = filteredQuestionNavigationItems.find((item) => item.question.questionNumber === targetQuestionNumber);
    if (matchedQuestionItem) {
      goToQuestion(matchedQuestionItem.index);
      showPracticeStatusNotice({
        tone: 'success',
        title: `已跳转到题号 #${matchedQuestionItem.question.questionNumber}`,
        description: `当前筛选内序列第 ${filteredQuestionNavigationItems.indexOf(matchedQuestionItem) + 1} 题，共 ${filteredQuestionNavigationItems.length} 题。`,
        source: 'jump',
      });
      return;
    }

    const unfilteredQuestionItem = questionNavigationItems.find((item) => item.question.questionNumber === targetQuestionNumber);
    const availableQuestionNumberRangeText = createQuestionNumberRangeText(filteredQuestionNavigationItems);
    if (unfilteredQuestionItem) {
      showPracticeStatusNotice({
        tone: 'warning',
        title: `题号 #${targetQuestionNumber} 不在当前筛选/当前组`,
        description: `${createActiveFilterSummary(activeChapterFilter, activeTypeFilter, activeDifficultyFilter, activeStatusFilter, questionSearchKeyword)}；不会自动改跳其他题。当前筛选可用题库题号：${availableQuestionNumberRangeText}。`,
        action: 'clearFiltersAndJump',
        actionLabel: `${PRACTICE_JUMP_RESET_FILTER_LABEL} #${targetQuestionNumber}`,
        source: 'jump',
        targetQuestionNumber,
      });
      return;
    }

    showPracticeStatusNotice({
      tone: 'warning',
      title: `题号 #${targetQuestionNumber} 不在当前筛选/当前组`,
      description: `当前题组题库题号：${createQuestionNumberRangeText(questionNavigationItems)}。不会自动改跳其他题，可用全局题号直达重新创建只包含 #${targetQuestionNumber} 的题组。`,
      action: 'startQuestionNumberPractice',
      actionLabel: `${PRACTICE_JUMP_START_QUESTION_GROUP_LABEL} #${targetQuestionNumber}`,
      source: 'jump',
      targetQuestionNumber,
    });
  }

  function clearFiltersAndJumpToQuestion(targetQuestionNumber: number) {
    const matchedQuestionItem = questionNavigationItems.find((item) => item.question.questionNumber === targetQuestionNumber);
    if (!matchedQuestionItem) {
      showPracticeStatusNotice({
        tone: 'warning',
        title: `题库中没有题号 #${targetQuestionNumber}`,
        description: `当前练习题号范围：${createQuestionNumberRangeText(questionNavigationItems)}。`,
        source: 'jump',
      });
      return;
    }

    setActiveChapterFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveTypeFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveStatusFilter('all');
    setQuestionSearchKeyword('');
    goToQuestion(matchedQuestionItem.index);
    showPracticeStatusNotice({
      tone: 'success',
      title: `已清除筛选并跳转到 #${targetQuestionNumber}`,
      description: `题号 #${targetQuestionNumber} 已打开；当前范围恢复为本组全部 ${questionNavigationItems.length} 题。`,
      source: 'jump',
    });
  }

  function handlePracticeStatusAction(notice: PracticeStatusNotice) {
    if (notice.action === 'clearFiltersAndJump' && notice.targetQuestionNumber) {
      clearFiltersAndJumpToQuestion(notice.targetQuestionNumber);
      return;
    }
    if (notice.action === 'startQuestionNumberPractice' && notice.targetQuestionNumber) {
      void onStartPractice(
        'sequential',
        createFocusedQuestionPracticeTitle(notice.targetQuestionNumber),
        { questionNumber: notice.targetQuestionNumber, limit: 1 },
      );
    }
  }

  function handleQuestionTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (!isMobile || event.touches.length === 0 || isTouchFromInteractiveElement(event.target)) {
      return;
    }
    const touch = event.touches.item(0);
    if (!touch) {
      return;
    }
    questionSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleQuestionTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const swipeStartPosition = questionSwipeStartRef.current;
    questionSwipeStartRef.current = null;
    if (!isMobile || !swipeStartPosition || event.changedTouches.length === 0) {
      return;
    }

    const touch = event.changedTouches.item(0);
    if (!touch) {
      return;
    }
    const horizontalDistance = touch.clientX - swipeStartPosition.x;
    const verticalDistance = touch.clientY - swipeStartPosition.y;
    const absoluteHorizontalDistance = Math.abs(horizontalDistance);
    const absoluteVerticalDistance = Math.abs(verticalDistance);
    if (
      absoluteHorizontalDistance < QUESTION_SWIPE_MIN_DISTANCE_PX
      || absoluteVerticalDistance > QUESTION_SWIPE_MAX_VERTICAL_DISTANCE_PX
      || absoluteHorizontalDistance < absoluteVerticalDistance * QUESTION_SWIPE_DIRECTION_RATIO
    ) {
      return;
    }

    void goToAdjacentQuestion(horizontalDistance < 0 ? 1 : -1);
  }

  return (
    <section>
      <Spin fullscreen spinning={isAiLoading} tip="AI 生成中" />
      <Spin fullscreen spinning={isRefreshingPracticeQueue} tip="正在刷新练习队列" />
      <PageHeader
        title={practiceState.title}
        subtitle={`题号 #${displayQuestion.questionNumber} · 位置 ${currentDisplayPosition || currentIndex + 1}/${displayTotalCount || practiceState.questions.length}`}
        action={(
          <div className="practiceHeaderActions">
            <span className={countdownRemainingSeconds > 0 ? 'timer' : 'timer timeout'}>
              <ClockCircleOutlined /> {timerLabel} · {countdownLabel}
            </span>
            <ProgressPill value={currentPositionPercent} />
          </div>
        )}
      />
      {!isMobile && (
        <PracticeSettingsPanel
          practiceMode={practiceState.session.mode as PracticeMode}
          practiceRunMode={practiceState.runMode}
          practiceSettings={practiceSettings}
          currentRangeCount={displayTotalCount}
          isResettingPracticeProgress={isResettingPracticeProgress}
          onStartPractice={onStartPractice}
          onBatchSizeChange={updatePracticeBatchSize}
          onSettingChange={updatePracticeSetting}
          onResetPracticeProgress={resetPracticeProgress}
        />
      )}
      {isMobile && (
        <MobilePracticeSummaryBar
          answeredCount={answeredInCurrentGroupCount}
          currentDisplayPosition={currentDisplayPosition || currentIndex + 1}
          currentPositionPercent={currentPositionPercent}
          currentQuestionNumber={displayQuestion.questionNumber}
          displayTotalCount={displayTotalCount || practiceState.questions.length}
          onOpenQuestionSheet={() => setIsQuestionSheetOpen(true)}
          onOpenTools={() => setIsMobilePracticeToolsOpen(true)}
        />
      )}
      <div className="practiceWorkspace">
        {!isMobile && (
          <PracticeNavigationPanel
            activeChapterFilter={activeChapterFilter}
            activeDifficultyFilter={activeDifficultyFilter}
            activeStatusFilter={activeStatusFilter}
            activeTypeFilter={activeTypeFilter}
            answeredCount={answeredInCurrentGroupCount}
            answeredProgressPercent={answeredProgressPercent}
            chapterFilterOptions={chapterFilterOptions}
            currentIndex={currentIndex}
            currentDisplayPosition={currentDisplayPosition}
            currentQuestionNumber={displayQuestion.questionNumber}
            currentPositionPercent={currentPositionPercent}
            displayTotalCount={displayTotalCount}
            difficultyFilterOptions={difficultyFilterOptions}
            filteredQuestionNavigationItems={filteredQuestionNavigationItems}
            jumpGroupPosition={jumpGroupPosition}
            jumpQuestionNumber={jumpQuestionNumber}
            maxGroupPosition={displayTotalCount}
            questionSearchKeyword={questionSearchKeyword}
            typeFilterOptions={typeFilterOptions}
            onChapterFilterChange={(value) => {
              setActiveChapterFilter(value);
              setActiveTypeFilter(PRACTICE_FILTER_ALL_VALUE);
              setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
              setJumpQuestionNumber(null);
              setJumpGroupPosition(null);
            }}
            onDifficultyFilterChange={setActiveDifficultyFilter}
            onJumpGroupPosition={jumpToGroupPosition}
            onJumpGroupPositionChange={setJumpGroupPosition}
            onJumpQuestionNumberChange={setJumpQuestionNumber}
            onQuestionSearchKeywordChange={setQuestionSearchKeyword}
            onQuestionSelect={goToQuestion}
            onStatusFilterChange={setActiveStatusFilter}
            onTypeFilterChange={(value) => {
              setActiveTypeFilter(value);
              setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
            }}
            onJumpQuestionNumber={jumpToQuestionNumber}
            onOpenQuestionSheet={() => setIsQuestionSheetOpen(true)}
          />
        )}
        <div
          className="practiceQuestionColumn"
          ref={practiceQuestionColumnRef}
          onTouchStart={handleQuestionTouchStart}
          onTouchEnd={handleQuestionTouchEnd}
        >
          <QuestionContextBar
            question={displayQuestion}
            currentDisplayPosition={currentDisplayPosition || currentIndex + 1}
            displayTotalCount={displayTotalCount || practiceState.questions.length}
            preview={questionContextPreview}
            timerLabel={timerLabel}
            countdownLabel={countdownLabel}
            isCountdownExpired={countdownRemainingSeconds === 0}
            compact={isMobile}
          />
          {lastAutoAdvanceReviewEntry && (
            <div className="autoAdvanceReviewNotice">
              <span>上一题 #{lastAutoAdvanceReviewEntry.questionNumber} 已答对</span>
              <AntdButton size="small" icon={<BookOutlined />} onClick={returnToAutoAdvancedQuestion}>
                返回刚才解析
              </AntdButton>
            </div>
          )}
          {practiceStatusNotice && (
            <PracticeStatusNoticePanel
              notice={practiceStatusNotice}
              onAction={handlePracticeStatusAction}
              onClose={() => setPracticeStatusNotice(null)}
            />
          )}
          <QuestionViewer
            question={displayQuestion}
            selectedAnswers={selectedAnswers}
            answered={shouldDisableAnswerControl}
            showMeta={false}
            showAnswerPanel={shouldShowViewerAnswer}
            displayMode={isMemorizeMode ? memorizeDisplayMode : 'questionFirst'}
            revealAnswer={shouldRevealAnswer}
            revealExplanation={shouldRevealExplanation}
            revealOptions={shouldRevealOptions}
            answerPanelDefaultActiveKeys={shouldRevealExplanation ? ['answer', 'explanation'] : currentAnswerResult?.isCorrect ? ['answer'] : ['answer', 'explanation']}
            emptyExplanationAction={(
              <AntdButton size="small" icon={<RobotOutlined />} onClick={() => void runAiTool('explain')}>
                {PRACTICE_AI_EXPLANATION_ACTION_LABEL}
              </AntdButton>
            )}
            onSelectedAnswersChange={handleSelectedAnswersChange}
          />
          {currentAnswerResult && (
            <AnswerResultPanel
              isCorrect={currentAnswerResult.isCorrect}
              isAutoAdvancing={pendingAutoAdvanceQuestionId === displayQuestion.id}
              onContinue={goToNextQuestionOrFinish}
              onRevealAnswer={openAnswerDrawer}
            />
          )}
          <div className="questionQuickActions">
            <AntdButton
              type={displayQuestion.state.isFavorite ? 'primary' : 'default'}
              icon={<StarOutlined />}
              onClick={() => {
                void toggleFavoriteState(displayQuestion);
              }}
            >
              {displayQuestion.state.isFavorite ? '已收藏' : '收藏'}
            </AntdButton>
            <AntdButton
              icon={<FlagOutlined />}
              onClick={() => {
                void toggleImportantState(displayQuestion);
              }}
            >
              {displayQuestion.state.isImportant ? '已重点' : '重点题'}
            </AntdButton>
          </div>
          <div className="primaryQuestionActions" ref={primaryQuestionActionsRef}>
            <AntdButton
              className="primaryPreviousButton"
              disabled={previousQuestionIndex === null}
              icon={<LeftOutlined />}
              onClick={() => void goToAdjacentQuestion(-1)}
            >
              上一题
            </AntdButton>
            {shouldShowManualSubmitButton && (
              <AntdButton
                className="primarySubmitButton"
                icon={<CheckCircleOutlined />}
                onClick={() => void submitAnswer()}
                disabled={!canSubmitAnswer || isAnswerSubmitting}
                loading={isAnswerSubmitting}
              >
                确定
              </AntdButton>
            )}
            {!isMemorizeMode && (
              <AntdButton
                className="primaryRevealButton"
                icon={<BookOutlined />}
                loading={isCurrentAnswerDetailLoading}
                onClick={() => void revealCurrentAnswer()}
              >
                立即看答案
              </AntdButton>
            )}
            {!isMemorizeMode && answerMode === 'batch' && (
              <AntdButton className="primaryRevealButton" icon={<BookOutlined />} onClick={() => setShowBatchAnswers(true)}>
                看整组答案
              </AntdButton>
            )}
            {isMemorizeMode && (
              <AntdButton
                className="primaryRevealButton"
                icon={<BookOutlined />}
                loading={isCurrentAnswerDetailLoading}
                onClick={() => void revealCurrentAnswer()}
              >
                查看答案
              </AntdButton>
            )}
            <AntdButton
              className="primaryNextButton"
              type="primary"
              disabled={nextQuestionIndex === null && !canSubmitCurrentQuestionBeforeNavigation()}
              loading={isAnswerSubmitting}
              onClick={() => void goToAdjacentQuestion(1)}
            >
              下一题 <RightOutlined />
            </AntdButton>
          </div>
          {isMemorizeMode && (
            <div className="memorizeMasteryPrompt">
              <span>{hasRevealedCurrentAnswer ? '你对这题的掌握程度？' : '先思考，再查看答案后标记掌握程度'}</span>
              <div>
                <AntdButton disabled={!hasRevealedCurrentAnswer} onClick={() => markMastery('不会')}>不会</AntdButton>
                <AntdButton disabled={!hasRevealedCurrentAnswer} onClick={() => markMastery('模糊')}>模糊</AntdButton>
                <AntdButton type="primary" disabled={!hasRevealedCurrentAnswer} onClick={() => markMastery('掌握')}>会了</AntdButton>
              </div>
            </div>
          )}
          <Collapse
            className="questionSecondaryPanel"
            items={[{
              key: 'secondary',
              label: (
                <div className="secondaryPanelHeader">
                  <span>题目标记</span>
                  <small>题号、难度、收藏、重点、熟练度</small>
                </div>
              ),
              children: (
                <>
                  <QuestionMetaStrip question={displayQuestion} />
                  <div className="memoryStrip">
                    <span>熟练度 {masteryLevel.score}：{masteryLevel.label}</span>
                    <span>答对 {displayQuestion.state.correctCount} 次</span>
                    <span>连续答错 {displayQuestion.state.wrongCount} 次</span>
                    <span>下次复习 {displayQuestion.state.nextReviewAt ? displayQuestion.state.nextReviewAt.slice(0, 10) : '待安排'}</span>
                  </div>
                  <div className="wrongRuleStrip">
                    <span>答对会清零连续答错，连续答对 {WRONG_BASIC_MASTERED_CORRECT_STREAK} 次为基本掌握，{WRONG_MASTERED_CORRECT_STREAK} 次为已掌握。</span>
                    <span>连续答错 {WRONG_HIGH_RISK_THRESHOLD} 次会进入高风险优先复习。</span>
                  </div>
                  <div className="questionActions">
                    <IconButton
                      label={displayQuestion.state.isFavorite ? '取消收藏' : '收藏'}
                      icon={<StarOutlined />}
                      onClick={() => {
                        void toggleFavoriteState(displayQuestion);
                      }}
                    />
                    <IconButton
                      label={displayQuestion.state.isImportant ? '取消重点' : '重点题'}
                      icon={<FlagOutlined />}
                      onClick={() => {
                        void toggleImportantState(displayQuestion);
                      }}
                    />
                    <MasteryActionGroup
                      value={displayQuestion.state.mastery}
                      onChange={(mastery) => {
                        void updateState(displayQuestion.id, { mastery });
                      }}
                    />
                    {isSpeedMode && (
                      <>
                        <AntdButton onClick={() => markMastery('掌握')}>会了</AntdButton>
                        <AntdButton onClick={() => markMastery('模糊')}>模糊</AntdButton>
                        <AntdButton onClick={() => markMastery('不会')}>不会</AntdButton>
                      </>
                    )}
                  </div>
                  <div className="toolbarLine">
                    {isMemorizeMode ? (
                      <Segmented
                        value={memorizeDisplayMode}
                        options={['questionFirst', 'answerFirst', 'optionsMasked', 'answerMasked', 'explanationMasked']}
                        labels={{
                          questionFirst: '题干',
                          answerFirst: '答案反推',
                          optionsMasked: '遮选项',
                          answerMasked: '遮答案',
                          explanationMasked: '遮解析'
                        }}
                        onChange={(value) => {
                          setMemorizeDisplayMode(value as MemorizeDisplayMode);
                          resetStudyModeRevealState();
                        }}
                      />
                    ) : (
                      <Segmented
                        value={answerMode}
                        options={['immediate', 'batch']}
                        labels={{ immediate: '答后立即', batch: '整组查看' }}
                        onChange={(value) => setAnswerMode(value as 'immediate' | 'batch')}
                      />
                    )}
                    {isMemorizeMode && memorizeDisplayMode === 'optionsMasked' && (
                      <IconButton label="显示选项" icon={<UnorderedListOutlined />} onClick={() => setAreOptionsRevealed(true)} />
                    )}
                    {isSpeedMode && <span className="shortcutHint">A/B/C/D 选项 · Enter 提交 · 方向键切题</span>}
                  </div>
                </>
              ),
            }]}
          />
          <Collapse
            className="assistPanel"
            items={[{
              key: 'assist',
              label: (
                <div className="assistPanelHeader">
                  <span>AI 辅助与笔记</span>
                  <small>{aiContent ? '已生成内容' : '讲题、类似题、口诀、笔记'}</small>
                </div>
              ),
              children: (
                <>
                  <div className="assistActions">
                    <IconButton label="AI 讲题" icon={<RobotOutlined />} onClick={() => runAiTool('explain')} />
                    <IconButton label="生成类似题" icon={<ReloadOutlined />} onClick={() => runAiTool('similar')} />
                    <IconButton label="总结章节" icon={<FormOutlined />} onClick={() => runAiTool('summary')} />
                    <IconButton label="语音读题" icon={<MessageOutlined />} onClick={() => speakText(displayQuestion.question)} />
                  </div>
                  <div className="assistQuickGrid">
                    {displayQuestion.options.map((option) => (
                      <AntdButton key={option.key} onClick={() => runAiTool('explain', { prompt: `请说明选项 ${option.key} 为什么对或错，尤其指出它和正确答案的区别。` })}>
                        {option.key} 对错
                      </AntdButton>
                    ))}
                    {AI_EXPLAIN_QUICK_PROMPTS.map((item) => (
                      <AntdButton key={item.label} onClick={() => runAiTool('explain', { prompt: item.prompt })}>{item.label}</AntdButton>
                    ))}
                    {AI_MEMORY_ACTIONS.map((item) => (
                      <AntdButton key={item.kind} onClick={() => runAiTool('memory', { kind: item.kind })}>{item.label}</AntdButton>
                    ))}
                  </div>
                  <AiResult content={aiContent} isLoading={isAiLoading} />
                  <Tabs
                    className="interactionTabs"
                    activeKey={interactionType}
                    items={INTERACTION_TAB_ITEMS}
                    onChange={(value) => setInteractionType(value as InteractionType)}
                  />
                  <div className="interactionEditor">
                    <Input.TextArea value={interactionText} onChange={(event) => setInteractionText(event.target.value)} placeholder="记录笔记、纠错反馈或评论" />
                    <AntdButton type="primary" icon={<FormOutlined />} onClick={addInteraction}>
                      保存{INTERACTION_TYPE_LABELS[interactionType]}
                    </AntdButton>
                  </div>
                  {interactions && (
                    <List
                      className="interactionList"
                      dataSource={[...interactions.notes, ...interactions.feedback, ...interactions.comments].slice(0, INTERACTION_PREVIEW_LIMIT)}
                      locale={{ emptyText: '暂无互动记录' }}
                      renderItem={(item) => (
                        <List.Item key={`${item.id}-${item.createdAt}`}>
                          {item.content}
                        </List.Item>
                      )}
                    />
                  )}
                </>
              ),
            }]}
          />
        </div>
      </div>
      {isMobile && shouldShowMobileQuestionBar && (
        <div className="mobileQuestionBar">
          <AntdButton className="mobilePreviousButton" disabled={previousQuestionIndex === null} icon={<LeftOutlined />} onClick={() => void goToAdjacentQuestion(-1)}>
            上一题
          </AntdButton>
          {shouldShowManualSubmitButton ? (
            <AntdButton className="mobileSubmitButton" disabled={!canSubmitAnswer || isAnswerSubmitting} loading={isAnswerSubmitting} icon={<CheckCircleOutlined />} onClick={() => void submitAnswer()}>
              确定
            </AntdButton>
          ) : (
            <AntdButton className="mobileRevealButton" disabled={!canShowAnswerDrawer && !isCurrentAutoSubmitQuestion} icon={<BookOutlined />} onClick={openAnswerDrawer}>
              解析
            </AntdButton>
          )}
          <AntdButton className="mobileNextButton" type="primary" disabled={nextQuestionIndex === null && !canSubmitCurrentQuestionBeforeNavigation()} loading={isAnswerSubmitting} onClick={() => void goToAdjacentQuestion(1)}>
            下一题 <RightOutlined />
          </AntdButton>
        </div>
      )}
      <Drawer
        className="mobilePracticeToolsDrawer"
        title="筛选与设置"
        placement="bottom"
        height="78vh"
        open={isMobilePracticeToolsOpen}
        onClose={() => setIsMobilePracticeToolsOpen(false)}
      >
        <div className="mobilePracticeToolsQuickActions">
          <AntdButton
            type="primary"
            icon={<UnorderedListOutlined />}
            onClick={() => {
              setIsMobilePracticeToolsOpen(false);
              setIsQuestionSheetOpen(true);
            }}
          >
            展开答题卡
          </AntdButton>
        </div>
        <div className="mobilePracticeToolsSection priority">
          <div className="mobilePracticeToolsSectionHeader">
            <strong>{PRACTICE_SETTINGS_SECTION_TITLE}</strong>
          </div>
          <PracticeSettingsPanel
            practiceMode={practiceState.session.mode as PracticeMode}
            practiceRunMode={practiceState.runMode}
            practiceSettings={practiceSettings}
            currentRangeCount={displayTotalCount}
            isResettingPracticeProgress={isResettingPracticeProgress}
            onStartPractice={onStartPractice}
            onBatchSizeChange={updatePracticeBatchSize}
            onSettingChange={updatePracticeSetting}
            onResetPracticeProgress={resetPracticeProgress}
          />
        </div>
        <div className="mobilePracticeToolsSection">
          <div className="mobilePracticeToolsSectionHeader">
            <strong>{PRACTICE_FILTER_SECTION_TITLE} / {PRACTICE_JUMP_SECTION_TITLE}</strong>
          </div>
          <PracticeNavigationPanel
            activeChapterFilter={activeChapterFilter}
            activeDifficultyFilter={activeDifficultyFilter}
            activeStatusFilter={activeStatusFilter}
            activeTypeFilter={activeTypeFilter}
            answeredCount={answeredInCurrentGroupCount}
            answeredProgressPercent={answeredProgressPercent}
            chapterFilterOptions={chapterFilterOptions}
            currentIndex={currentIndex}
            currentDisplayPosition={currentDisplayPosition}
            currentQuestionNumber={displayQuestion.questionNumber}
            currentPositionPercent={currentPositionPercent}
            displayTotalCount={displayTotalCount}
            difficultyFilterOptions={difficultyFilterOptions}
            filteredQuestionNavigationItems={filteredQuestionNavigationItems}
            jumpGroupPosition={jumpGroupPosition}
            jumpQuestionNumber={jumpQuestionNumber}
            maxGroupPosition={displayTotalCount}
            questionSearchKeyword={questionSearchKeyword}
            typeFilterOptions={typeFilterOptions}
            onChapterFilterChange={(value) => {
              setActiveChapterFilter(value);
              setActiveTypeFilter(PRACTICE_FILTER_ALL_VALUE);
              setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
              setJumpQuestionNumber(null);
              setJumpGroupPosition(null);
            }}
            onDifficultyFilterChange={setActiveDifficultyFilter}
            onJumpGroupPosition={jumpToGroupPosition}
            onJumpGroupPositionChange={setJumpGroupPosition}
            onJumpQuestionNumberChange={setJumpQuestionNumber}
            onQuestionSearchKeywordChange={setQuestionSearchKeyword}
            onQuestionSelect={(index) => {
              goToQuestion(index);
              setIsMobilePracticeToolsOpen(false);
            }}
            onStatusFilterChange={setActiveStatusFilter}
            onTypeFilterChange={(value) => {
              setActiveTypeFilter(value);
              setActiveDifficultyFilter(PRACTICE_FILTER_ALL_VALUE);
            }}
            onJumpQuestionNumber={jumpToQuestionNumber}
            onOpenQuestionSheet={() => {
              setIsMobilePracticeToolsOpen(false);
              setIsQuestionSheetOpen(true);
            }}
          />
        </div>
      </Drawer>
      <Drawer
        className="mobileAnswerSheet"
        title="答案与解析"
        placement="bottom"
        height="54vh"
        open={isAnswerDrawerOpen}
        onClose={() => setIsAnswerDrawerOpen(false)}
        footer={(
          <div className="mobileAnswerSheetFooter">
            <AntdButton onClick={() => setIsAnswerDrawerOpen(false)}>关闭</AntdButton>
            <AntdButton type="primary" icon={<RightOutlined />} onClick={goToNextQuestionOrFinish}>
              {nextQuestionIndex === null ? '完成' : '下一题'}
            </AntdButton>
          </div>
        )}
      >
        <QuestionContextBar
          question={displayQuestion}
          currentDisplayPosition={currentDisplayPosition || currentIndex + 1}
          displayTotalCount={displayTotalCount || practiceState.questions.length}
          preview={questionContextPreview}
          timerLabel={timerLabel}
          countdownLabel={countdownLabel}
          isCountdownExpired={countdownRemainingSeconds === 0}
          compact
        />
        <QuestionAnswerPanel
          question={displayQuestion}
          showAnswer={shouldRevealAnswer || isAnswerDrawerOpen}
          showExplanation={shouldRevealExplanation || isAnswerDrawerOpen}
          emptyExplanationAction={(
            <AntdButton size="small" icon={<RobotOutlined />} onClick={() => void runAiTool('explain')}>
              {PRACTICE_AI_EXPLANATION_ACTION_LABEL}
            </AntdButton>
          )}
        />
      </Drawer>
      <Drawer
        className="mobileQuestionSheet"
        title="题号导航"
        placement="bottom"
        height="70vh"
        open={isQuestionSheetOpen}
        onClose={() => setIsQuestionSheetOpen(false)}
      >
        <QuestionContextBar
          question={displayQuestion}
          currentDisplayPosition={currentDisplayPosition || currentIndex + 1}
          displayTotalCount={displayTotalCount || practiceState.questions.length}
          preview={questionContextPreview}
          timerLabel={timerLabel}
          countdownLabel={countdownLabel}
          isCountdownExpired={countdownRemainingSeconds === 0}
          compact
        />
        {mobileQuestionSheetPageCount > 1 && (
          <div className="mobileQuestionSheetPager" aria-label="移动端题号导航分页">
            <AntdButton
              disabled={safeMobileQuestionSheetPageIndex === 0}
              onClick={() => setMobileQuestionSheetPageIndex((pageIndex) => clampQuestionSheetPageIndex(pageIndex - 1, displayTotalCount))}
            >
              上一段
            </AntdButton>
            <span>{mobileQuestionSheetPageStart + 1}-{mobileQuestionSheetPageEnd}/{displayTotalCount}</span>
            <AntdButton
              disabled={safeMobileQuestionSheetPageIndex >= mobileQuestionSheetPageCount - 1}
              onClick={() => setMobileQuestionSheetPageIndex((pageIndex) => clampQuestionSheetPageIndex(pageIndex + 1, displayTotalCount))}
            >
              下一段
            </AntdButton>
          </div>
        )}
        <div className="mobileQuestionSheetGrid" aria-label="移动端题号导航答题卡">
          {filteredQuestionNavigationItems.length === 0 && <span className="emptyText">当前筛选没有题目</span>}
          {mobileQuestionSheetPageItems.map((item, pageItemOffset) => {
            const itemPosition = mobileQuestionSheetPageStart + pageItemOffset;
            return (
              <AntdButton
                key={item.question.id}
                ref={item.index === currentIndex ? currentQuestionNumberButtonRef : undefined}
                className={getQuestionNavigationButtonClassName(item, currentIndex)}
                title={`本组第 ${itemPosition + 1} 题，题库题号 #${item.question.questionNumber}`}
                onClick={() => {
                  goToQuestion(item.index);
                  setIsQuestionSheetOpen(false);
                }}
              >
                {itemPosition + 1}
              </AntdButton>
            );
          })}
        </div>
      </Drawer>
    </section>
  );
}

function resetPracticeViewportScrollPosition(): void {
  const scrollOptions: ScrollToOptions = {
    top: PRACTICE_VIEWPORT_SCROLL_RESET_POSITION,
    left: PRACTICE_VIEWPORT_SCROLL_RESET_POSITION,
    behavior: 'auto',
  };
  window.scrollTo(scrollOptions);
  for (const selector of PRACTICE_SCROLL_CONTAINER_SELECTORS) {
    document.querySelector<HTMLElement>(selector)?.scrollTo(scrollOptions);
  }
}

function scrollElementIntoContainerView(element: HTMLElement, container: HTMLElement): void {
  const containerBounds = container.getBoundingClientRect();
  const elementBounds = element.getBoundingClientRect();
  const elementOffsetTop = elementBounds.top - containerBounds.top + container.scrollTop;
  const targetScrollTop = Math.max(
    PRACTICE_VIEWPORT_SCROLL_RESET_POSITION,
    elementOffsetTop - ((container.clientHeight - element.clientHeight) / QUESTION_NAVIGATION_SCROLL_CENTER_DIVISOR),
  );
  const visibleTop = container.scrollTop;
  const visibleBottom = visibleTop + container.clientHeight;
  const elementBottom = elementOffsetTop + element.clientHeight;

  if (elementOffsetTop >= visibleTop && elementBottom <= visibleBottom) {
    return;
  }

  container.scrollTo({
    top: targetScrollTop,
    left: PRACTICE_VIEWPORT_SCROLL_RESET_POSITION,
    behavior: 'auto',
  });
}

function AnswerResultPanel({
  isCorrect,
  isAutoAdvancing,
  onContinue,
  onRevealAnswer,
}: {
  isCorrect: boolean;
  isAutoAdvancing: boolean;
  onContinue: () => void;
  onRevealAnswer: () => void;
}) {
  return (
    <div className={isCorrect ? 'answerResultPanel correct' : 'answerResultPanel wrong'}>
      <div>
        <strong>{isCorrect ? '答对了' : '答错了'}</strong>
        <span>{isAutoAdvancing ? '短暂停留后自动进入下一题，也可以先看解析。' : '已保存本题结果，可查看解析或继续下一题。'}</span>
      </div>
      <div>
        <AntdButton icon={<BookOutlined />} onClick={onRevealAnswer}>
          查看解析
        </AntdButton>
        <AntdButton type="primary" icon={<RightOutlined />} onClick={onContinue}>
          继续下一题
        </AntdButton>
      </div>
    </div>
  );
}

function PracticeStatusNoticePanel({
  notice,
  onAction,
  onClose,
}: {
  notice: PracticeStatusNotice;
  onAction: (notice: PracticeStatusNotice) => void;
  onClose: () => void;
}) {
  return (
    <div className={`practiceStatusNotice ${notice.tone}`}>
      <div>
        <strong>{notice.title}</strong>
        <span>{notice.description}</span>
      </div>
      <div>
        {notice.action && notice.actionLabel && (
          <AntdButton size="small" type="primary" onClick={() => onAction(notice)}>
            {notice.actionLabel}
          </AntdButton>
        )}
        <AntdButton size="small" onClick={onClose}>
          我知道了
        </AntdButton>
      </div>
    </div>
  );
}

function MasteryActionGroup({
  value,
  onChange,
}: {
  value: StudyQuestion['state']['mastery'];
  onChange: (mastery: NonNullable<StudyQuestion['state']['mastery']>) => void | Promise<void>;
}) {
  const masteryOptions: Array<NonNullable<StudyQuestion['state']['mastery']>> = ['掌握', '模糊', '不会'];
  return (
    <div className="masteryActionGroup" aria-label="熟练度标记">
      {masteryOptions.map((mastery) => (
        <AntdButton
          key={mastery}
          type={value === mastery ? 'primary' : 'default'}
          onClick={() => void onChange(mastery)}
        >
          {mastery}
        </AntdButton>
      ))}
    </div>
  );
}

function MobilePracticeSummaryBar({
  answeredCount,
  currentDisplayPosition,
  currentPositionPercent,
  currentQuestionNumber,
  displayTotalCount,
  onOpenQuestionSheet,
  onOpenTools,
}: {
  answeredCount: number;
  currentDisplayPosition: number;
  currentPositionPercent: number;
  currentQuestionNumber: number;
  displayTotalCount: number;
  onOpenQuestionSheet: () => void;
  onOpenTools: () => void;
}) {
  return (
    <div className="mobilePracticeSummaryBar">
      <div className="mobilePracticeSummaryMain">
        <span>题号 #{currentQuestionNumber}</span>
        <strong>{currentDisplayPosition}/{displayTotalCount}</strong>
        <small>本组已答 {answeredCount}/{displayTotalCount}</small>
        <Progress percent={currentPositionPercent} showInfo={false} strokeColor="#16736f" />
      </div>
      <div className="mobilePracticeSummaryActions">
        <AntdButton icon={<SettingOutlined />} onClick={onOpenTools}>
          筛选/设置
        </AntdButton>
        <AntdButton icon={<UnorderedListOutlined />} onClick={onOpenQuestionSheet}>
          答题卡
        </AntdButton>
      </div>
    </div>
  );
}

function PracticeNavigationPanel({
  activeChapterFilter,
  activeDifficultyFilter,
  activeStatusFilter,
  activeTypeFilter,
  answeredCount,
  answeredProgressPercent,
  chapterFilterOptions,
  currentIndex,
  currentDisplayPosition,
  currentQuestionNumber,
  currentPositionPercent,
  displayTotalCount,
  difficultyFilterOptions,
  filteredQuestionNavigationItems,
  jumpGroupPosition,
  jumpQuestionNumber,
  maxGroupPosition,
  questionSearchKeyword,
  typeFilterOptions,
  onChapterFilterChange,
  onDifficultyFilterChange,
  onJumpGroupPosition,
  onJumpGroupPositionChange,
  onJumpQuestionNumber,
  onJumpQuestionNumberChange,
  onQuestionSearchKeywordChange,
  onQuestionSelect,
  onStatusFilterChange,
  onTypeFilterChange,
  onOpenQuestionSheet,
}: {
  activeChapterFilter: string;
  activeDifficultyFilter: string;
  activeStatusFilter: PracticeStatusFilter;
  activeTypeFilter: string;
  answeredCount: number;
  answeredProgressPercent: number;
  chapterFilterOptions: PracticeFilterOption[];
  currentIndex: number;
  currentDisplayPosition: number;
  currentQuestionNumber: number;
  currentPositionPercent: number;
  displayTotalCount: number;
  difficultyFilterOptions: PracticeFilterOption[];
  filteredQuestionNavigationItems: QuestionNavigationItem[];
  jumpGroupPosition: number | null;
  jumpQuestionNumber: number | null;
  maxGroupPosition: number;
  questionSearchKeyword: string;
  typeFilterOptions: PracticeFilterOption[];
  onChapterFilterChange: (value: string) => void;
  onDifficultyFilterChange: (value: string) => void;
  onJumpGroupPosition: () => void;
  onJumpGroupPositionChange: (value: number | null) => void;
  onJumpQuestionNumber: () => void;
  onJumpQuestionNumberChange: (value: number | null) => void;
  onQuestionSearchKeywordChange: (value: string) => void;
  onQuestionSelect: (index: number) => void;
  onStatusFilterChange: (value: PracticeStatusFilter) => void;
  onTypeFilterChange: (value: string) => void;
  onOpenQuestionSheet: () => void;
}) {
  const currentDesktopQuestionButtonRef = useRef<HTMLButtonElement | null>(null);
  const questionNumberCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!currentDesktopQuestionButtonRef.current || !questionNumberCardRef.current) {
      return;
    }
    scrollElementIntoContainerView(currentDesktopQuestionButtonRef.current, questionNumberCardRef.current);
  }, [currentIndex, filteredQuestionNavigationItems]);

  return (
    <div className="practiceNavigatorPanel">
      <div className="practiceProgressDashboard">
        <div>
          <span>当前位置</span>
          <strong>{currentDisplayPosition || 0}/{displayTotalCount}</strong>
          <small>题号 #{currentQuestionNumber}</small>
          <Progress percent={currentPositionPercent} showInfo={false} strokeColor="#16736f" />
        </div>
        <div>
          <span>本组已答</span>
          <strong>{answeredCount}/{displayTotalCount}</strong>
          <Progress percent={answeredProgressPercent} showInfo={false} strokeColor="#16a34a" />
        </div>
      </div>
      <div className="practiceNavigatorSection">
        <div className="practiceNavigatorSectionHeader">
          <strong>{PRACTICE_FILTER_SECTION_TITLE}</strong>
        </div>
        <div className="practiceFilterBar">
          <Select
            aria-label="章节筛选"
            className="practiceChapterSelect"
            optionFilterProp="label"
            options={chapterFilterOptions}
            showSearch
            value={activeChapterFilter}
            onChange={onChapterFilterChange}
          />
          <Select
            aria-label="题型筛选"
            options={typeFilterOptions}
            value={activeTypeFilter}
            onChange={onTypeFilterChange}
          />
          <Select
            aria-label="难度筛选"
            options={difficultyFilterOptions}
            value={activeDifficultyFilter}
            onChange={onDifficultyFilterChange}
          />
          <Select
            aria-label="答题状态筛选"
            options={PRACTICE_STATUS_FILTER_OPTIONS}
            value={activeStatusFilter}
            onChange={(value) => onStatusFilterChange(value as PracticeStatusFilter)}
          />
          <Input.Search
            className="practiceQuestionSearch"
            allowClear
            aria-label="搜索本组题目"
            placeholder="搜题号、题干、知识点"
            value={questionSearchKeyword}
            onChange={(event) => onQuestionSearchKeywordChange(event.target.value)}
            onSearch={onQuestionSearchKeywordChange}
          />
        </div>
      </div>
      <div className="practiceNavigatorSection">
        <div className="practiceNavigatorSectionHeader">
          <strong>{PRACTICE_JUMP_SECTION_TITLE}</strong>
        </div>
        <div className="practiceJumpGrid">
          <div className="practiceJumpControl">
            <span className="practiceJumpLabel">本组序号</span>
            <InputNumber
              controls={false}
              inputMode="numeric"
              min={1}
              max={Math.max(1, maxGroupPosition)}
              value={jumpGroupPosition}
              placeholder="1-N"
              onChange={(value) => onJumpGroupPositionChange(typeof value === 'number' ? value : null)}
              onPressEnter={onJumpGroupPosition}
            />
            <AntdButton icon={<SearchOutlined />} onClick={onJumpGroupPosition}>
              按序号
            </AntdButton>
            <small className="practiceJumpHint">
              {maxGroupPosition > 0 ? `当前筛选本组序号：1-${maxGroupPosition}` : '当前筛选没有本组序号'}
            </small>
          </div>
          <div className="practiceJumpControl">
            <span className="practiceJumpLabel">题库题号</span>
            <InputNumber
              controls={false}
              inputMode="numeric"
              min={1}
              changeOnBlur={false}
              value={jumpQuestionNumber}
              placeholder="#题号"
              onChange={(value) => onJumpQuestionNumberChange(typeof value === 'number' ? value : null)}
              onPressEnter={onJumpQuestionNumber}
            />
            <AntdButton icon={<SearchOutlined />} onClick={onJumpQuestionNumber}>
              按题号
            </AntdButton>
            <small className="practiceJumpHint">当前筛选题库题号：{createQuestionNumberRangeText(filteredQuestionNavigationItems)}</small>
          </div>
        </div>
      </div>
      <div className="questionNumberCard" ref={questionNumberCardRef} aria-label="题号导航答题卡">
        {filteredQuestionNavigationItems.length === 0 && <span className="emptyText">当前筛选没有题目</span>}
        {filteredQuestionNavigationItems.map((item, itemPosition) => (
          <AntdButton
            key={item.question.id}
            ref={item.index === currentIndex ? currentDesktopQuestionButtonRef : undefined}
            className={getQuestionNavigationButtonClassName(item, currentIndex)}
            title={`本组第 ${itemPosition + 1} 题，题库题号 #${item.question.questionNumber}`}
            onClick={() => onQuestionSelect(item.index)}
          >
            {itemPosition + 1}
          </AntdButton>
        ))}
      </div>
      <AntdButton className="mobileQuestionSheetButton" icon={<UnorderedListOutlined />} onClick={onOpenQuestionSheet}>
        展开答题卡
      </AntdButton>
    </div>
  );
}

function QuestionContextBar({
  question,
  currentDisplayPosition,
  displayTotalCount,
  preview,
  timerLabel,
  countdownLabel,
  isCountdownExpired,
  compact = false,
}: {
  question: StudyQuestion;
  currentDisplayPosition: number;
  displayTotalCount: number;
  preview: string;
  timerLabel: string;
  countdownLabel: string;
  isCountdownExpired: boolean;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'questionContextBar compact' : 'questionContextBar'}>
      <div>
        <strong>#{question.questionNumber}</strong>
        <span>{currentDisplayPosition}/{displayTotalCount}</span>
        <span>{question.type}</span>
        <span>{timerLabel}</span>
        <span className={isCountdownExpired ? 'questionCountdown expired' : 'questionCountdown'}>{countdownLabel}</span>
      </div>
      <p>{preview}</p>
    </div>
  );
}

function QuestionMetaStrip({ question }: { question: StudyQuestion }) {
  return (
    <div className="questionMetaStrip">
      <span>题号 #{question.questionNumber}</span>
      <span>{question.type}</span>
      <span>{question.chapter}</span>
      <span>难度 {question.difficulty || '未标注'}</span>
      {question.state.isFavorite && <span>已收藏</span>}
      {question.state.isImportant && <span>重点</span>}
    </div>
  );
}

function PracticeSettingsPanel({
  practiceMode,
  practiceRunMode,
  practiceSettings,
  currentRangeCount,
  isResettingPracticeProgress,
  onStartPractice,
  onBatchSizeChange,
  onSettingChange,
  onResetPracticeProgress,
}: {
  practiceMode: PracticeMode;
  practiceRunMode: PracticeRunMode;
  practiceSettings: PracticeSettings;
  currentRangeCount: number;
  isResettingPracticeProgress: boolean;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onBatchSizeChange: (batchSize: number | null) => void;
  onSettingChange: (settingKey: PracticeBooleanSettingKey, value: boolean) => void;
  onResetPracticeProgress: () => Promise<void>;
}) {
  const practiceLimitExtra = { limit: practiceSettings.batchSize };
  const modeIdentity = getPracticeModeIdentity(practiceMode, practiceRunMode);
  const shouldShowModeSwitch = shouldShowPracticeModeSwitch(practiceMode, practiceRunMode);
  const practiceBatchSizeHint = createPracticeBatchSizeHint(practiceMode, currentRangeCount, practiceSettings.batchSize);
  return (
    <div className="practiceSettingsPanel">
      {shouldShowModeSwitch ? (
        <div className="practiceModeSwitch">
          <AntdButton
            type={practiceMode === 'sequential' ? 'primary' : 'default'}
            icon={<CheckCircleOutlined />}
            onClick={() => onStartPractice('sequential', '顺序刷题', practiceLimitExtra)}
          >
            顺序刷题
          </AntdButton>
          <AntdButton
            type={practiceMode === 'random' ? 'primary' : 'default'}
            icon={<ReloadOutlined />}
            onClick={() => onStartPractice('random', '乱序刷题', practiceLimitExtra)}
          >
            乱序刷题
          </AntdButton>
          <AntdButton
            type={practiceRunMode === 'memorize' ? 'primary' : 'default'}
            icon={<BookOutlined />}
            onClick={() => onStartPractice('cramPack', '背题模式', { ...practiceLimitExtra, skipMastered: true }, 'memorize')}
          >
            背题模式
          </AntdButton>
        </div>
      ) : (
        <div className="practiceModeIdentity">
          <span>当前模式</span>
          <strong>{modeIdentity.title}</strong>
          <small>{modeIdentity.description}</small>
        </div>
      )}
      <div className="practiceSwitchGrid">
        <label>
          <span>每组题量</span>
          <InputNumber
            controls={false}
            inputMode="numeric"
            min={1}
            max={QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS}
            precision={0}
            value={practiceSettings.batchSize}
            onChange={onBatchSizeChange}
          />
        </label>
        <label>
          <span>答对自动下一题</span>
          <Switch
            checked={practiceSettings.autoAdvanceOnCorrect}
            onChange={(checked) => onSettingChange('autoAdvanceOnCorrect', checked)}
          />
        </label>
        <label>
          <span>答错显示答案解析</span>
          <Switch
            checked={practiceSettings.revealAnswerOnWrong}
            onChange={(checked) => onSettingChange('revealAnswerOnWrong', checked)}
          />
        </label>
      </div>
      <div className="practiceBatchSizePanel">
        <span>{practiceBatchSizeHint}</span>
        <div>
          {PRACTICE_BATCH_SIZE_PRESETS.map((batchSizePreset) => (
            <AntdButton
              key={batchSizePreset}
              size="small"
              type={practiceSettings.batchSize === batchSizePreset ? 'primary' : 'default'}
              onClick={() => onBatchSizeChange(batchSizePreset)}
            >
              {batchSizePreset} 题
            </AntdButton>
          ))}
        </div>
      </div>
      <div className="practiceDangerZone">
        <Popconfirm
          title={RESET_PRACTICE_PROGRESS_TITLE}
          description={RESET_PRACTICE_PROGRESS_DESCRIPTION}
          okText={RESET_PRACTICE_PROGRESS_CONFIRM_TEXT}
          cancelText="取消"
          onConfirm={onResetPracticeProgress}
        >
          <AntdButton danger type="text" size="small" loading={isResettingPracticeProgress} icon={<ClearOutlined />}>
            {RESET_PRACTICE_PROGRESS_TITLE}
          </AntdButton>
        </Popconfirm>
      </div>
    </div>
  );
}

function shouldShowPracticeModeSwitch(practiceMode: PracticeMode, practiceRunMode: PracticeRunMode): boolean {
  return practiceMode === 'sequential'
    || practiceMode === 'random'
    || practiceRunMode === 'memorize';
}

function createPracticeBatchSizeHint(practiceMode: PracticeMode, currentRangeCount: number, batchSize: number): string {
  const normalizedCurrentRangeCount = Math.max(0, currentRangeCount);
  const normalizedBatchSize = Math.max(1, batchSize);
  if (practiceMode === 'chapter' || practiceMode === 'knowledge') {
    return `当前范围 ${normalizedCurrentRangeCount} 题，本组题量 ${normalizedBatchSize} 题；完成后可进入下一组。`;
  }
  return `当前范围 ${normalizedCurrentRangeCount} 题，下一组按 ${normalizedBatchSize} 题创建；完成后可进入下一组。`;
}

function getPracticeModeIdentity(
  practiceMode: PracticeMode,
  practiceRunMode: PracticeRunMode,
): { title: string; description: string } {
  if (practiceRunMode === 'memorize') {
    return {
      title: '背题模式',
      description: '当前按记忆复盘推进，查看答案后标记熟练度。',
    };
  }

  if (practiceMode === 'wrong' || practiceMode === 'highFrequencyWrong') {
    return {
      title: '错题复习',
      description: '当前队列只处理错题范围，答对或标记掌握后会刷新待复习压力。',
    };
  }

  if (practiceMode === 'reviewDue' || practiceMode === 'reviewSoon') {
    return {
      title: '今日复习',
      description: '当前复习任务使用刷题组件承载，按记忆到期范围推进。',
    };
  }

  if (practiceMode === 'favorite') {
    return {
      title: '收藏题复习',
      description: '当前队列来自收藏题，可返回收藏列表管理范围。',
    };
  }

  if (practiceMode === 'unattempted') {
    return {
      title: '未做题练习',
      description: '当前队列优先推进题库覆盖率。',
    };
  }

  if (practiceMode === 'highFrequency') {
    return {
      title: '高频题训练',
      description: '当前队列集中处理高频标签题。',
    };
  }

  if (practiceMode === 'chapter' || practiceMode === 'knowledge') {
    return {
      title: '专项练习',
      description: '当前队列来自章节或知识点筛选。',
    };
  }

  return {
    title: '综合复习',
    description: '当前队列按复习、错题、高频和掌握状态综合生成。',
  };
}

function createPracticeFilterOptions(values: string[], allLabel: string): PracticeFilterOption[] {
  const valueCounts = values.reduce<Map<string, number>>((counts, value) => {
    if (!value) {
      return counts;
    }
    counts.set(value, (counts.get(value) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());

  return [
    { value: PRACTICE_FILTER_ALL_VALUE, label: allLabel },
    ...Array.from(valueCounts.entries()).map(([value, count]) => ({
      value,
      label: `${value} (${count})`,
    })),
  ];
}

function createPracticeRangeNotice(practiceState: PracticeState): PracticeStatusNotice {
  return createPracticeRangeNoticeFromItems(
    practiceState.title,
    practiceState.questions.map((question, index) => ({
      question,
      index,
      isAnswered: false,
      isWrong: question.state.wrongCount > 0,
    })),
    '当前未应用筛选',
  );
}

function createPracticeRangeNoticeFromItems(
  title: string,
  items: QuestionNavigationItem[],
  filterSummary: string,
): PracticeStatusNotice {
  const questionNumberRangeText = createQuestionNumberRangeText(items);
  return {
    tone: 'info',
    title: PRACTICE_RANGE_NOTICE_TITLE,
    description: `${title}，${filterSummary}；当前范围 ${items.length} 题；题号范围：${questionNumberRangeText}。`,
    source: 'range',
  };
}

function createQuestionNumberRangeText(items: QuestionNavigationItem[]): string {
  if (items.length === 0) {
    return '无可用题号';
  }
  const questionNumbers = items.map((item) => item.question.questionNumber);
  const minQuestionNumber = Math.min(...questionNumbers);
  const maxQuestionNumber = Math.max(...questionNumbers);
  if (minQuestionNumber === maxQuestionNumber) {
    return `#${minQuestionNumber}，共 1 题`;
  }
  return `#${minQuestionNumber}-#${maxQuestionNumber}，共 ${items.length} 题`;
}

function createFocusedQuestionPracticeTitle(questionNumber: number): string {
  return `${PRACTICE_JUMP_FOCUSED_GROUP_TITLE} #${questionNumber}`;
}

function createActiveFilterSummary(
  activeChapterFilter: string,
  activeTypeFilter: string,
  activeDifficultyFilter: string,
  activeStatusFilter: PracticeStatusFilter,
  questionSearchKeyword: string,
): string {
  const filterTexts = [
    activeChapterFilter === PRACTICE_FILTER_ALL_VALUE ? null : `章节 ${activeChapterFilter}`,
    activeTypeFilter === PRACTICE_FILTER_ALL_VALUE ? null : `题型 ${activeTypeFilter}`,
    activeDifficultyFilter === PRACTICE_FILTER_ALL_VALUE ? null : `难度 ${activeDifficultyFilter}`,
    activeStatusFilter === 'all' ? null : `状态 ${PRACTICE_STATUS_FILTER_LABELS[activeStatusFilter]}`,
    questionSearchKeyword.trim() ? `搜索 "${questionSearchKeyword.trim()}"` : null,
  ].filter((filterText): filterText is string => Boolean(filterText));
  return filterTexts.length > 0 ? `已应用筛选：${filterTexts.join('、')}` : '当前未应用筛选';
}

function getPracticeQuestionState(
  question: StudyQuestion,
  answeredQuestions: Record<number, StudyQuestion>,
  questionStateOverrides: Record<number, StudyQuestion['state']>,
) {
  return questionStateOverrides[question.id] ?? answeredQuestions[question.id]?.state ?? question.state;
}

function hasQuestionAnswerDetail(question: StudyQuestion | undefined): question is StudyQuestion {
  return Boolean(question?.referenceAnswer);
}

function compareQuestionNavigationItems(left: QuestionNavigationItem, right: QuestionNavigationItem): number {
  return left.question.questionNumber - right.question.questionNumber || left.index - right.index;
}

function isQuestionVisibleByPracticeFilters(
  item: QuestionNavigationItem,
  activeChapterFilter: string,
  activeTypeFilter: string,
  activeDifficultyFilter: string,
  activeStatusFilter: PracticeStatusFilter,
  questionSearchKeyword: string,
) {
  if (activeChapterFilter !== PRACTICE_FILTER_ALL_VALUE && item.question.chapter !== activeChapterFilter) {
    return false;
  }
  if (activeTypeFilter !== PRACTICE_FILTER_ALL_VALUE && item.question.type !== activeTypeFilter) {
    return false;
  }
  if (activeDifficultyFilter !== PRACTICE_FILTER_ALL_VALUE && item.question.difficulty !== activeDifficultyFilter) {
    return false;
  }
  let isVisibleByStatus = true;
  if (activeStatusFilter === 'unanswered') {
    isVisibleByStatus = !item.isAnswered;
  }
  if (activeStatusFilter === 'answered') {
    isVisibleByStatus = item.isAnswered;
  }
  if (activeStatusFilter === 'wrong') {
    isVisibleByStatus = item.isWrong;
  }
  if (activeStatusFilter === 'favorite') {
    isVisibleByStatus = item.question.state.isFavorite;
  }
  return isVisibleByStatus && isQuestionMatchedBySearchKeyword(item.question, questionSearchKeyword);
}

function isQuestionMatchedBySearchKeyword(question: StudyQuestion, keyword: string): boolean {
  const normalizedKeyword = normalizeQuestionSearchText(keyword);
  if (!normalizedKeyword) {
    return true;
  }

  const searchableText = [
    String(question.questionNumber),
    question.type,
    question.chapter,
    question.knowledgePoint,
    question.difficulty,
    question.source,
    question.question,
    stripHtml(question.questionHtml),
    ...question.tags,
    ...question.options.flatMap((option) => [option.key, option.text, stripHtml(option.html)]),
  ].map(normalizeQuestionSearchText).join(' ');

  return searchableText.includes(normalizedKeyword);
}

function normalizeQuestionSearchText(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function getQuestionSheetPageCount(itemCount: number): number {
  return Math.max(1, Math.ceil(itemCount / MOBILE_QUESTION_SHEET_PAGE_SIZE));
}

function clampQuestionSheetPageIndex(value: number, itemCount: number): number {
  const maxPageIndex = getQuestionSheetPageCount(itemCount) - 1;
  return Math.min(maxPageIndex, Math.max(0, Math.trunc(value)));
}

function isAutoSubmitQuestion(question: StudyQuestion): boolean {
  return question.type === '单选' || question.type === '判断';
}

function createQuestionContextPreview(question: StudyQuestion): string {
  const plainQuestionText = stripHtml(question.questionHtml || question.question);
  if (plainQuestionText.length <= QUESTION_CONTEXT_PREVIEW_LIMIT) {
    return plainQuestionText;
  }
  return `${plainQuestionText.slice(0, QUESTION_CONTEXT_PREVIEW_LIMIT)}...`;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&amp;/giu, '&')
    .replace(/\s+/gu, ' ')
    .trim();
}

function isTouchFromInteractiveElement(target: EventTarget): boolean {
  return target instanceof HTMLElement
    && Boolean(target.closest('button, a, input, textarea, select, label, [role="button"], .ant-collapse, .ant-radio-wrapper, .ant-checkbox-wrapper'));
}

function getQuestionNavigationButtonClassName(item: QuestionNavigationItem, currentIndex: number) {
  const classNames = ['questionNumberButton'];
  if (item.index === currentIndex) {
    classNames.push('current');
  }
  if (item.isAnswered) {
    classNames.push('answered');
  }
  if (item.isWrong) {
    classNames.push('wrong');
  }
  if (item.question.state.isFavorite) {
    classNames.push('favorite');
  }
  return classNames.join(' ');
}

function loadPracticeSettings(): PracticeSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_PRACTICE_SETTINGS;
  }
  try {
    const rawSettings = window.localStorage.getItem(PRACTICE_SETTINGS_STORAGE_KEY);
    if (!rawSettings) {
      return DEFAULT_PRACTICE_SETTINGS;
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
    return DEFAULT_PRACTICE_SETTINGS;
  }
}

function savePracticeSettings(practiceSettings: PracticeSettings): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(PRACTICE_SETTINGS_STORAGE_KEY, JSON.stringify({
    ...practiceSettings,
    version: PRACTICE_SETTINGS_VERSION,
  }));
}

function normalizePracticeBatchSize(value: unknown): number {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) {
    return DEFAULT_PRACTICE_SETTINGS.batchSize;
  }
  return Math.min(QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS, Math.max(1, Math.trunc(numericValue)));
}
