
import { type CSSProperties, type ReactNode, type RefObject, type TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  FlagOutlined,
  FormOutlined,
  LeftOutlined,
  MessageOutlined,
  QuestionCircleOutlined,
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
  Modal,
  Popconfirm,
  Progress,
  Select,
  Slider,
  Spin,
  Switch,
  Tabs,
  Tooltip,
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
  NEXT_QUESTION_SHORTCUT_KEYS,
  PREVIOUS_QUESTION_SHORTCUT_KEYS,
  SPEED_ANSWER_KEYS,
} from '../appConstants';
import { QUESTION_BANK_CONSTANTS } from '../constants';
import { EmptyPanel } from '../components/EmptyPanel';
import { AiResult } from '../components/AiResult';
import { IconButton } from '../components/IconButton';
import { PageHeader } from '../components/PageHeader';
import { ProgressPill } from '../components/ProgressPill';
import { QuestionAnswerPanel, QuestionViewer } from '../components/QuestionViewer';
import { Segmented } from '../components/Segmented';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { useWindowEvent } from '../hooks/useWindowEvent';
import { usePrefersReducedMotion } from '../motion';
import { useIsMobile } from '../responsive';
import type { AiSimilarQuestionDraft, MemorizeDisplayMode, PracticeMode, PracticeRunMode, PracticeState } from '../types';
import {
  formatSimilarQuestionDraft,
  getMasteryLevel,
  getNormalizedKeyboardKey,
  formatDuration,
  cancelSpeech,
  createMemorizeQuestionSpeechText,
  createQuestionExplanationSpeechText,
  createQuestionSpeechText,
  hasSelectedAnswer,
  isKeyboardEventFromAnswerChoiceControl,
  isKeyboardEventFromTextInput,
  resolveQuestionReferenceAnswer,
  speakText,
} from '../utils/questionHelpers';
import { scheduleQuestionImagePrefetch } from '../utils/imagePreloader';
import {
  createMemorizeDefaultSelectedAnswers,
  createPracticeFilterOptions,
  createPracticeGroupAnswerItems,
  createPracticeProgressResetRestartExtra,
  createPracticeTypeFilterSummary,
  createQuestionAnswerPanelDefaultActiveKeys,
  createQuestionNavigationItems,
  createSpecificPracticeFilterOptions,
  createWrongAnswerAutoRevealState,
  getCorrectAnswerAutoAdvanceDelayMs,
  getPracticeQuestionTypeAccentClassName,
  hasQuestionAnswerDetail,
  isQuestionTypeVisibleByPracticeTypeFilters,
  normalizePracticeTypeFilterValues,
  PRACTICE_FILTER_ALL_VALUE,
  resolvePracticeAnswerPresentation,
  shouldAutoSubmitAnswerSelection,
  shouldHandleQuestionNavigationShortcut,
  shouldRevealCurrentPracticeAnswer,
  shouldRevealPracticeOptions,
  shouldRenderPracticeStatusNotice,
  type PracticeFilterOption,
  type PracticeGroupAnswerItem,
  type PracticeQuestionNavigationItem,
} from '../utils/practiceFlow';
import {
  loadPracticeSettings,
  normalizePracticeBatchSize,
  savePracticeSettings,
  type PracticeSettings,
} from '../utils/practiceSettings';

type InteractionType = 'notes' | 'feedback' | 'comments';
export type AiToolType = 'explain' | 'similar' | 'summary' | 'memory';
type PracticeStatusFilter = 'all' | 'unanswered' | 'answered' | 'wrong' | 'favorite';
type PracticeBooleanSettingKey = {
  [SettingKey in keyof PracticeSettings]: PracticeSettings[SettingKey] extends boolean ? SettingKey : never;
}[keyof PracticeSettings];
type PracticeSpeechNumberSettingKey = 'speechRate' | 'speechPitch' | 'speechVolume';
type QuestionNavigationItem = PracticeQuestionNavigationItem;
type SpeechVoiceOption = {
  value: string;
  label: string;
};
type SubmitAnswerOptions = {
  advanceAfterSubmit?: boolean;
  answers?: string[];
};
type GoToQuestionOptions = {
  keepScheduledAutoAdvance?: boolean;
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
const AI_TOOL_RESULT_TITLES: Record<AiToolType, string> = {
  explain: 'AI 补充讲解',
  similar: '类似题',
  summary: '章节总结',
  memory: '记忆辅助',
};
const AI_TOOL_NOTIFICATION_TITLES: Record<AiToolType, string> = {
  explain: 'AI 补充讲解已生成',
  similar: '类似题已生成',
  summary: '章节总结已生成',
  memory: '记忆内容已生成',
};
const PRACTICE_FORMAL_EXPLANATION_LABEL = '正式解析';
const PRACTICE_AI_EXPLANATION_ACTION_LABEL = 'AI 补充讲解';
const PRACTICE_AI_CONTENT_DISCLAIMER = 'AI 生成内容仅用于辅助理解，不写回题库、不覆盖正式解析';
const WRONG_BASIC_MASTERED_CORRECT_STREAK = 2;
const WRONG_MASTERED_CORRECT_STREAK = 3;
const WRONG_HIGH_RISK_THRESHOLD = 3;
const PRACTICE_BATCH_SIZE_PRESETS = [10, 20, 50] as const;
const WRONG_QUEUE_REFRESH_MODES = new Set<PracticeMode>(['wrong', 'highFrequencyWrong', 'reviewDue', 'reviewSoon']);
const RESET_PRACTICE_PROGRESS_TITLE = '清空练习进度';
const RESET_PRACTICE_PROGRESS_DESCRIPTION = '此操作会清空所有日常练习进度并刷新当前题组，不能从页面撤销；不删除收藏、错题原因或模拟考试记录。';
const RESET_PRACTICE_PROGRESS_CONFIRM_TEXT = '清空';
const RESET_PRACTICE_PROGRESS_SUCCESS_MESSAGE = '练习进度已清空，当前题组已刷新';
const RESET_PRACTICE_PROGRESS_ERROR_MESSAGE = '清空练习进度失败';
const BACKGROUND_STATS_REFRESH_FAILURE_MESSAGE_KEY = 'practice-background-stats-refresh-failed';
const BACKGROUND_STATS_REFRESH_FAILURE_MESSAGE_DURATION_SECONDS = 5;
const PRACTICE_FILTER_SECTION_TITLE = '筛选';
const PRACTICE_JUMP_SECTION_TITLE = '跳题';
const PRACTICE_SETTINGS_SECTION_TITLE = '设置';
const ASSIST_PANEL_KEY = 'assist';
const NAVIGATOR_ADVANCED_PANEL_KEY = 'navigatorAdvanced';
const PRACTICE_QUESTION_CARD_TITLE = '答题卡';
const PRACTICE_NAVIGATOR_ADVANCED_TITLE = '筛选与跳题';
const DEFAULT_MEMORIZE_DISPLAY_MODE: MemorizeDisplayMode = 'questionFirst';
const MEMORIZE_ANSWER_DETAIL_INTEGRITY_ERROR_MESSAGE = '答案详情未通过完整审计校验';
const QUESTION_STATE_UPDATED_MESSAGE = '题目状态已更新';
const PRACTICE_JUMP_START_QUESTION_GROUP_LABEL = '直接跳到';
const PRACTICE_JUMP_FOCUSED_GROUP_TITLE = '题号专项';
const WRONG_QUEUE_MASTERED_REFRESH_MESSAGE = '已标记掌握，当前错题队列已刷新';
const WRONG_QUEUE_ANSWER_REFRESH_MESSAGE = '已答对并移出当前错题队列，队列已刷新';
const GROUP_ANSWER_OVERVIEW_TITLE = '本组答案速览';
const GROUP_ANSWER_OVERVIEW_BUTTON_LABEL = '本组答案速览';
const GROUP_ANSWER_LOADING_LABEL = '加载中';
const GROUP_ANSWER_UNANSWERED_LABEL = '未答';
const GROUP_ANSWER_CORRECT_LABEL = '已答对';
const GROUP_ANSWER_WRONG_LABEL = '已答错';
const GROUP_ANSWER_DETAIL_LOAD_ERROR_MESSAGE = '加载整组答案失败';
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
const QUESTION_IMAGE_PREFETCH_LOOKAHEAD = 2;
const QUESTION_IMAGE_PREFETCH_LOOKBEHIND = 1;
const QUESTION_IMAGE_PREFETCH_MAX_IMAGES_PER_QUESTION = 8;
const QUESTION_IMAGE_PREFETCH_MAX_TOTAL_IMAGES = 12;
const QUESTION_SWIPE_MIN_DISTANCE_PX = 72;
const QUESTION_SWIPE_MAX_VERTICAL_DISTANCE_PX = 96;
const QUESTION_SWIPE_DIRECTION_RATIO = 1.35;
const MOBILE_ACTION_VISIBILITY_BOTTOM_GUTTER_PX = 84;
const MOBILE_QUESTION_BAR_ACTIVATION_OFFSET_PX = 72;
const MOBILE_ANSWER_SHEET_HEIGHT = '86vh';
const MOBILE_QUESTION_SHEET_PAGE_SIZE = 120;
const QUESTION_NUMBER_INPUT_MAX = QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS;
const PRACTICE_VIEWPORT_SCROLL_RESET_POSITION = 0;
const PRACTICE_TYPE_FILTER_SIGNATURE_SEPARATOR = ',';
const DESKTOP_PRACTICE_SCROLL_CONTAINER_SELECTOR = '.proAppShell .ant-pro-layout-content';
const MOBILE_PRACTICE_SCROLL_CONTAINER_SELECTOR = '.mobileAppContent';
const PRACTICE_SCROLL_CONTAINER_SELECTORS = [
  DESKTOP_PRACTICE_SCROLL_CONTAINER_SELECTOR,
  MOBILE_PRACTICE_SCROLL_CONTAINER_SELECTOR,
] as const;
const QUESTION_NAVIGATION_SCROLL_CENTER_DIVISOR = 2;
const PRACTICE_KEYBOARD_EVENT_OPTIONS: AddEventListenerOptions = { capture: true };
const GROUP_ANSWER_OVERVIEW_SCROLL_OPTIONS: ScrollIntoViewOptions = {
  block: 'start',
  inline: 'nearest',
  behavior: 'smooth',
};
const EXPLANATION_SMOOTH_SCROLL_OPTIONS: ScrollIntoViewOptions = {
  block: 'start',
  inline: 'nearest',
  behavior: 'smooth',
};
const EXPLANATION_REDUCED_MOTION_SCROLL_OPTIONS: ScrollIntoViewOptions = {
  block: 'start',
  inline: 'nearest',
  behavior: 'auto',
};
const EXPLANATION_FOCUS_OPTIONS: FocusOptions = { preventScroll: true };
const AUTO_ADVANCE_REVIEW_NOTICE_DISMISS_DELAY_MS = 5000;
const ANSWER_STATUS_NOTICE_DISMISS_DELAY_MS = 5000;
const AUTO_READ_QUESTION_DELAY_MS = 180;
const DEFAULT_SPEECH_VOICE_VALUE = '';
const PRACTICE_SETTINGS_MODAL_WIDTH = 680;
const SPEECH_SETTINGS_MODAL_WIDTH = 560;
const SPEECH_RATE_MIN = 0.5;
const SPEECH_RATE_MAX = 2;
const SPEECH_RATE_STEP = 0.05;
const SPEECH_PITCH_MIN = 0;
const SPEECH_PITCH_MAX = 2;
const SPEECH_PITCH_STEP = 0.05;
const SPEECH_VOLUME_MIN = 0;
const SPEECH_VOLUME_MAX = 1;
const SPEECH_VOLUME_STEP = 0.05;
const SPEECH_SLIDER_PERCENT_MULTIPLIER = 100;
const UNSUPPORTED_SPEECH_MESSAGE = '当前浏览器不支持语音朗读';
const PRACTICE_VICTORY_SOUND_FREQUENCIES = [523.25, 659.25, 783.99] as const;
const PRACTICE_VICTORY_SOUND_NOTE_DURATION_SECONDS = 0.08;
const PRACTICE_VICTORY_SOUND_NOTE_GAP_SECONDS = 0.075;
const PRACTICE_VICTORY_SOUND_VOLUME = 0.08;
const PRACTICE_CELEBRATION_PIECE_COUNT = 24;

export function createPracticeAiPresentation(tool: AiToolType) {
  return {
    formalExplanationLabel: PRACTICE_FORMAL_EXPLANATION_LABEL,
    actionLabel: tool === 'explain' ? PRACTICE_AI_EXPLANATION_ACTION_LABEL : AI_TOOL_RESULT_TITLES[tool],
    resultTitle: AI_TOOL_RESULT_TITLES[tool],
    disclaimer: PRACTICE_AI_CONTENT_DISCLAIMER,
    writesBackToQuestionBank: false as const,
  };
}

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
  const prefersReducedMotion = usePrefersReducedMotion();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeChapterFilter, setActiveChapterFilter] = useState(PRACTICE_FILTER_ALL_VALUE);
  const [activeTypeFilters, setActiveTypeFilters] = useState<string[]>([]);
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
  const [memorizeDisplayMode, setMemorizeDisplayMode] = useState<MemorizeDisplayMode>(DEFAULT_MEMORIZE_DISPLAY_MODE);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [isExplanationRevealed, setIsExplanationRevealed] = useState(false);
  const [areOptionsRevealed, setAreOptionsRevealed] = useState(false);
  const [interactionText, setInteractionText] = useState('');
  const [interactionType, setInteractionType] = useState<InteractionType>('notes');
  const [interactions, setInteractions] = useState<QuestionInteractions | null>(null);
  const [interactionCache, setInteractionCache] = useState<Record<number, QuestionInteractions>>({});
  const [questionDetailCache, setQuestionDetailCache] = useState<Record<number, StudyQuestion>>({});
  const [aiContent, setAiContent] = useState('');
  const [activeAiTool, setActiveAiTool] = useState<AiToolType>('explain');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isAssistPanelOpen, setIsAssistPanelOpen] = useState(false);
  const [isAnswerDrawerOpen, setIsAnswerDrawerOpen] = useState(false);
  const [isQuestionSheetOpen, setIsQuestionSheetOpen] = useState(false);
  const [isMobilePracticeToolsOpen, setIsMobilePracticeToolsOpen] = useState(false);
  const [answerResults, setAnswerResults] = useState<Record<number, { isCorrect: boolean }>>({});
  const [pendingAutoAdvanceQuestionId, setPendingAutoAdvanceQuestionId] = useState<number | null>(null);
  const [lastAutoAdvanceReviewEntry, setLastAutoAdvanceReviewEntry] = useState<AutoAdvanceReviewEntry | null>(null);
  const [practiceStatusNotice, setPracticeStatusNotice] = useState<PracticeStatusNotice | null>(null);
  const [practiceSettings, setPracticeSettings] = useState<PracticeSettings>(loadPracticeSettings);
  const [isSpeechSupported, setIsSpeechSupported] = useState(() => isBrowserSpeechSupported());
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isAnswerSubmitting, setIsAnswerSubmitting] = useState(false);
  const [isResettingPracticeProgress, setIsResettingPracticeProgress] = useState(false);
  const [isRefreshingPracticeQueue, setIsRefreshingPracticeQueue] = useState(false);
  const [isGroupAnswerOverviewLoading, setIsGroupAnswerOverviewLoading] = useState(false);
  const [answerDetailLoadingQuestionId, setAnswerDetailLoadingQuestionId] = useState<number | null>(null);
  const [shouldShowMobileQuestionBar, setShouldShowMobileQuestionBar] = useState(false);
  const [mobileQuestionSheetPageIndex, setMobileQuestionSheetPageIndex] = useState(0);
  const [currentQuestionElapsedSeconds, setCurrentQuestionElapsedSeconds] = useState(0);
  const [practiceCelebrationKey, setPracticeCelebrationKey] = useState(0);
  const interactionRequestIdsRef = useRef<Set<number>>(new Set());
  const questionDetailRequestsRef = useRef<Map<number, Promise<StudyQuestion>>>(new Map());
  const memorizeDetailAutoLoadKeysRef = useRef<Set<string>>(new Set());
  const answerSubmitLockRef = useRef(false);
  const answerRevealRequestQuestionIdRef = useRef<number | null>(null);
  const autoAdvanceTimerIdRef = useRef<number | null>(null);
  const initialQuestionPositionedSessionIdRef = useRef<number | null>(null);
  const activeFilterSignatureRef = useRef('');
  const questionSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const currentQuestionNumberButtonRef = useRef<HTMLButtonElement | null>(null);
  const primaryQuestionActionsRef = useRef<HTMLDivElement | null>(null);
  const practiceQuestionColumnRef = useRef<HTMLDivElement | null>(null);
  const groupAnswerOverviewRef = useRef<HTMLDivElement | null>(null);
  const assistPanelRef = useRef<HTMLDivElement | null>(null);
  const desktopExplanationFocusTargetRef = useRef<HTMLDivElement | null>(null);
  const scheduleMobileQuestionBarVisibilityUpdateRef = useRef<(() => void) | null>(null);
  const currentQuestion = practiceState.questions[currentIndex];
  const answeredQuestion = currentQuestion ? answeredQuestions[currentQuestion.id] : null;
  const isMemorizeMode = practiceState.runMode === 'memorize';
  const isSpeedMode = practiceState.runMode === 'speed';
  const hasSubmittedAnswer = Boolean(answeredQuestion);
  const hasRevealedCurrentAnswer = isAnswerRevealed || isExplanationRevealed;
  const isQuestionTimerActive = Boolean(currentQuestion && !hasSubmittedAnswer && !hasRevealedCurrentAnswer && !isAnswerSubmitting);
  const speechPlaybackOptions = useMemo(() => ({
    rate: practiceSettings.speechRate,
    pitch: practiceSettings.speechPitch,
    volume: practiceSettings.speechVolume,
    voiceURI: practiceSettings.speechVoiceURI,
  }), [
    practiceSettings.speechPitch,
    practiceSettings.speechRate,
    practiceSettings.speechVoiceURI,
    practiceSettings.speechVolume,
  ]);
  const speechPlaybackOptionsRef = useRef(speechPlaybackOptions);

  useEffect(() => {
    setCurrentIndex(0);
    setActiveChapterFilter(PRACTICE_FILTER_ALL_VALUE);
    setActiveTypeFilters([]);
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
    setIsGroupAnswerOverviewLoading(false);
    setIsAnswerDrawerOpen(false);
    setIsMobilePracticeToolsOpen(false);
    setAnswerDetailLoadingQuestionId(null);
    setCurrentQuestionElapsedSeconds(0);
    setPracticeCelebrationKey(0);
    memorizeDetailAutoLoadKeysRef.current.clear();
    initialQuestionPositionedSessionIdRef.current = null;
    activeFilterSignatureRef.current = '';
    setPracticeStatusNotice(null);
    setMemorizeDisplayMode(DEFAULT_MEMORIZE_DISPLAY_MODE);
    resetStudyModeRevealState();
    clearScheduledAutoAdvance();
  }, [practiceState.runMode, practiceState.session.id]);

  useEffect(() => {
    const animationFrameId = window.requestAnimationFrame(resetPracticeViewportScrollPosition);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [practiceState.session.id]);

  useEffect(() => {
    if (!isMobile) {
      setIsAnswerDrawerOpen(false);
    }
  }, [isMobile]);

  useEffect(() => {
    savePracticeSettings(practiceSettings);
  }, [practiceSettings]);

  useEffect(() => {
    speechPlaybackOptionsRef.current = speechPlaybackOptions;
  }, [speechPlaybackOptions]);

  useEffect(() => {
    if (!isBrowserSpeechSupported()) {
      setIsSpeechSupported(false);
      return;
    }

    setIsSpeechSupported(true);
    const speechSynthesis = window.speechSynthesis;
    const updateSpeechVoices = () => {
      setSpeechVoices(speechSynthesis.getVoices());
    };
    updateSpeechVoices();
    const previousVoicesChangedHandler = speechSynthesis.onvoiceschanged;
    speechSynthesis.onvoiceschanged = updateSpeechVoices;
    return () => {
      if (speechSynthesis.onvoiceschanged === updateSpeechVoices) {
        speechSynthesis.onvoiceschanged = previousVoicesChangedHandler;
      }
    };
  }, []);

  useEffect(() => {
    if (!currentQuestion || !practiceSettings.autoReadQuestion || !isSpeechSupported) {
      return;
    }

    const autoReadTimerId = window.setTimeout(() => {
      readQuestionAloud(currentQuestion, { notifyUnsupported: false });
    }, AUTO_READ_QUESTION_DELAY_MS);
    return () => {
      window.clearTimeout(autoReadTimerId);
      cancelSpeech();
    };
  }, [currentQuestion?.id, isMemorizeMode, isSpeechSupported, practiceSettings.autoReadQuestion, practiceState.session.id]);

  useEffect(() => () => cancelSpeech(), []);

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
    if (!lastAutoAdvanceReviewEntry) {
      return;
    }

    const noticeQuestionId = lastAutoAdvanceReviewEntry.questionId;
    const autoAdvanceReviewNoticeTimerId = window.setTimeout(() => {
      setLastAutoAdvanceReviewEntry((currentEntry) => (
        currentEntry?.questionId === noticeQuestionId ? null : currentEntry
      ));
    }, AUTO_ADVANCE_REVIEW_NOTICE_DISMISS_DELAY_MS);

    return () => {
      window.clearTimeout(autoAdvanceReviewNoticeTimerId);
    };
  }, [lastAutoAdvanceReviewEntry]);

  useEffect(() => {
    if (!practiceStatusNotice || practiceStatusNotice.source !== 'answer') {
      return;
    }

    const noticeQuestionId = practiceStatusNotice.questionId;
    const answerStatusNoticeTimerId = window.setTimeout(() => {
      setPracticeStatusNotice((currentNotice) => (
        currentNotice?.source === 'answer' && currentNotice.questionId === noticeQuestionId ? null : currentNotice
      ));
    }, ANSWER_STATUS_NOTICE_DISMISS_DELAY_MS);

    return () => {
      window.clearTimeout(answerStatusNoticeTimerId);
    };
  }, [practiceStatusNotice]);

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

  useEffect(() => {
    if (!isMemorizeMode || !currentQuestion) {
      return;
    }
    const cachedQuestionDetail = questionDetailCache[currentQuestion.id] ?? answeredQuestions[currentQuestion.id];
    if (hasQuestionAnswerDetail(cachedQuestionDetail)) {
      return;
    }
    const detailAutoLoadKey = `${practiceState.session.id}:${currentQuestion.id}`;
    if (memorizeDetailAutoLoadKeysRef.current.has(detailAutoLoadKey)) {
      return;
    }

    const targetQuestion = currentQuestion;
    let shouldReportRequestError = true;
    memorizeDetailAutoLoadKeysRef.current.add(detailAutoLoadKey);
    setAnswerDetailLoadingQuestionId(targetQuestion.id);
    void ensureQuestionDetail(targetQuestion)
      .then((questionDetail) => {
        if (!hasQuestionAnswerDetail(questionDetail)) {
          throw new Error(MEMORIZE_ANSWER_DETAIL_INTEGRITY_ERROR_MESSAGE);
        }
      })
      .catch((error) => {
        if (!shouldReportRequestError) {
          return;
        }
        const errorMessage = error instanceof Error ? error.message : '加载答案失败';
        message.error(errorMessage);
        onError(errorMessage);
      })
      .finally(() => {
        setAnswerDetailLoadingQuestionId((currentQuestionId) => (
          currentQuestionId === targetQuestion.id ? null : currentQuestionId
        ));
      });

    return () => {
      shouldReportRequestError = false;
    };
  }, [
    answeredQuestions,
    currentQuestion?.id,
    isMemorizeMode,
    practiceState.session.id,
    questionDetailCache,
  ]);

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
    const isNextQuestionShortcut = NEXT_QUESTION_SHORTCUT_KEYS.includes(normalizedKey as (typeof NEXT_QUESTION_SHORTCUT_KEYS)[number]);
    const isPreviousQuestionShortcut = PREVIOUS_QUESTION_SHORTCUT_KEYS.includes(normalizedKey as (typeof PREVIOUS_QUESTION_SHORTCUT_KEYS)[number]);
    const isPracticeShortcut = isNextQuestionShortcut
      || isPreviousQuestionShortcut
      || normalizedKey === ANSWER_SUBMIT_SHORTCUT_KEY
      || SPEED_ANSWER_KEYS.includes(normalizedKey as (typeof SPEED_ANSWER_KEYS)[number]);

    if (!isPracticeShortcut) {
      return;
    }

    if (
      (isNextQuestionShortcut || isPreviousQuestionShortcut)
      && !shouldHandleQuestionNavigationShortcut({
        hasCurrentAnswerSelection: hasSelectedAnswer(currentQuestion, selectedAnswers),
        isFromAnswerChoiceControl: isKeyboardEventFromAnswerChoiceControl(event),
      })
    ) {
      return;
    }

    if (isNextQuestionShortcut) {
      event.preventDefault();
      void goToAdjacentQuestion(1);
      return;
    }
    if (isPreviousQuestionShortcut) {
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

  useWindowEvent('keydown', handlePracticeKeyDown, Boolean(currentQuestion), PRACTICE_KEYBOARD_EVENT_OPTIONS);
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

  function goToQuestion(targetIndex: number, options: GoToQuestionOptions = {}) {
    if (!options.keepScheduledAutoAdvance) {
      clearScheduledAutoAdvance();
    }
    cancelSpeech();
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
    clearScheduledAutoAdvance();
    const reviewEntry: AutoAdvanceReviewEntry = {
      index: currentIndex,
      questionId: answeredQuestionForReview.id,
      questionNumber: answeredQuestionForReview.questionNumber,
    };
    const autoAdvanceDelayMs = getCorrectAnswerAutoAdvanceDelayMs();
    if (autoAdvanceDelayMs <= 0) {
      setPendingAutoAdvanceQuestionId(null);
      setLastAutoAdvanceReviewEntry(reviewEntry);
      message.success('答对了');
      goToQuestion(nextQuestionIndex);
      return;
    }
    setPendingAutoAdvanceQuestionId(answeredQuestionForReview.id);
    message.success('答对了');
    autoAdvanceTimerIdRef.current = window.setTimeout(() => {
      autoAdvanceTimerIdRef.current = null;
      setPendingAutoAdvanceQuestionId(null);
      setLastAutoAdvanceReviewEntry(reviewEntry);
      goToQuestion(nextQuestionIndex, { keepScheduledAutoAdvance: true });
    }, autoAdvanceDelayMs);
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
    if (isMobile) {
      setIsAnswerDrawerOpen(true);
      return;
    }
    focusDesktopExplanation();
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

  function updateSpeechNumberSetting(settingKey: PracticeSpeechNumberSettingKey, value: number) {
    setPracticeSettings((currentSettings) => ({
      ...currentSettings,
      [settingKey]: value,
    }));
  }

  function updateSpeechVoice(voiceURI: string) {
    setPracticeSettings((currentSettings) => ({
      ...currentSettings,
      speechVoiceURI: voiceURI || null,
    }));
  }

  function readQuestionAloud(question: StudyQuestion, options: { notifyUnsupported?: boolean } = {}) {
    playSpeech(isMemorizeMode ? createMemorizeQuestionSpeechText(question) : createQuestionSpeechText(question), options);
  }

  function readWrongAnswerExplanation(question: StudyQuestion) {
    if (!practiceSettings.autoReadExplanationOnWrong || !practiceSettings.revealAnswerOnWrong) {
      return;
    }
    playSpeech(createQuestionExplanationSpeechText(question), { notifyUnsupported: false });
  }

  function playSpeech(text: string, options: { notifyUnsupported?: boolean } = {}) {
    const didStartPlayback = speakText(text, speechPlaybackOptionsRef.current);
    if (!didStartPlayback && options.notifyUnsupported !== false) {
      message.warning(UNSUPPORTED_SPEECH_MESSAGE);
    }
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
    return Boolean(currentQuestion && shouldAutoSubmitAnswerSelection({
      autoAdvanceOnCorrect: practiceSettings.autoAdvanceOnCorrect,
      hasSubmittedAnswer,
      hasRevealedAnswer: hasRevealedCurrentAnswer,
      isAnswerSubmitting,
      isMemorizeMode,
      isSpeedMode,
      questionType: currentQuestion.type,
    }));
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
      if (response.result.isCorrect) {
        if (practiceSettings.celebrationEffectsEnabled) {
          setPracticeCelebrationKey((currentKey) => currentKey + 1);
        }
        if (practiceSettings.successSoundEnabled) {
          playPracticeVictorySound();
        }
      }
      if (response.result.isCorrect && WRONG_QUEUE_REFRESH_MODES.has(practiceState.session.mode as PracticeMode)) {
        await refreshCurrentPracticeQueue(WRONG_QUEUE_ANSWER_REFRESH_MESSAGE, {
          excludeQuestionId: currentQuestion.id,
        });
        return;
      }
      refreshDashboardInBackground();
      if (options.advanceAfterSubmit) {
        if (response.result.isCorrect) {
          message.success('答对了');
          goToNextQuestionOrFinish();
          return;
        }
        revealWrongAnswerReference();
        readWrongAnswerExplanation(response.question);
        return;
      }
      if (response.result.isCorrect && (isSpeedMode || practiceSettings.autoAdvanceOnCorrect)) {
        scheduleAutoAdvanceAfterCorrect(response.question);
        return;
      }
      if (!response.result.isCorrect && practiceSettings.revealAnswerOnWrong) {
        revealWrongAnswerReference();
        readWrongAnswerExplanation(response.question);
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

  function revealWrongAnswerReference(): void {
    const wrongAnswerAutoRevealState = createWrongAnswerAutoRevealState();
    message.warning('答错了，已展开参考答案和解析');
    setIsAnswerRevealed(wrongAnswerAutoRevealState.shouldRevealAnswer);
    setIsExplanationRevealed(wrongAnswerAutoRevealState.shouldRevealExplanation);
    setIsAnswerDrawerOpen(wrongAnswerAutoRevealState.shouldOpenAnswerDrawer);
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
      const errorMessage = error instanceof Error ? error.message : '刷新统计失败';
      message.warning({
        key: BACKGROUND_STATS_REFRESH_FAILURE_MESSAGE_KEY,
        content: `本题结果已保存，统计刷新失败：${errorMessage}`,
        duration: BACKGROUND_STATS_REFRESH_FAILURE_MESSAGE_DURATION_SECONDS,
      });
    });
  }

  async function resetPracticeProgress() {
    setIsResettingPracticeProgress(true);
    try {
      const currentQuestionIds = practiceState.questions.map((question) => question.id);
      const restartExtra = createPracticeProgressResetRestartExtra({
        currentQuestionIds,
        mode: practiceState.session.mode as PracticeMode,
      });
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

  function warmNearbyQuestionImages(anchorIndex: number) {
    const nearbyQuestions = getNearbyQuestionsForImagePrefetch(anchorIndex);
    if (nearbyQuestions.length === 0) {
      return;
    }

    scheduleQuestionImagePrefetch(nearbyQuestions, {
      maxImagesPerQuestion: QUESTION_IMAGE_PREFETCH_MAX_IMAGES_PER_QUESTION,
      maxTotalImages: QUESTION_IMAGE_PREFETCH_MAX_TOTAL_IMAGES,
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
      const questionDetail = await ensureQuestionDetail(targetQuestion);
      if (!hasQuestionAnswerDetail(questionDetail)) {
        throw new Error(MEMORIZE_ANSWER_DETAIL_INTEGRITY_ERROR_MESSAGE);
      }
      if (answerRevealRequestQuestionIdRef.current !== targetQuestion.id) {
        return;
      }
      setIsAnswerRevealed(true);
      setIsExplanationRevealed(true);
      if (isMobile) {
        setIsAnswerDrawerOpen(true);
      } else {
        setIsAnswerDrawerOpen(false);
        focusDesktopExplanation();
      }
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

  async function openGroupAnswerOverview() {
    if (!currentQuestion) {
      return;
    }

    clearScheduledAutoAdvance();
    setShowBatchAnswers(true);
    setIsGroupAnswerOverviewLoading(true);
    try {
      await Promise.all(
        practiceState.questions
          .filter((question) => !hasQuestionAnswerDetail(questionDetailCache[question.id] ?? answeredQuestions[question.id]))
          .map((question) => ensureQuestionDetail(question)),
      );
      window.requestAnimationFrame(() => {
        groupAnswerOverviewRef.current?.scrollIntoView(GROUP_ANSWER_OVERVIEW_SCROLL_OPTIONS);
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : GROUP_ANSWER_DETAIL_LOAD_ERROR_MESSAGE;
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsGroupAnswerOverviewLoading(false);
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
    openAssistPanel();
    setActiveAiTool(tool);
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
      description: 'AI 辅助面板已展开。',
    });
  }

  function openAssistPanel() {
    setIsAssistPanelOpen(true);
    window.requestAnimationFrame(() => {
      assistPanelRef.current?.scrollIntoView({
        block: 'start',
        inline: 'nearest',
        behavior: 'smooth',
      });
    });
  }

  function handleAssistPanelChange(activeKeys: string | string[]) {
    const normalizedActiveKeys = Array.isArray(activeKeys) ? activeKeys : [activeKeys];
    setIsAssistPanelOpen(normalizedActiveKeys.includes(ASSIST_PANEL_KEY));
  }

  const currentAnswerResult = currentQuestion ? answerResults[currentQuestion.id] : undefined;
  const shouldRevealWrongAnswer = currentAnswerResult?.isCorrect === false && practiceSettings.revealAnswerOnWrong;
  const shouldShowAnswer = shouldRevealCurrentPracticeAnswer({
    answerMode,
    hasSubmittedAnswer,
    isGroupAnswerOverviewOpen: showBatchAnswers,
    shouldRevealWrongAnswer,
  });
  const questionNavigationItems = useMemo<QuestionNavigationItem[]>(
    () => createQuestionNavigationItems(practiceState.questions, answeredQuestions, questionStateOverrides, answerResults),
    [answerResults, answeredQuestions, practiceState.questions, questionStateOverrides],
  );
  const chapterFilterOptions = useMemo(
    () => createPracticeFilterOptions(practiceState.questions.map((question) => question.chapter), '全部章节'),
    [practiceState.questions],
  );
  const chapterFilteredQuestionNavigationItems = useMemo(() => (
    questionNavigationItems.filter((item) => (
      activeChapterFilter === PRACTICE_FILTER_ALL_VALUE || item.question.chapter === activeChapterFilter
    ))
  ), [activeChapterFilter, questionNavigationItems]);
  const availableTypeFilterOptions = useMemo(
    () => createSpecificPracticeFilterOptions(chapterFilteredQuestionNavigationItems.map((item) => item.question.type)),
    [chapterFilteredQuestionNavigationItems],
  );
  const typeFilterOptions = useMemo(
    () => createRetainedPracticeTypeFilterOptions(availableTypeFilterOptions, activeTypeFilters),
    [activeTypeFilters, availableTypeFilterOptions],
  );
  const availableDifficultyFilterOptions = useMemo(
    () => createPracticeFilterOptions(
      questionNavigationItems
        .filter((item) => (
          (activeChapterFilter === PRACTICE_FILTER_ALL_VALUE || item.question.chapter === activeChapterFilter)
          && isQuestionTypeVisibleByPracticeTypeFilters(item.question.type, activeTypeFilters)
        ))
        .map((item) => item.question.difficulty),
      '全部难度'
    ),
    [activeChapterFilter, activeTypeFilters, questionNavigationItems],
  );
  const difficultyFilterOptions = useMemo(
    () => createRetainedPracticeFilterOptions(availableDifficultyFilterOptions, activeDifficultyFilter),
    [activeDifficultyFilter, availableDifficultyFilterOptions],
  );
  const speechVoiceOptions = useMemo(() => createSpeechVoiceOptions(speechVoices), [speechVoices]);
  const filteredQuestionNavigationItems = useMemo(() => (
    questionNavigationItems.filter((item) => (
      isQuestionVisibleByPracticeFilters(
        item,
        activeChapterFilter,
        activeTypeFilters,
        activeDifficultyFilter,
        activeStatusFilter,
        questionSearchKeyword,
      )
    ))
  ), [activeChapterFilter, activeDifficultyFilter, activeStatusFilter, activeTypeFilters, questionNavigationItems, questionSearchKeyword]);
  const displayTotalCount = filteredQuestionNavigationItems.length;
  const activeFilterSignature = [
    practiceState.session.id,
    activeChapterFilter,
    activeTypeFilters.join(PRACTICE_TYPE_FILTER_SIGNATURE_SEPARATOR),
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
      return null;
    });
  }, [activeFilterSignature, currentQuestion?.id, currentQuestion?.questionNumber]);

  useEffect(() => {
    if (filteredQuestionNavigationItems.length === 0) {
      return;
    }
    if (filteredQuestionNavigationItems.some((item) => item.index === currentIndex)) {
      return;
    }
    if (currentQuestion?.id && pendingAutoAdvanceQuestionId === currentQuestion.id) {
      return;
    }
    const firstFilteredQuestion = filteredQuestionNavigationItems[0];
    if (!firstFilteredQuestion) {
      return;
    }
    goToQuestion(firstFilteredQuestion.index);
  }, [currentIndex, currentQuestion?.id, filteredQuestionNavigationItems, pendingAutoAdvanceQuestionId]);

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
          isSpeechSupported={isSpeechSupported}
          speechVoiceOptions={speechVoiceOptions}
          onStartPractice={onStartPractice}
          onBatchSizeChange={updatePracticeBatchSize}
          onSettingChange={updatePracticeSetting}
          onSpeechNumberChange={updateSpeechNumberSetting}
          onSpeechVoiceChange={updateSpeechVoice}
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
  const groupAnswerItems = createPracticeGroupAnswerItems({
    answeredQuestions,
    answerResults,
    currentQuestionId: currentQuestion.id,
    questionDetailCache,
    questions: practiceState.questions,
  });
  const masteryLevel = getMasteryLevel(displayQuestion);
  const isMemorizeAnswerDetailPending = isMemorizeMode && !hasQuestionAnswerDetail(displayQuestion);
  const shouldShowViewerAnswer = shouldShowAnswer
    || (isMemorizeMode && !isMemorizeAnswerDetailPending)
    || hasRevealedCurrentAnswer;
  const {
    shouldRevealAnswer,
    shouldRevealExplanation,
  } = resolvePracticeAnswerPresentation({
    isAnswerRevealed,
    isExplanationRevealed,
    isMemorizeMode,
    memorizeDisplayMode,
    shouldShowAnswer,
  });
  const displaySelectedAnswers = isMemorizeMode && selectedAnswers.length === 0
    ? createMemorizeDefaultSelectedAnswers(displayQuestion)
    : selectedAnswers;
  const hasVisibleAnswerReview = hasRevealedCurrentAnswer
    || (isMemorizeMode && !isMemorizeAnswerDetailPending && (shouldRevealAnswer || shouldRevealExplanation));
  const hasHiddenMemorizeReviewContent = isMemorizeMode && (!shouldRevealAnswer || !shouldRevealExplanation);
  const shouldRevealOptions = shouldRevealPracticeOptions({
    areOptionsRevealed,
    displayMode: memorizeDisplayMode,
    hasRevealedAnswer: hasVisibleAnswerReview,
    isMemorizeMode,
  });
  const shouldDisableAnswerControl = hasSubmittedAnswer || shouldRevealAnswer || isExplanationRevealed;
  const shouldUseSubmitAction = !isMemorizeMode && !hasSubmittedAnswer && !hasRevealedCurrentAnswer;
  const canSubmitAnswer = shouldUseSubmitAction && hasSelectedAnswer(displayQuestion, selectedAnswers);
  const canShowAnswerDrawer = isMemorizeMode
    || hasSubmittedAnswer
    || showBatchAnswers
    || hasRevealedCurrentAnswer;
  const isCurrentAnswerDetailLoading = answerDetailLoadingQuestionId === currentQuestion.id;
  const previousQuestionIndex = getAdjacentQuestionIndex(-1);
  const nextQuestionIndex = getAdjacentQuestionIndex(1);
  const hasNextQuestionInCurrentRange = nextQuestionIndex !== null;
  const isSingleQuestionRangeFinished = displayTotalCount <= 1 && !hasNextQuestionInCurrentRange;
  const answerResultFinishActionLabel = isSingleQuestionRangeFinished ? '继续顺序刷题' : '完成本组';
  const isCurrentAutoSubmitQuestion = isSpeedMode && shouldUseSubmitAction && isAutoSubmitQuestion(displayQuestion);
  const shouldShowManualSubmitButton = shouldUseSubmitAction && !isCurrentAutoSubmitQuestion;
  const timerLabel = `${isMemorizeMode ? '思考' : '用时'} ${formatDuration(currentQuestionElapsedSeconds)}`;
  const positivePracticeProgressLabel = createPositivePracticeProgressLabel({
    answeredCount: answeredInCurrentGroupCount,
    elapsedSeconds: currentQuestionElapsedSeconds,
    totalCount: displayTotalCount,
  });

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
    if (isMobile) {
      setIsAnswerDrawerOpen(true);
      return;
    }
    setIsAnswerDrawerOpen(false);
    focusDesktopExplanation();
  }

  function focusDesktopExplanation(): void {
    window.requestAnimationFrame(() => {
      focusExplanationContainer(desktopExplanationFocusTargetRef.current, prefersReducedMotion);
    });
  }

  function handleAnswerResultFinishAction() {
    if (isSingleQuestionRangeFinished) {
      void onStartPractice('sequential', '顺序刷题');
      return;
    }
    goToNextQuestionOrFinish();
  }

  function showPracticeStatusNotice(notice: PracticeStatusNotice): void {
    setPracticeStatusNotice(notice);
    if (isMobile) {
      setIsMobilePracticeToolsOpen(false);
    }
  }

  function handleChapterFilterChange(value: string) {
    setActiveChapterFilter(value);
    setJumpQuestionNumber(null);
    setJumpGroupPosition(null);
  }

  function handleTypeFilterChange(value: string[]) {
    setActiveTypeFilters(normalizePracticeTypeFilterValues(value));
    setJumpQuestionNumber(null);
    setJumpGroupPosition(null);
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
        description: `${createActiveFilterSummary(activeChapterFilter, activeTypeFilters, activeDifficultyFilter, activeStatusFilter, questionSearchKeyword)}；当前筛选可用题库题号：${availableQuestionNumberRangeText}。将清除当前筛选并打开 #${targetQuestionNumber}。`,
        action: 'clearFiltersAndJump',
        actionLabel: `${PRACTICE_JUMP_START_QUESTION_GROUP_LABEL} #${targetQuestionNumber}`,
        source: 'jump',
        targetQuestionNumber,
      });
      return;
    }

    showPracticeStatusNotice({
      tone: 'warning',
      title: `题号 #${targetQuestionNumber} 不在当前筛选/当前组`,
      description: `当前题组题库题号：${createQuestionNumberRangeText(questionNavigationItems)}。将清除当前筛选并打开 #${targetQuestionNumber}。`,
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
    setActiveTypeFilters([]);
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

  const floatingAnswerStatusNotice = (
    practiceStatusNotice?.source === 'answer'
    && practiceStatusNotice.questionId !== lastAutoAdvanceReviewEntry?.questionId
  ) ? practiceStatusNotice : null;

  return (
    <section>
      <Spin fullscreen spinning={isAiLoading} tip="AI 生成中" />
      <Spin fullscreen spinning={isRefreshingPracticeQueue} tip="正在刷新练习队列" />
      <PracticeCelebrationEffect celebrationKey={practiceCelebrationKey} />
      <PageHeader
        title={practiceState.title}
        subtitle={`题号 #${displayQuestion.questionNumber} · 位置 ${currentDisplayPosition || currentIndex + 1}/${displayTotalCount || practiceState.questions.length}`}
        action={(
          <div className="practiceHeaderActions">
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
          isSpeechSupported={isSpeechSupported}
          speechVoiceOptions={speechVoiceOptions}
          onStartPractice={onStartPractice}
          onBatchSizeChange={updatePracticeBatchSize}
          onSettingChange={updatePracticeSetting}
          onSpeechNumberChange={updateSpeechNumberSetting}
          onSpeechVoiceChange={updateSpeechVoice}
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
            activeTypeFilters={activeTypeFilters}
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
            onChapterFilterChange={handleChapterFilterChange}
            onDifficultyFilterChange={setActiveDifficultyFilter}
            onJumpGroupPosition={jumpToGroupPosition}
            onJumpGroupPositionChange={setJumpGroupPosition}
            onJumpQuestionNumberChange={setJumpQuestionNumber}
            onQuestionSearchKeywordChange={setQuestionSearchKeyword}
            onQuestionSelect={goToQuestion}
            onStatusFilterChange={setActiveStatusFilter}
            onTypeFilterChange={handleTypeFilterChange}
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
            timerLabel={timerLabel}
            progressLabel={positivePracticeProgressLabel}
            compact={isMobile}
            actions={(
              <>
                <IconButton label="读题" icon={<MessageOutlined />} onClick={() => readQuestionAloud(displayQuestion)} />
                <QuestionInlineActions
                  question={displayQuestion}
                  onToggleFavorite={toggleFavoriteState}
                  onToggleImportant={toggleImportantState}
                />
              </>
            )}
          />
          {(lastAutoAdvanceReviewEntry || floatingAnswerStatusNotice) && (
            <PracticeFloatingFeedbackPortal>
              {lastAutoAdvanceReviewEntry && (
                <div className="autoAdvanceReviewToast">
                  <CheckCircleOutlined aria-hidden="true" />
                  <span role="status" aria-live="polite" aria-atomic="true">
                    上一题 #{lastAutoAdvanceReviewEntry.questionNumber} 已答对
                  </span>
                  <AntdButton size="small" type="text" icon={<BookOutlined />} onClick={returnToAutoAdvancedQuestion}>
                    回看解析
                  </AntdButton>
                </div>
              )}
              {floatingAnswerStatusNotice && (
                <div
                  className={`practiceAnswerFeedbackToast ${floatingAnswerStatusNotice.tone}`}
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {floatingAnswerStatusNotice.tone === 'warning'
                    ? <ClearOutlined aria-hidden="true" />
                    : <CheckCircleOutlined aria-hidden="true" />}
                  <strong>{floatingAnswerStatusNotice.title}</strong>
                </div>
              )}
            </PracticeFloatingFeedbackPortal>
          )}
          {practiceStatusNotice && practiceStatusNotice.source !== 'answer' && shouldRenderPracticeStatusNotice(practiceStatusNotice.source) && (
            <PracticeStatusNoticePanel
              notice={practiceStatusNotice}
              onAction={handlePracticeStatusAction}
              onClose={() => setPracticeStatusNotice(null)}
            />
          )}
          <QuestionViewer
            question={displayQuestion}
            selectedAnswers={displaySelectedAnswers}
            answered={shouldDisableAnswerControl}
            showMeta={false}
            showTags={false}
            showAnswerPanel={shouldShowViewerAnswer && !isMobile}
            displayMode={isMemorizeMode ? memorizeDisplayMode : 'questionFirst'}
            revealAnswer={shouldRevealAnswer}
            revealExplanation={shouldRevealExplanation}
            revealOptions={shouldRevealOptions}
            answerPanelDefaultActiveKeys={createQuestionAnswerPanelDefaultActiveKeys({
              isAnswerCorrect: currentAnswerResult?.isCorrect,
              shouldRevealAnswer,
              shouldRevealExplanation,
            })}
            answerPresentation={isMemorizeMode ? 'optionHighlight' : 'referencePanel'}
            structuredExplanationPlacement="answer-panel"
            explanationFocusTargetRef={desktopExplanationFocusTargetRef}
            explanationLabel={createPracticeAiPresentation('explain').formalExplanationLabel}
            emptyExplanationAction={(
              <AntdButton size="small" icon={<RobotOutlined />} onClick={() => void runAiTool('explain')}>
                {PRACTICE_AI_EXPLANATION_ACTION_LABEL}
              </AntdButton>
            )}
            onSelectedAnswersChange={handleSelectedAnswersChange}
          />
          {isMemorizeAnswerDetailPending && (
            <div className="memorizeAnswerLoading">
              <Spin size="small" />
              <span>正在加载答案和复盘要点</span>
            </div>
          )}
          {currentAnswerResult && (
            <AnswerResultPanel
              isCorrect={currentAnswerResult.isCorrect}
              hasNextQuestion={hasNextQuestionInCurrentRange}
              finishActionLabel={answerResultFinishActionLabel}
              onContinue={goToNextQuestionOrFinish}
              onFinish={handleAnswerResultFinishAction}
              onRevealAnswer={openAnswerDrawer}
            />
          )}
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
              <AntdButton
                className="primaryRevealButton"
                icon={<UnorderedListOutlined />}
                loading={isGroupAnswerOverviewLoading}
                onClick={() => void openGroupAnswerOverview()}
              >
                {GROUP_ANSWER_OVERVIEW_BUTTON_LABEL}
              </AntdButton>
            )}
            {hasHiddenMemorizeReviewContent && (
              <AntdButton
                className="primaryRevealButton"
                icon={<BookOutlined />}
                loading={isCurrentAnswerDetailLoading}
                onClick={() => void revealCurrentAnswer()}
              >
                显示完整解析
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
          {showBatchAnswers && (
            <GroupAnswerOverview
              refElement={groupAnswerOverviewRef}
              items={groupAnswerItems}
              isLoading={isGroupAnswerOverviewLoading}
              onSelectQuestion={(questionId) => {
                const targetIndex = practiceState.questions.findIndex((question) => question.id === questionId);
                if (targetIndex >= 0) {
                  goToQuestion(targetIndex);
                }
              }}
            />
          )}
          {isMemorizeMode && (
            <div className="memorizeMasteryPrompt">
              <span>{hasVisibleAnswerReview ? '你对这题的掌握程度？' : '先思考，再查看答案后标记掌握程度'}</span>
              <div>
                <AntdButton disabled={!hasVisibleAnswerReview} onClick={() => markMastery('不会')}>不会</AntdButton>
                <AntdButton disabled={!hasVisibleAnswerReview} onClick={() => markMastery('模糊')}>模糊</AntdButton>
                <AntdButton type="primary" disabled={!hasVisibleAnswerReview} onClick={() => markMastery('掌握')}>会了</AntdButton>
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
                    <span>掌握状态：{masteryLevel.label}<InlineHelp title={createMasteryHelpText(masteryLevel.label)} /></span>
                    <span>答对 {displayQuestion.state.correctCount} 次<InlineHelp title="累计答对次数，用于判断题目是否稳定掌握。" /></span>
                    <span>连续答错 {displayQuestion.state.wrongCount} 次<InlineHelp title={`连续答错达到 ${WRONG_HIGH_RISK_THRESHOLD} 次会进入高风险优先复习。`} /></span>
                    <span>下次复习 {displayQuestion.state.nextReviewAt ? displayQuestion.state.nextReviewAt.slice(0, 10) : '待安排'}<InlineHelp title="系统根据答题结果和掌握状态安排下一次复习时间。" /></span>
                  </div>
                  <div className="wrongRuleStrip">
                    <span>掌握规则<InlineHelp title={`答对会清零连续答错；连续答对 ${WRONG_BASIC_MASTERED_CORRECT_STREAK} 次为基本掌握，连续答对 ${WRONG_MASTERED_CORRECT_STREAK} 次且手动或系统掌握为“掌握”时为已掌握。`} /></span>
                    <span>复习优先级<InlineHelp title={`连续答错 ${WRONG_HIGH_RISK_THRESHOLD} 次会进入高风险优先复习；已掌握题目会降低出现频率。`} /></span>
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
          <div ref={assistPanelRef}>
            <Collapse
              className="assistPanel"
              activeKey={isAssistPanelOpen ? [ASSIST_PANEL_KEY] : []}
              onChange={handleAssistPanelChange}
              items={[{
                key: ASSIST_PANEL_KEY,
                label: (
                  <div className="assistPanelHeader">
                    <span>AI 辅助与笔记</span>
                    <small>{aiContent ? '已生成内容' : '讲题、类似题、口诀、笔记'}</small>
                  </div>
                ),
                children: (
                  <>
                    <div className="assistActions">
                      <IconButton label={createPracticeAiPresentation('explain').actionLabel} icon={<RobotOutlined />} onClick={() => runAiTool('explain')} />
                      <IconButton label="生成类似题" icon={<ReloadOutlined />} onClick={() => runAiTool('similar')} />
                      <IconButton label="总结章节" icon={<FormOutlined />} onClick={() => runAiTool('summary')} />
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
                    <div className="aiSupplementalContent">
                      <strong>{createPracticeAiPresentation(activeAiTool).resultTitle}</strong>
                      <AiResult content={aiContent} isLoading={isAiLoading} />
                      {!createPracticeAiPresentation(activeAiTool).writesBackToQuestionBank && (
                        <small>{createPracticeAiPresentation(activeAiTool).disclaimer}</small>
                      )}
                    </div>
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
            <AntdButton className="mobileRevealButton" disabled={!canShowAnswerDrawer && !isCurrentAutoSubmitQuestion} loading={isCurrentAnswerDetailLoading} icon={<BookOutlined />} onClick={openAnswerDrawer}>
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
            isSpeechSupported={isSpeechSupported}
            speechVoiceOptions={speechVoiceOptions}
            onStartPractice={onStartPractice}
            onBatchSizeChange={updatePracticeBatchSize}
            onSettingChange={updatePracticeSetting}
            onSpeechNumberChange={updateSpeechNumberSetting}
            onSpeechVoiceChange={updateSpeechVoice}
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
            activeTypeFilters={activeTypeFilters}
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
            onChapterFilterChange={handleChapterFilterChange}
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
            onTypeFilterChange={handleTypeFilterChange}
            onJumpQuestionNumber={jumpToQuestionNumber}
            onOpenQuestionSheet={() => {
              setIsMobilePracticeToolsOpen(false);
              setIsQuestionSheetOpen(true);
            }}
          />
        </div>
      </Drawer>
      {isMobile && (
        <Drawer
          className="mobileAnswerSheet"
          title="答案与解析"
          placement="bottom"
          height={MOBILE_ANSWER_SHEET_HEIGHT}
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
            timerLabel={timerLabel}
            progressLabel={positivePracticeProgressLabel}
            compact
            showTimer={false}
          />
          <QuestionAnswerPanel
            question={displayQuestion}
            selectedAnswers={displaySelectedAnswers}
            showAnswer={shouldRevealAnswer || isAnswerDrawerOpen}
            showExplanation={shouldRevealExplanation || isAnswerDrawerOpen}
            explanationLabel={createPracticeAiPresentation('explain').formalExplanationLabel}
            emptyExplanationAction={(
              <AntdButton size="small" icon={<RobotOutlined />} onClick={() => void runAiTool('explain')}>
                {PRACTICE_AI_EXPLANATION_ACTION_LABEL}
              </AntdButton>
            )}
          />
        </Drawer>
      )}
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
          timerLabel={timerLabel}
          progressLabel={positivePracticeProgressLabel}
          compact
          showTimer={false}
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
                title={`本组第 ${itemPosition + 1} 题，题库题号 #${item.question.questionNumber}，题型 ${item.question.type}`}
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
  hasNextQuestion,
  finishActionLabel,
  onContinue,
  onFinish,
  onRevealAnswer,
}: {
  isCorrect: boolean;
  hasNextQuestion: boolean;
  finishActionLabel: string;
  onContinue: () => void;
  onFinish: () => void;
  onRevealAnswer: () => void;
}) {
  const resultDescription = hasNextQuestion
    ? '已保存本题结果，可查看解析或继续下一题。'
    : '已保存本题结果，可查看解析或结束当前题组。';

  return (
    <div className={isCorrect ? 'answerResultPanel correct' : 'answerResultPanel wrong'}>
      <div>
        <strong>{isCorrect ? '答对了' : '答错了'}</strong>
        <span>{resultDescription}</span>
      </div>
      <div>
        <AntdButton icon={<BookOutlined />} onClick={onRevealAnswer}>
          查看解析
        </AntdButton>
        <AntdButton type="primary" icon={<RightOutlined />} onClick={hasNextQuestion ? onContinue : onFinish}>
          {hasNextQuestion ? '继续下一题' : finishActionLabel}
        </AntdButton>
      </div>
    </div>
  );
}

function GroupAnswerOverview({
  refElement,
  items,
  isLoading,
  onSelectQuestion,
}: {
  refElement: RefObject<HTMLDivElement | null>;
  items: PracticeGroupAnswerItem[];
  isLoading: boolean;
  onSelectQuestion: (questionId: number) => void;
}) {
  return (
    <div className="groupAnswerOverview" ref={refElement}>
      <div className="groupAnswerOverviewHeader">
        <strong>{GROUP_ANSWER_OVERVIEW_TITLE}</strong>
        {isLoading && <span>{GROUP_ANSWER_LOADING_LABEL}</span>}
      </div>
      <div className="groupAnswerGrid">
        {items.map((item) => (
          <div
            key={item.questionId}
            className={[
              'groupAnswerItem',
              item.isCurrent ? 'current' : '',
              item.isWrong ? 'wrong' : item.isAnswered ? 'answered' : '',
            ].filter(Boolean).join(' ')}
          >
            <div>
              <strong>#{item.questionNumber}</strong>
              <span>{item.referenceAnswer || GROUP_ANSWER_LOADING_LABEL}</span>
            </div>
            <em>{getGroupAnswerStatusLabel(item)}</em>
            <AntdButton size="small" type={item.isCurrent ? 'primary' : 'default'} onClick={() => onSelectQuestion(item.questionId)}>
              定位
            </AntdButton>
          </div>
        ))}
      </div>
    </div>
  );
}

function getGroupAnswerStatusLabel(item: PracticeGroupAnswerItem): string {
  if (!item.isAnswered) {
    return GROUP_ANSWER_UNANSWERED_LABEL;
  }
  return item.isWrong ? GROUP_ANSWER_WRONG_LABEL : GROUP_ANSWER_CORRECT_LABEL;
}

function PracticeFloatingFeedbackPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div className="practiceFloatingFeedbackLayer">
      {children}
    </div>,
    document.body,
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
  activeTypeFilters,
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
  activeTypeFilters: string[];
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
  onTypeFilterChange: (value: string[]) => void;
  onOpenQuestionSheet: () => void;
}) {
  const currentDesktopQuestionButtonRef = useRef<HTMLButtonElement | null>(null);
  const questionNumberCardRef = useRef<HTMLDivElement | null>(null);
  const activeFilterSummary = createActiveFilterSummary(
    activeChapterFilter,
    activeTypeFilters,
    activeDifficultyFilter,
    activeStatusFilter,
    questionSearchKeyword,
  );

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
      <div className="practiceNavigatorQuestionCard">
        <div className="practiceNavigatorSectionHeader">
          <strong>{PRACTICE_QUESTION_CARD_TITLE}</strong>
          <small>{filteredQuestionNavigationItems.length} 题</small>
        </div>
        <div className="questionNumberCard" ref={questionNumberCardRef} aria-label="题号导航答题卡">
          {filteredQuestionNavigationItems.length === 0 && <span className="emptyText">当前筛选没有题目</span>}
          {filteredQuestionNavigationItems.map((item, itemPosition) => (
            <AntdButton
              key={item.question.id}
              ref={item.index === currentIndex ? currentDesktopQuestionButtonRef : undefined}
              className={getQuestionNavigationButtonClassName(item, currentIndex)}
              title={`本组第 ${itemPosition + 1} 题，题库题号 #${item.question.questionNumber}，题型 ${item.question.type}`}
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
      <Collapse
        className="practiceNavigatorAdvanced"
        bordered={false}
        items={[{
          key: NAVIGATOR_ADVANCED_PANEL_KEY,
          label: (
            <div className="practiceNavigatorAdvancedHeader">
              <span>{PRACTICE_NAVIGATOR_ADVANCED_TITLE}</span>
              <small>{activeFilterSummary}</small>
            </div>
          ),
          children: (
            <>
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
                    allowClear
                    maxTagCount="responsive"
                    mode="multiple"
                    options={typeFilterOptions}
                    placeholder="全部题型"
                    value={activeTypeFilters}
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
            </>
          ),
        }]}
      />
    </div>
  );
}

function QuestionContextBar({
  actions,
  compact = false,
  showTimer = true,
  question,
  currentDisplayPosition,
  displayTotalCount,
  timerLabel,
  progressLabel,
}: {
  actions?: ReactNode;
  compact?: boolean;
  showTimer?: boolean;
  question: StudyQuestion;
  currentDisplayPosition: number;
  displayTotalCount: number;
  timerLabel: string;
  progressLabel: string;
}) {
  return (
    <div className={compact ? 'questionContextBar compact' : 'questionContextBar'}>
      <div className="questionContextHeader">
        <div className="questionContextMeta">
          <strong>#{question.questionNumber}</strong>
          <span>{currentDisplayPosition}/{displayTotalCount}</span>
          <span>{question.type}</span>
          {showTimer && (
            <>
              <span className="questionElapsedTime">{timerLabel}</span>
              <span className="positivePracticeProgress">{progressLabel}</span>
            </>
          )}
        </div>
        {actions && <div className="questionContextActions">{actions}</div>}
      </div>
    </div>
  );
}

function QuestionInlineActions({
  question,
  onToggleFavorite,
  onToggleImportant,
}: {
  question: StudyQuestion;
  onToggleFavorite: (question: StudyQuestion) => Promise<void>;
  onToggleImportant: (question: StudyQuestion) => Promise<void>;
}) {
  return (
    <>
      <AntdButton
        size="small"
        type={question.state.isFavorite ? 'primary' : 'default'}
        icon={<StarOutlined />}
        onClick={() => {
          void onToggleFavorite(question);
        }}
      >
        {question.state.isFavorite ? '已收藏' : '收藏'}
      </AntdButton>
      <AntdButton
        size="small"
        type={question.state.isImportant ? 'primary' : 'default'}
        icon={<FlagOutlined />}
        onClick={() => {
          void onToggleImportant(question);
        }}
      >
        {question.state.isImportant ? '已重点' : '重点题'}
      </AntdButton>
    </>
  );
}

function InlineHelp({ title }: { title: string }) {
  return (
    <Tooltip title={title}>
      <QuestionCircleOutlined className="inlineHelpIcon" aria-label={title} tabIndex={0} />
    </Tooltip>
  );
}

function PracticeCelebrationEffect({ celebrationKey }: { celebrationKey: number }) {
  if (celebrationKey <= 0) {
    return null;
  }
  return (
    <div key={celebrationKey} className="practiceCelebrationLayer" aria-hidden="true">
      {Array.from({ length: PRACTICE_CELEBRATION_PIECE_COUNT }, (_, index) => (
        <span
          key={index}
          className="practiceCelebrationPiece"
          style={{
            '--celebration-piece-index': index,
            '--celebration-piece-angle': `${Math.round((360 / PRACTICE_CELEBRATION_PIECE_COUNT) * index)}deg`,
          } as CSSProperties}
        />
      ))}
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
  isSpeechSupported,
  speechVoiceOptions,
  onStartPractice,
  onBatchSizeChange,
  onSettingChange,
  onSpeechNumberChange,
  onSpeechVoiceChange,
  onResetPracticeProgress,
}: {
  practiceMode: PracticeMode;
  practiceRunMode: PracticeRunMode;
  practiceSettings: PracticeSettings;
  currentRangeCount: number;
  isResettingPracticeProgress: boolean;
  isSpeechSupported: boolean;
  speechVoiceOptions: SpeechVoiceOption[];
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onBatchSizeChange: (batchSize: number | null) => void;
  onSettingChange: (settingKey: PracticeBooleanSettingKey, value: boolean) => void;
  onSpeechNumberChange: (settingKey: PracticeSpeechNumberSettingKey, value: number) => void;
  onSpeechVoiceChange: (voiceURI: string) => void;
  onResetPracticeProgress: () => Promise<void>;
}) {
  const [isPracticeSettingsModalOpen, setIsPracticeSettingsModalOpen] = useState(false);
  const [isSpeechSettingsModalOpen, setIsSpeechSettingsModalOpen] = useState(false);
  const practiceLimitExtra = { limit: practiceSettings.batchSize };
  const modeIdentity = getPracticeModeIdentity(practiceMode, practiceRunMode);
  const shouldShowModeSwitch = shouldShowPracticeModeSwitch(practiceMode, practiceRunMode);
  const practiceBatchSizeHint = createPracticeBatchSizeHint(practiceMode, currentRangeCount, practiceSettings.batchSize);
  const speechSupportHint = isSpeechSupported ? '自动读题、答错读解析和语音方式' : UNSUPPORTED_SPEECH_MESSAGE;
  return (
    <div className="practiceSettingsPanel">
      {shouldShowModeSwitch ? (
        <div className="practiceModeSwitch">
          <AntdButton
            type={practiceMode === 'sequential' && practiceRunMode !== 'memorize' ? 'primary' : 'default'}
            icon={<CheckCircleOutlined />}
            onClick={() => onStartPractice('sequential', '顺序刷题', practiceLimitExtra)}
          >
            顺序刷题
          </AntdButton>
          <AntdButton
            type={practiceMode === 'random' && practiceRunMode !== 'memorize' ? 'primary' : 'default'}
            icon={<ReloadOutlined />}
            onClick={() => onStartPractice('random', '乱序刷题', practiceLimitExtra)}
          >
            乱序刷题
          </AntdButton>
          <AntdButton
            type={practiceRunMode === 'memorize' ? 'primary' : 'default'}
            icon={<BookOutlined />}
            onClick={() => onStartPractice('sequential', '背题模式', practiceLimitExtra, 'memorize')}
          >
            背题模式
          </AntdButton>
        </div>
      ) : (
        <div className="practiceModeIdentity">
          <span>当前模式</span>
          <strong>{modeIdentity.title}<InlineHelp title={modeIdentity.description} /></strong>
        </div>
      )}
      <AntdButton
        className="practiceSettingsTrigger"
        icon={<SettingOutlined />}
        onClick={() => setIsPracticeSettingsModalOpen(true)}
      >
        练习设置
      </AntdButton>
      <Modal
        title="练习设置"
        open={isPracticeSettingsModalOpen}
        footer={null}
        width={PRACTICE_SETTINGS_MODAL_WIDTH}
        destroyOnHidden
        onCancel={() => {
          setIsPracticeSettingsModalOpen(false);
          setIsSpeechSettingsModalOpen(false);
        }}
      >
        <div className="practiceSettingsModalContent">
          <section className="practiceSettingsModalSection">
            <div className="practiceSettingsSectionHeader">
              <strong>刷题节奏</strong>
              <span>控制本组题量、自动推进和答错后的解析展示。</span>
            </div>
            <div className="practiceSwitchGrid practiceSettingsControlGrid">
              <label>
                <span>每组题量<InlineHelp title={practiceBatchSizeHint} /></span>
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
                <span>答错展开参考答案</span>
                <Switch
                  checked={practiceSettings.revealAnswerOnWrong}
                  onChange={(checked) => onSettingChange('revealAnswerOnWrong', checked)}
                />
              </label>
            </div>
            <div className="practiceBatchSizePanel">
              <span>常用题量</span>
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
          </section>
          <section className="practiceSettingsModalSection">
            <div className="practiceSettingsSectionHeader">
              <strong>正向反馈</strong>
              <span>让答题过程更轻一点，保留庆祝和提示音。</span>
            </div>
            <div className="practiceSwitchGrid practiceRewardSwitchGrid">
              <label>
                <span>答对烟花</span>
                <Switch
                  checked={practiceSettings.celebrationEffectsEnabled}
                  onChange={(checked) => onSettingChange('celebrationEffectsEnabled', checked)}
                />
              </label>
              <label>
                <span>胜利提示音</span>
                <Switch
                  checked={practiceSettings.successSoundEnabled}
                  onChange={(checked) => onSettingChange('successSoundEnabled', checked)}
                />
              </label>
            </div>
          </section>
          <section className="speechSettingsPanel">
            <div className="speechSettingsHeader">
              <div>
                <span>语音朗读</span>
                <small>{speechSupportHint}</small>
              </div>
              <AntdButton
                size="small"
                icon={<SettingOutlined />}
                disabled={!isSpeechSupported}
                onClick={() => setIsSpeechSettingsModalOpen(true)}
              >
                语音设置
              </AntdButton>
            </div>
            <div className="practiceSwitchGrid speechSwitchGrid">
              <label>
                <span>自动读题和选项</span>
                <Switch
                  checked={isSpeechSupported && practiceSettings.autoReadQuestion}
                  disabled={!isSpeechSupported}
                  onChange={(checked) => onSettingChange('autoReadQuestion', checked)}
                />
              </label>
              <label>
                <span>答错后读解析</span>
                <Switch
                  checked={isSpeechSupported && practiceSettings.revealAnswerOnWrong && practiceSettings.autoReadExplanationOnWrong}
                  disabled={!isSpeechSupported || !practiceSettings.revealAnswerOnWrong}
                  onChange={(checked) => onSettingChange('autoReadExplanationOnWrong', checked)}
                />
              </label>
            </div>
          </section>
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
      </Modal>
      <Modal
        title="语音设置"
        open={isSpeechSettingsModalOpen}
        footer={null}
        width={SPEECH_SETTINGS_MODAL_WIDTH}
        destroyOnHidden
        onCancel={() => setIsSpeechSettingsModalOpen(false)}
      >
        <div className="speechControlGrid">
          <label>
            <span>语速 {practiceSettings.speechRate.toFixed(2)}</span>
            <Slider
              min={SPEECH_RATE_MIN}
              max={SPEECH_RATE_MAX}
              step={SPEECH_RATE_STEP}
              value={practiceSettings.speechRate}
              disabled={!isSpeechSupported}
              onChange={(value) => onSpeechNumberChange('speechRate', value)}
            />
          </label>
          <label>
            <span>音调 {practiceSettings.speechPitch.toFixed(2)}</span>
            <Slider
              min={SPEECH_PITCH_MIN}
              max={SPEECH_PITCH_MAX}
              step={SPEECH_PITCH_STEP}
              value={practiceSettings.speechPitch}
              disabled={!isSpeechSupported}
              onChange={(value) => onSpeechNumberChange('speechPitch', value)}
            />
          </label>
          <label>
            <span>音量 {Math.round(practiceSettings.speechVolume * SPEECH_SLIDER_PERCENT_MULTIPLIER)}%</span>
            <Slider
              min={SPEECH_VOLUME_MIN}
              max={SPEECH_VOLUME_MAX}
              step={SPEECH_VOLUME_STEP}
              value={practiceSettings.speechVolume}
              disabled={!isSpeechSupported}
              onChange={(value) => onSpeechNumberChange('speechVolume', value)}
            />
          </label>
          <label>
            <span>音色</span>
            <Select
              value={practiceSettings.speechVoiceURI ?? DEFAULT_SPEECH_VOICE_VALUE}
              options={speechVoiceOptions}
              disabled={!isSpeechSupported}
              onChange={onSpeechVoiceChange}
            />
          </label>
        </div>
      </Modal>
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

function createPositivePracticeProgressLabel({
  answeredCount,
  elapsedSeconds,
  totalCount,
}: {
  answeredCount: number;
  elapsedSeconds: number;
  totalCount: number;
}): string {
  const elapsedText = formatDuration(Math.max(0, elapsedSeconds));
  if (answeredCount <= 0) {
    return `已学习 ${elapsedText}，先完成第一题`;
  }
  if (totalCount > 0) {
    return `已完成 ${answeredCount}/${totalCount} 题，继续保持`;
  }
  return `已完成 ${answeredCount} 题，太棒了`;
}

function playPracticeVictorySound(): void {
  if (typeof window === 'undefined') {
    return;
  }
  const audioWindow = window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  const AudioContextConstructor = audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
  if (!AudioContextConstructor) {
    return;
  }

  try {
    const audioContext = new AudioContextConstructor();
    const startTime = audioContext.currentTime;
    PRACTICE_VICTORY_SOUND_FREQUENCIES.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      const noteStartTime = startTime + index * PRACTICE_VICTORY_SOUND_NOTE_GAP_SECONDS;
      const noteEndTime = noteStartTime + PRACTICE_VICTORY_SOUND_NOTE_DURATION_SECONDS;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, noteStartTime);
      gainNode.gain.setValueAtTime(PRACTICE_VICTORY_SOUND_VOLUME, noteStartTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, noteEndTime);
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.start(noteStartTime);
      oscillator.stop(noteEndTime);
    });
    const closeDelayMs = Math.ceil(
      (PRACTICE_VICTORY_SOUND_NOTE_GAP_SECONDS * PRACTICE_VICTORY_SOUND_FREQUENCIES.length
        + PRACTICE_VICTORY_SOUND_NOTE_DURATION_SECONDS) * 1000,
    );
    window.setTimeout(() => {
      void audioContext.close();
    }, closeDelayMs);
  } catch {
    // Audio feedback is optional; browser autoplay or device restrictions should not interrupt practice.
  }
}

function isBrowserSpeechSupported(): boolean {
  return typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof SpeechSynthesisUtterance !== 'undefined';
}

function createSpeechVoiceOptions(voices: SpeechSynthesisVoice[]): SpeechVoiceOption[] {
  const chineseVoices = voices.filter(isChineseSpeechVoice);
  const displayVoices = chineseVoices.length > 0 ? chineseVoices : voices;
  return [
    { value: DEFAULT_SPEECH_VOICE_VALUE, label: '浏览器默认' },
    ...displayVoices.map((voice) => ({
      value: voice.voiceURI,
      label: createSpeechVoiceLabel(voice),
    })),
  ];
}

function isChineseSpeechVoice(voice: SpeechSynthesisVoice): boolean {
  return voice.lang.toLocaleLowerCase().startsWith('zh');
}

function createSpeechVoiceLabel(voice: SpeechSynthesisVoice): string {
  const localLabel = voice.localService ? '本机' : '在线';
  return `${voice.name} · ${voice.lang} · ${localLabel}`;
}

function createMasteryHelpText(masteryLabel: string): string {
  if (masteryLabel === '已掌握') {
    return `已达到稳定掌握状态，后续复习频率会降低；错题场景需连续答对 ${WRONG_MASTERED_CORRECT_STREAK} 次并达到“掌握”。`;
  }
  if (masteryLabel === '基本会') {
    return `近期答题表现好于错误压力，接近稳定掌握；错题场景连续答对 ${WRONG_BASIC_MASTERED_CORRECT_STREAK} 次会进入基本掌握。`;
  }
  if (masteryLabel === '模糊') {
    return '能识别部分答案，但正确稳定性不足，仍需要继续复习。';
  }
  if (masteryLabel === '完全不会') {
    return '已有作答记录且掌握标记为不会，系统会提高复习优先级。';
  }
  if (masteryLabel === '有印象') {
    return '暂未形成稳定正确记录，建议先看解析再复盘同类题。';
  }
  return '尚未形成作答记录，完成答题后系统会更新掌握状态。';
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

function createRetainedPracticeFilterOptions(options: PracticeFilterOption[], activeValue: string): PracticeFilterOption[] {
  if (activeValue === PRACTICE_FILTER_ALL_VALUE || options.some((option) => option.value === activeValue)) {
    return options;
  }
  return [
    ...options,
    {
      value: activeValue,
      label: `${activeValue} (0)`,
    },
  ];
}

function createRetainedPracticeTypeFilterOptions(
  options: PracticeFilterOption[],
  activeValues: string[],
): PracticeFilterOption[] {
  const retainedOptions = [...options];
  const existingValues = new Set(options.map((option) => option.value));

  for (const activeValue of activeValues) {
    if (existingValues.has(activeValue)) {
      continue;
    }
    retainedOptions.push({
      value: activeValue,
      label: `${activeValue} (0)`,
    });
  }

  return retainedOptions;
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
  activeTypeFilters: string[],
  activeDifficultyFilter: string,
  activeStatusFilter: PracticeStatusFilter,
  questionSearchKeyword: string,
): string {
  const filterTexts = [
    activeChapterFilter === PRACTICE_FILTER_ALL_VALUE ? null : `章节 ${activeChapterFilter}`,
    createPracticeTypeFilterSummary(activeTypeFilters),
    activeDifficultyFilter === PRACTICE_FILTER_ALL_VALUE ? null : `难度 ${activeDifficultyFilter}`,
    activeStatusFilter === 'all' ? null : `状态 ${PRACTICE_STATUS_FILTER_LABELS[activeStatusFilter]}`,
    questionSearchKeyword.trim() ? `搜索 "${questionSearchKeyword.trim()}"` : null,
  ].filter((filterText): filterText is string => Boolean(filterText));
  return filterTexts.length > 0 ? `已应用筛选：${filterTexts.join('、')}` : '当前未应用筛选';
}

function isQuestionVisibleByPracticeFilters(
  item: QuestionNavigationItem,
  activeChapterFilter: string,
  activeTypeFilters: string[],
  activeDifficultyFilter: string,
  activeStatusFilter: PracticeStatusFilter,
  questionSearchKeyword: string,
) {
  if (activeChapterFilter !== PRACTICE_FILTER_ALL_VALUE && item.question.chapter !== activeChapterFilter) {
    return false;
  }
  if (!isQuestionTypeVisibleByPracticeTypeFilters(item.question.type, activeTypeFilters)) {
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

export function focusExplanationContainer(
  target: HTMLDivElement | null,
  prefersReducedMotion: boolean,
): boolean {
  if (!target) {
    return false;
  }
  target.scrollIntoView(
    prefersReducedMotion
      ? EXPLANATION_REDUCED_MOTION_SCROLL_OPTIONS
      : EXPLANATION_SMOOTH_SCROLL_OPTIONS,
  );
  target.focus(EXPLANATION_FOCUS_OPTIONS);
  return true;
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
  const classNames = ['questionNumberButton', getPracticeQuestionTypeAccentClassName(item.question.type)];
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
