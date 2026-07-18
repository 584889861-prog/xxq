import type {
  PracticeMode,
  PracticeRunMode,
  PublicAppConfig,
  PublicStructuredQuestionExplanation,
} from '@xqq-study/shared';

export interface User {
  id: number;
  username: string;
}

export type UserProfilePracticeMode = Extract<PracticeMode, 'sequential' | 'random' | 'unattempted' | 'cramPack' | 'repeat'>;

export interface UserProfileSettings {
  displayName: string;
  bio: string;
  defaultPracticeMode: UserProfilePracticeMode;
  defaultPracticeRunMode: PracticeRunMode;
  defaultBatchSize: number;
  skipMasteredByDefault: boolean;
  autoAdvanceOnCorrect: boolean;
  revealAnswerOnWrong: boolean;
  dailyStudyMinutes: number;
  reviewTaskIntensity: ReviewTaskIntensity;
  reviewStudyMode: ReviewStudyMode;
  defaultExamQuestionCount: number;
  defaultExamDurationMinutes: number;
  enableDailyReminder: boolean;
  updatedAt: string;
}

export interface QuestionOption {
  key: string;
  text: string;
  html: string;
  isReference?: boolean;
  /**
   * 选项专属图片列表,正常由后端填充,前端渲染时保留字段回退
   */
  images: QuestionImage[];
}

export interface QuestionImage {
  field: string;
  url: string;
  relativePath: string;
  localPath: string;
  publicPath: string;
}

export interface QuestionState {
  questionId: number;
  isFavorite: boolean;
  isImportant: boolean;
  mastery: '掌握' | '模糊' | '不会' | null;
  reviewLevel: number;
  nextReviewAt: string | null;
  /**
   * 当前未解决的连续错误次数，答对后会重置为 0。
   */
  wrongCount: number;
  correctCount: number;
  answeredCount: number;
  lastAnsweredAt: string | null;
}

export interface StudyQuestion {
  id: number;
  questionBankExamId?: number;
  questionNumber: number;
  type: string;
  question: string;
  questionHtml: string;
  options: QuestionOption[];
  answerConstraint: string | null;
  images: QuestionImage[];
  chapter: string;
  knowledgePoint: string;
  difficulty: string;
  source: string;
  tags: string[];
  state: QuestionState;
  referenceAnswer?: string;
  answerText?: string;
  answerHtml?: string;
  explanation?: string;
  explanationHtml?: string;
  structuredExplanation?: PublicStructuredQuestionExplanation;
}

export type WrongBookCategory = 'all' | 'today' | 'repeated' | 'dueReview' | 'mastered' | 'highFrequency';
export type WrongStatus = 'new_wrong' | 'repeated_wrong' | 'due_review' | 'basic_mastered' | 'mastered' | 'high_risk';
export type WrongReasonType =
  | 'UNKNOWN_KNOWLEDGE'
  | 'MEMORY_CONFUSION'
  | 'CARELESS'
  | 'MISREAD_QUESTION'
  | 'MULTI_SELECT_MISSING'
  | 'CONCEPT_MISUNDERSTOOD'
  | 'TIME_PRESSURE';
export type WrongReasonSource = 'USER_MARKED' | 'SYSTEM_INFERRED' | 'AI_ANALYZED';

export interface WrongBookSummaryCategory {
  key: WrongBookCategory;
  title: string;
  count: number;
  description: string;
  actionMode?: PracticeMode;
}

export interface WrongBookSummary {
  totalWrongCount: number;
  todayWrongCount: number;
  repeatedWrongCount: number;
  dueReviewCount: number;
  masteredCount: number;
  highFrequencyWrongCount: number;
  categories: WrongBookSummaryCategory[];
}

export interface WrongQuestionCard {
  questionId: number;
  questionNumber: number;
  stemSummary: string;
  questionType: string;
  chapterName: string;
  knowledgePointName: string;
  wrongCount: number;
  continuousWrongCount: number;
  continuousCorrectCount: number;
  masteryLevel: number;
  wrongStatus: WrongStatus;
  reviewPriority: number;
  nextReviewAt: string | null;
  lastWrongAt: string | null;
  lastCorrectAt: string | null;
  tags: string[];
}

export interface WrongAttemptHistory {
  attemptId: number;
  submittedAnswer: string[];
  correctAnswer: string[];
  isCorrect: boolean;
  durationSeconds: number;
  source: string;
  createdAt: string;
}

export interface WrongReasonRecord {
  id: number;
  questionId: number;
  attemptId: number | null;
  reasonType: WrongReasonType;
  reasonSource: WrongReasonSource;
  createdAt: string;
}

export interface WrongBookQuestionDetail extends WrongQuestionCard {
  question: StudyQuestion;
  attemptHistory: WrongAttemptHistory[];
  reasonRecords: WrongReasonRecord[];
  recommendation: string;
}

export interface PracticeSession {
  id: number;
  mode: PracticeMode;
  questionIds: number[];
  createdAt: string;
}

export interface ExamSession {
  id: number;
  questionIds: number[];
  durationMinutes: number;
  startedAt: string;
  submittedAt: string | null;
  questionTypes: string[];
  questionTypePoints: Record<string, number>;
}

export interface ExamReport {
  examId: number;
  totalQuestions: number;
  correctCount: number;
  score: number;
  elapsedSeconds: number;
  wrongQuestionIds: number[];
  rank: number;
  totalAttempts: number;
  percentile: number;
}

export interface CategoryResponse {
  chapters: Array<{ name: string; questionCount: number; answered: number; correctRate: number }>;
  questionTypes: Array<{ type: string; questionCount: number }>;
  difficulties: Array<{ difficulty: string; questionCount: number }>;
}

export interface StatsOverview {
  totalAnswered: number;
  answeredQuestionCount: number;
  correctAnswerCount: number;
  historicalWrongAnswerCount: number;
  unresolvedWrongCount: number;
  correctRate: number;
  /**
   * 兼容旧字段，等同于 unresolvedWrongCount。
   */
  wrongCount: number;
  favoriteCount: number;
  todayAnswered: number;
  averageElapsedSeconds: number;
  dailyAnswerTrend: Array<{ date: string; answered: number; correct: number; correctRate: number }>;
  chapterAccuracy: Array<{ chapter: string; answered: number; correctRate: number }>;
  knowledgePointMastery: Array<{
    knowledgePoint: string;
    totalCount: number;
    answeredQuestionCount: number;
    answeredCount: number;
    correctRate: number;
    masteryRate: number;
    masteredCount: number;
    weakCount: number;
  }>;
  weakKnowledgePoints: Array<{ knowledgePoint: string; wrongCount: number; answered: number }>;
  weakTrainingRecommendations: WeakTrainingRecommendation[];
  examTrend: Array<{ examId: number; score: number; elapsedSeconds: number; rank: number; percentile: number; submittedAt: string }>;
  examRankingSummary: {
    totalAttempts: number;
    latestRank: number;
    latestPercentile: number;
    bestScore: number;
    averageScore: number;
  };
  highFrequencyWrongCount: number;
  streakDays: number;
  progressPercent: number;
}

export type WeakTrainingRecommendationKind = 'chapter' | 'type' | 'knowledgePoint' | 'wrongReview';

export interface WeakTrainingRecommendation {
  key: string;
  kind: WeakTrainingRecommendationKind;
  title: string;
  target: string;
  correctRate: number;
  wrongCount: number;
  answeredCount: number;
  recommendedCount: number;
  reason: string;
  actionMode: PracticeMode;
  actionExtra: Record<string, string | number | boolean>;
}

export type StudyBaseLevel = 'zero' | 'basic' | 'review';

export type StudyPlanIntensity = 'light' | 'standard' | 'sprint';

export interface GeneratedStudyPlanPhase {
  key: string;
  title: string;
  dayRange: string;
  focus: string;
}

export interface GeneratedStudyPlanPreview {
  remainingDays: number;
  totalQuestions: number;
  dailyNewQuestions: number;
  dailyReviewQuestions: number;
  dailyWrongQuestions: number;
  mockExamEveryDays: number;
  estimatedMinutes: number;
  strategyLabel: string;
  phaseSummary: GeneratedStudyPlanPhase[];
}

export interface StudyPlan {
  examName: string;
  questionBankId: number;
  examDate: string;
  dailyGoal: number;
  targetScore: number;
  reminderTime: string | null;
  totalQuestions: number;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
  generatedPlan: GeneratedStudyPlanPreview;
  updatedAt: string;
}

export interface TodayStudyTask {
  examName: string;
  targetScore: number;
  dailyQuestionGoal: number;
  remainingDays: number;
  isSprintMode: boolean;
  goalProgress: StudyGoalProgress;
  currentStage: StudyGoalStageProgress;
  scorePrediction: StudyGoalScorePrediction;
  achievementAdvice: StudyGoalAdviceItem[];
  adjustmentSuggestion: StudyPlanAdjustmentSuggestion;
  todayTaskProgressPercent: number;
  todayEstimatedMinutes: number;
  priorityTaskIds: string[];
  recommendedTodayAction: TodayTaskAction;
  todayDueCount: number;
  todayAnsweredCount: number;
  yesterdayAnsweredCount: number;
  unattemptedCount: number;
  wrongCount: number;
  highFrequencyCount: number;
  highFrequencyWrongCount: number;
  cramPackCount: number;
  examCount: number;
  todayExamCount: number;
  dailyTasks: DailyTaskItem[];
  sprintPlan: StudySprintPlan;
  forgettingReminderPlan: ForgettingReminderPlan;
  catchUpPlan: StudyCatchUpPlan;
  loopSteps: StudyLoopStep[];
  phases: string[];
  summary: string;
}

export interface StudyGoalProgress {
  totalQuestions: number;
  answeredQuestionCount: number;
  firstRoundCompletionRate: number;
  masteredQuestionCount: number;
  masteredRate: number;
  historicalWrongQuestionCount: number;
  wrongMasteryRate: number;
  reviewCompletionRate: number;
  mockExamCount: number;
  unresolvedWrongCount: number;
}

export interface StudyGoalStageProgress {
  key: 'first_round' | 'wrong_review' | 'mock_exam' | 'sprint' | 'final_light';
  title: string;
  description: string;
  objectives: string[];
  progressText: string;
  progressPercent: number;
  estimatedDaysToComplete: number;
}

export interface StudyGoalScorePrediction {
  lowerScore: number;
  upperScore: number;
  targetScore: number;
  gapText: string;
  confidenceLabel: string;
  factors: string[];
}

export interface StudyGoalAdviceItem {
  key: string;
  title: string;
  description: string;
  actionMode?: PracticeMode;
  actionTarget?: 'exam' | 'plan';
  actionExtra?: Record<string, string | number | boolean>;
}

export interface StudyPlanAdjustmentSuggestion {
  isActive: boolean;
  key: string;
  title: string;
  summary: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
  changes: Array<{
    label: string;
    before: string;
    after: string;
  }>;
  actions: Array<{
    key: string;
    label: string;
    actionType: 'keep' | 'light' | 'reset' | 'sprint';
  }>;
}

export interface TodayTaskAction {
  title: string;
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionExtra?: Record<string, string | number | boolean>;
  actionRunMode?: PracticeRunMode;
}

export type ReviewTaskIntensity = 'quick' | 'standard' | 'complete';

export type ReviewStudyMode = 'answer' | 'memorize' | 'mixed';

export type ReviewTaskPackKey = 'highRisk' | 'overdue' | 'dueToday' | 'masteredCheck';

export type ReviewQuestionStatus = 'high_risk' | 'overdue' | 'due_today' | 'mastered_check';

export type PracticeActionExtraValue = string | number | boolean | number[];

export type PracticeActionExtra = Record<string, PracticeActionExtraValue>;

export interface TodayReviewQuestionItem {
  questionId: number;
  questionNumber: number;
  stemSummary: string;
  questionType: string;
  chapterName: string;
  knowledgePointName: string;
  tags: string[];
  mastery: QuestionState['mastery'];
  reviewLevel: number;
  wrongCount: number;
  totalWrongCount: number;
  reviewStatus: ReviewQuestionStatus;
  priority: number;
  reason: string;
  nextReviewAt: string | null;
  lastAnsweredAt: string | null;
  lastWrongAt: string | null;
  suggestedRunMode: PracticeRunMode;
}

export interface TodayReviewTaskPack {
  key: ReviewTaskPackKey;
  title: string;
  description: string;
  totalCount: number;
  selectedCount: number;
  estimatedMinutes: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
  actionMode: PracticeMode;
  actionRunMode: PracticeRunMode;
  actionExtra: PracticeActionExtra;
  questions: TodayReviewQuestionItem[];
}

export interface TodayReviewPlan {
  examName: string;
  targetScore: number;
  remainingDays: number;
  intensity: ReviewTaskIntensity;
  mode: ReviewStudyMode;
  totalReviewCount: number;
  selectedReviewCount: number;
  quickReviewCount: number;
  completeReviewCount: number;
  estimatedMinutes: number;
  compressionNotice: string | null;
  summary: string;
  suggestedMode: ReviewStudyMode;
  recommendedActionMode: PracticeMode;
  recommendedActionRunMode: PracticeRunMode;
  recommendedActionExtra: PracticeActionExtra;
  packs: TodayReviewTaskPack[];
  topQuestions: TodayReviewQuestionItem[];
}

export type DailyTaskType = 'NEW_QUESTION' | 'REVIEW' | 'WRONG_RETRY' | 'MOCK_EXAM' | 'WEAK_POINT' | 'FAVORITE';

export type DailyTaskPriority = 'high' | 'medium' | 'low';

export type DailyTaskStatus = 'pending' | 'in_progress' | 'completed' | 'expired' | 'skipped';

export interface DailyTaskItem {
  id: string;
  taskDate: string;
  taskType: DailyTaskType;
  title: string;
  description: string;
  totalCount: number;
  completedCount: number;
  estimatedMinutes: number;
  priority: DailyTaskPriority;
  status: DailyTaskStatus;
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionExtra?: Record<string, string | number | boolean>;
}

export interface ForgettingReminderPlan {
  summary: string;
  urgentCount: number;
  items: ForgettingReminderItem[];
}

export interface ForgettingReminderItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionRunMode?: PracticeRunMode;
}

export interface StudySprintPlan {
  isActive: boolean;
  remainingDays: number;
  adjustedNewQuestionGoal: number;
  wrongQuestionGoal: number;
  highFrequencyQuestionGoal: number;
  reviewQuestionGoal: number;
  cramPackGoal: number;
  mockExamGoal: number;
  compressedLowValueCount: number;
  summary: string;
  items: StudySprintPlanItem[];
}

export interface StudySprintPlanItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionRunMode?: PracticeRunMode;
}

export interface StudyCatchUpPlan {
  missedQuestionCount: number;
  sourceDate: string;
  spreadDays: number;
  extraPerDay: number;
  adjustedNewQuestionGoal: number;
  deferredLowPriorityCount: number;
  priorityReviewCount: number;
  retainedHighFrequencyWrongCount: number;
  weekendCatchUpCount: number;
  summary: string;
  items: StudyCatchUpItem[];
}

export interface StudyCatchUpItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
}

export interface StudyLoopStep {
  key: string;
  title: string;
  description: string;
  status: 'done' | 'active' | 'upcoming';
  metric: string;
  actionLabel: string;
  actionMode?: PracticeMode;
  actionTarget?: 'plan' | 'exam';
}

export interface QuestionInteraction {
  id: number;
  questionId: number;
  userId: number;
  content: string;
  createdAt: string;
}

export interface QuestionInteractions {
  notes: QuestionInteraction[];
  feedback: QuestionInteraction[];
  comments: QuestionInteraction[];
}

export type { PublicAppConfig };

type AuthExpiredListener = (message: string) => void;
type ClientJsonRequestCache = Map<string, { fetchedAt: number; promise: Promise<unknown> }>;

declare global {
  interface Window {
    __xqqStudyJsonRequestCache__?: ClientJsonRequestCache;
  }
}

const AUTH_EXPIRED_STATUS = 401;
const DEFAULT_HTTP_METHOD = 'GET';
// 前端内部取消哨兵；浏览器 AbortError 通常不会携带真实 HTTP 499 响应。
const REQUEST_ABORTED_STATUS = 499;
const AUTH_EXPIRED_MESSAGE = '登录已过期，请重新登录';
const REQUEST_ABORTED_MESSAGE = '请求已取消';
const DEFAULT_REQUEST_FAILURE_MESSAGE = '请求失败';
const STREAM_REQUEST_FAILURE_MESSAGE = '流式请求失败';
const NETWORK_REQUEST_FAILURE_STATUS = 0;
const JSON_CONTENT_TYPE_KEYWORD = 'application/json';
const ERROR_TEXT_PREVIEW_MAX_LENGTH = 180;
const AUTH_STATUS_SILENT_PATHS = new Set(['/api/auth/login', '/api/auth/logout', '/api/auth/me']);
const CLIENT_CACHEABLE_PATHS = new Set(['/api/config']);
const CLIENT_JSON_CACHE_TTL_MS: Readonly<Record<string, number>> = {
  '/api/auth/me': 5_000,
  '/api/config': 5 * 60_000,
};
const authExpiredListeners = new Set<AuthExpiredListener>();
const fallbackClientJsonRequestCache: ClientJsonRequestCache = new Map();

export class ApiRequestError extends Error {
  readonly cause?: unknown;

  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
    options: { cause?: unknown } = {}
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.cause = options.cause;
  }
}

export function subscribeAuthExpired(listener: AuthExpiredListener): () => void {
  authExpiredListeners.add(listener);
  return () => {
    authExpiredListeners.delete(listener);
  };
}

export function clearClientJsonRequestCache(): void {
  getClientJsonRequestCache().clear();
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cachedRequest = getCachedJsonRequest<T>(path, init);
  if (cachedRequest) {
    return cachedRequest;
  }

  return requestJson<T>(path, init);
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetchWithApiError(path, init, DEFAULT_REQUEST_FAILURE_MESSAGE);

  if (!response.ok) {
    const errorBody = await readResponseErrorBody(response, DEFAULT_REQUEST_FAILURE_MESSAGE);
    const responseErrorMessage = getErrorMessage(errorBody, DEFAULT_REQUEST_FAILURE_MESSAGE);
    const errorMessage = createResponseErrorMessage(path, init, DEFAULT_REQUEST_FAILURE_MESSAGE, response.status, errorBody);
    if (response.status === AUTH_EXPIRED_STATUS && !AUTH_STATUS_SILENT_PATHS.has(path)) {
      notifyAuthExpired(getAuthExpiredNotificationMessage(responseErrorMessage, DEFAULT_REQUEST_FAILURE_MESSAGE));
    }
    throw new ApiRequestError(errorMessage, response.status, errorBody);
  }

  const responseBody = await response.json() as T;
  invalidateClientJsonCacheAfterRequest(path, init);
  return responseBody;
}

export async function apiStreamText(
  path: string,
  init: RequestInit = {},
  onContent?: (content: string) => void
): Promise<string> {
  const response = await fetchWithApiError(path, {
    ...init,
    headers: {
      Accept: 'text/event-stream',
      ...(init.headers ?? {}),
    },
  }, STREAM_REQUEST_FAILURE_MESSAGE);

  if (!response.ok) {
    const errorBody = await readResponseErrorBody(response, STREAM_REQUEST_FAILURE_MESSAGE);
    const responseErrorMessage = getErrorMessage(errorBody, STREAM_REQUEST_FAILURE_MESSAGE);
    const errorMessage = createResponseErrorMessage(path, init, STREAM_REQUEST_FAILURE_MESSAGE, response.status, errorBody);
    if (response.status === AUTH_EXPIRED_STATUS && !AUTH_STATUS_SILENT_PATHS.has(path)) {
      notifyAuthExpired(getAuthExpiredNotificationMessage(responseErrorMessage, STREAM_REQUEST_FAILURE_MESSAGE));
    }
    throw new ApiRequestError(errorMessage, response.status, errorBody);
  }

  if (!response.body) {
    throw new ApiRequestError(STREAM_REQUEST_FAILURE_MESSAGE, response.status, null);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bufferedText = '';
  let streamedContent = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      bufferedText += decoder.decode(value, { stream: !done });
      const rawEvents = bufferedText.split(/\r?\n\r?\n/u);
      bufferedText = rawEvents.pop() ?? '';

      for (const rawEvent of rawEvents) {
        const shouldStop = consumeServerSentEvent(rawEvent, (chunk) => {
          streamedContent += chunk;
          onContent?.(streamedContent);
        });
        if (shouldStop) {
          return streamedContent;
        }
      }

      if (done) {
        break;
      }
    }

    if (bufferedText.trim()) {
      consumeServerSentEvent(bufferedText, (chunk) => {
        streamedContent += chunk;
        onContent?.(streamedContent);
      });
    }

    return streamedContent;
  } catch (error) {
    if (isAbortError(error)) {
      throw new ApiRequestError(REQUEST_ABORTED_MESSAGE, REQUEST_ABORTED_STATUS, null, { cause: error });
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function fetchWithApiError(path: string, init: RequestInit, fallbackMessage: string): Promise<Response> {
  try {
    return await fetch(path, {
      ...init,
      credentials: 'include',
      cache: CLIENT_CACHEABLE_PATHS.has(path) ? 'default' : 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new ApiRequestError(REQUEST_ABORTED_MESSAGE, REQUEST_ABORTED_STATUS, null, { cause: error });
    }
    throw new ApiRequestError(
      createNetworkErrorMessage(path, init, fallbackMessage, error),
      NETWORK_REQUEST_FAILURE_STATUS,
      null,
      { cause: error },
    );
  }
}

function getCachedJsonRequest<T>(path: string, init: RequestInit): Promise<T> | null {
  const cacheTtlMs = CLIENT_JSON_CACHE_TTL_MS[path];
  if (!cacheTtlMs || !canUseClientJsonCache(init)) {
    return null;
  }

  const now = Date.now();
  const clientJsonRequestCache = getClientJsonRequestCache();
  const cachedRequest = clientJsonRequestCache.get(path);
  if (cachedRequest && now - cachedRequest.fetchedAt < cacheTtlMs) {
    return cachedRequest.promise as Promise<T>;
  }

  const requestPromise = requestJson<T>(path, init)
    .catch((error) => {
      clientJsonRequestCache.delete(path);
      throw error;
    });
  clientJsonRequestCache.set(path, {
    fetchedAt: now,
    promise: requestPromise,
  });
  return requestPromise;
}

function canUseClientJsonCache(init: RequestInit): boolean {
  return Boolean(
    getRequestMethod(init) === DEFAULT_HTTP_METHOD
    && init.body === undefined
  );
}

function getRequestMethod(init: RequestInit): string {
  return (init.method ?? DEFAULT_HTTP_METHOD).toUpperCase();
}

function invalidateClientJsonCacheAfterRequest(path: string, init: RequestInit): void {
  if (getRequestMethod(init) === DEFAULT_HTTP_METHOD) {
    return;
  }

  if (path === '/api/auth/login' || path === '/api/auth/logout') {
    getClientJsonRequestCache().delete('/api/auth/me');
  }
}

function getClientJsonRequestCache(): ClientJsonRequestCache {
  if (typeof window === 'undefined') {
    return fallbackClientJsonRequestCache;
  }

  window.__xqqStudyJsonRequestCache__ ??= new Map();
  return window.__xqqStudyJsonRequestCache__;
}

async function readResponseErrorBody(response: Response, fallbackMessage: string): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes(JSON_CONTENT_TYPE_KEYWORD)) {
    return response.json().catch(() => ({ message: fallbackMessage }));
  }

  const responseText = await response.text().catch(() => '');
  const normalizedText = normalizeResponseErrorText(responseText);
  return { message: normalizedText || fallbackMessage };
}

function normalizeResponseErrorText(responseText: string): string {
  const trimmedResponseText = responseText.trim();
  if (!trimmedResponseText || trimmedResponseText.startsWith('<')) {
    return '';
  }

  return trimmedResponseText.slice(0, ERROR_TEXT_PREVIEW_MAX_LENGTH);
}

function getErrorMessage(errorBody: unknown, fallbackMessage = DEFAULT_REQUEST_FAILURE_MESSAGE): string {
  if (isErrorBody(errorBody) && errorBody.message.trim().length > 0) {
    return errorBody.message;
  }

  return fallbackMessage;
}

function createResponseErrorMessage(
  path: string,
  init: RequestInit,
  fallbackMessage: string,
  status: number,
  errorBody: unknown,
): string {
  const responseErrorMessage = getErrorMessage(errorBody, fallbackMessage);
  const requestContext = `${getRequestMethod(init)} ${path}，HTTP ${status}`;
  return `${responseErrorMessage}（${requestContext}）`;
}

function createNetworkErrorMessage(path: string, init: RequestInit, fallbackMessage: string, error: unknown): string {
  const requestContext = `${getRequestMethod(init)} ${path}`;
  const causeMessage = error instanceof Error ? error.message.trim() : '';
  if (!causeMessage) {
    return `${fallbackMessage}（${requestContext}，网络异常）`;
  }

  return `${fallbackMessage}（${requestContext}，网络异常：${causeMessage}）`;
}

function getAuthExpiredNotificationMessage(responseErrorMessage: string, fallbackMessage: string): string {
  return responseErrorMessage === fallbackMessage ? AUTH_EXPIRED_MESSAGE : responseErrorMessage;
}

function consumeServerSentEvent(rawEvent: string, onChunk: (chunk: string) => void): boolean {
  const event = parseServerSentEvent(rawEvent);
  if (!event) {
    return false;
  }

  if (event.eventName === 'done') {
    return true;
  }

  if (event.eventName === 'error') {
    const errorBody = parseEventData(event.data);
    throw new ApiRequestError(getErrorMessage(errorBody, STREAM_REQUEST_FAILURE_MESSAGE), 500, errorBody);
  }

  if (event.eventName === 'chunk') {
    const eventBody = parseEventData(event.data);
    if (isStreamChunkBody(eventBody)) {
      onChunk(eventBody.content);
    }
  }

  return false;
}

function parseServerSentEvent(rawEvent: string): { eventName: string; data: string } | null {
  const dataLines: string[] = [];
  let eventName = 'message';

  for (const line of rawEvent.split(/\r?\n/u)) {
    if (!line || line.startsWith(':')) {
      continue;
    }

    const separatorIndex = line.indexOf(':');
    const fieldName = separatorIndex === -1 ? line : line.slice(0, separatorIndex);
    let fieldValue = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1);
    if (fieldValue.startsWith(' ')) {
      fieldValue = fieldValue.slice(1);
    }

    if (fieldName === 'event') {
      eventName = fieldValue;
    }
    if (fieldName === 'data') {
      dataLines.push(fieldValue);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return {
    eventName,
    data: dataLines.join('\n'),
  };
}

function parseEventData(data: string): unknown {
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return { message: STREAM_REQUEST_FAILURE_MESSAGE };
  }
}

function isStreamChunkBody(value: unknown): value is { content: string } {
  return Boolean(
    value
    && typeof value === 'object'
    && 'content' in value
    && typeof (value as { content: unknown }).content === 'string'
  );
}

function isErrorBody(value: unknown): value is { message: string } {
  return Boolean(
    value
    && typeof value === 'object'
    && 'message' in value
    && typeof (value as { message: unknown }).message === 'string'
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function notifyAuthExpired(message: string): void {
  for (const listener of authExpiredListeners) {
    listener(message || AUTH_EXPIRED_MESSAGE);
  }
}
