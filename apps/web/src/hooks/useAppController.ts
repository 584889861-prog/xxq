
import { useEffect, useRef, useState } from 'react';
import {
  ApiRequestError,
  apiRequest,
  clearClientJsonRequestCache,
  subscribeAuthExpired,
  type CategoryResponse,
  type ExamSession,
  type PracticeSession,
  type PublicAppConfig,
  type StatsOverview,
  type StudyQuestion,
  type User,
  type UserProfileSettings,
} from '../api/client';
import { AUTH_EXPIRED_MESSAGE_DURATION_SECONDS, AUTH_EXPIRED_MESSAGE_KEY } from '../appConstants';
import { EXAM_CONSTANTS, PRACTICE_LIMITS } from '../constants';
import type { ExamStartOptions, ExamState, PracticeMode, PracticeRunMode, PracticeState, ViewName } from '../types';
import { loadSavedPracticeSettings } from '../utils/practiceSettings';
import {
  resolveDefaultQuestionBankId,
  resolveProductConfig,
} from '../utils/productConfig';
import {
  beginScopedRequest,
  isScopedRequestCurrent,
  RequestGenerationTracker,
} from '../utils/requestGeneration';
import { useAppFeedback } from './useAppFeedback';

export { resolveDefaultQuestionBank, resolveDefaultQuestionBankId } from '../utils/productConfig';

interface UseAppControllerOptions {
  onViewChange?: (viewName: ViewName) => void;
}

interface DashboardSnapshot {
  stats: StatsOverview;
  categories: CategoryResponse;
}

interface DashboardRefreshOptions {
  force?: boolean;
}

interface AuthenticatedAppSnapshot extends DashboardSnapshot {
  publicConfig: PublicAppConfig;
  profileSettings: UserProfileSettings | null;
  user: User;
}

interface BootstrapAppSnapshot {
  publicConfig: PublicAppConfig | null;
  publicConfigErrorMessage: string;
  profileSettings: UserProfileSettings | null;
  user: User | null;
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
}

interface BootstrapAppRuntimeCache {
  generation: number;
  promise: Promise<BootstrapAppSnapshot> | null;
  snapshot: BootstrapAppSnapshot | null;
  fetchedAt: number;
  requestedAt: number;
}

interface DashboardSnapshotRuntimeCache {
  generation: number;
  promise: Promise<DashboardSnapshot> | null;
  snapshot: DashboardSnapshot | null;
  fetchedAt: number;
}

declare global {
  interface Window {
    __xqqStudyBootstrapCache__?: BootstrapAppRuntimeCache;
    __xqqStudyDashboardCache__?: DashboardSnapshotRuntimeCache;
  }
}

const BOOTSTRAP_SNAPSHOT_STALE_MS = 30_000;
const BOOTSTRAP_RETRY_COOLDOWN_MS = 5_000;
const DASHBOARD_SNAPSHOT_STALE_MS = 8_000;
const INITIAL_RUNTIME_CACHE_GENERATION = 0;

const fallbackBootstrapCache: BootstrapAppRuntimeCache = {
  generation: INITIAL_RUNTIME_CACHE_GENERATION,
  promise: null,
  snapshot: null,
  fetchedAt: 0,
  requestedAt: 0,
};
const fallbackDashboardCache: DashboardSnapshotRuntimeCache = {
  generation: INITIAL_RUNTIME_CACHE_GENERATION,
  promise: null,
  snapshot: null,
  fetchedAt: 0,
};

export function useAppController({ onViewChange }: UseAppControllerOptions = {}) {
  const { message } = useAppFeedback();
  const userSessionRequestTrackerRef = useRef<RequestGenerationTracker | null>(null);
  const practiceRequestTrackerRef = useRef<RequestGenerationTracker | null>(null);
  const examRequestTrackerRef = useRef<RequestGenerationTracker | null>(null);
  const dashboardRequestTrackerRef = useRef<RequestGenerationTracker | null>(null);
  userSessionRequestTrackerRef.current ??= new RequestGenerationTracker();
  practiceRequestTrackerRef.current ??= new RequestGenerationTracker();
  examRequestTrackerRef.current ??= new RequestGenerationTracker();
  dashboardRequestTrackerRef.current ??= new RequestGenerationTracker();
  const userSessionRequestTracker = userSessionRequestTrackerRef.current;
  const practiceRequestTracker = practiceRequestTrackerRef.current;
  const examRequestTracker = examRequestTrackerRef.current;
  const dashboardRequestTracker = dashboardRequestTrackerRef.current;
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryResponse | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicAppConfig | null>(null);
  const [publicConfigErrorMessage, setPublicConfigErrorMessage] = useState('');
  const [profileSettings, setProfileSettings] = useState<UserProfileSettings | null>(null);
  const [practiceState, setPracticeState] = useState<PracticeState | null>(null);
  const [examState, setExamState] = useState<ExamState | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isStartingPractice, setIsStartingPractice] = useState(false);
  const [pendingPracticeTitle, setPendingPracticeTitle] = useState('');
  const [pendingPracticeView, setPendingPracticeView] = useState<ViewName | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => subscribeAuthExpired((authMessage) => {
    clearSessionState(authMessage);
    message.warning({
      key: AUTH_EXPIRED_MESSAGE_KEY,
      content: authMessage,
      duration: AUTH_EXPIRED_MESSAGE_DURATION_SECONDS,
    });
  }), [message]);

  useEffect(() => {
    let isDisposed = false;
    const bootstrapUserSessionGeneration = userSessionRequestTracker.getCurrentGeneration();

    async function bootstrapApp() {
      try {
        const snapshot = await getBootstrapAppSnapshot();
        if (!isDisposed && userSessionRequestTracker.isCurrent(bootstrapUserSessionGeneration)) {
          setPublicConfig(snapshot.publicConfig);
          setPublicConfigErrorMessage(snapshot.publicConfigErrorMessage);
          setProfileSettings(snapshot.profileSettings);
          setUser(snapshot.user);
          setStats(snapshot.stats);
          setCategories(snapshot.categories);
        }
      } catch (error) {
        console.error('Bootstrap application failed', error);
        if (!isDisposed && userSessionRequestTracker.isCurrent(bootstrapUserSessionGeneration)) {
          setErrorMessage(error instanceof Error ? error.message : '初始化失败，请稍后重试');
        }
      } finally {
        if (!isDisposed && userSessionRequestTracker.isCurrent(bootstrapUserSessionGeneration)) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapApp();

    return () => {
      isDisposed = true;
    };
  }, []);

  async function refreshDashboard(options: DashboardRefreshOptions = { force: true }) {
    const requestGeneration = beginScopedRequest(userSessionRequestTracker, dashboardRequestTracker);
    try {
      const resolvedPublicConfig = publicConfig ?? resolveProductConfig(await apiRequest<unknown>('/api/config')).config;
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        return;
      }
      if (!publicConfig) {
        setPublicConfig(resolvedPublicConfig);
      }
      const dashboardSnapshot = await getDashboardSnapshot(options, resolvedPublicConfig);
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        return;
      }
      setStats(dashboardSnapshot.stats);
      setCategories(dashboardSnapshot.categories);
    } catch (error) {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        throw error;
      }
    }
  }

  async function handleLogin(username: string, password: string) {
    const loginUserSessionGeneration = clearSessionState('', null);
    setErrorMessage('');
    setIsLoading(true);
    try {
      await completeLoginSession({
        authenticate: () => apiRequest<{ user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }),
        loadPublicConfig: () => apiRequest<unknown>('/api/config'),
        loadProfileSettings: () => apiRequest<{ settings: UserProfileSettings }>('/api/profile/settings'),
        loadDashboard: (resolvedPublicConfig) => getDashboardSnapshot({ force: true }, resolvedPublicConfig),
        publish: (snapshot) => {
          if (!userSessionRequestTracker.isCurrent(loginUserSessionGeneration)) {
            return;
          }
          setPublicConfig(snapshot.publicConfig);
          setPublicConfigErrorMessage('');
          setProfileSettings(snapshot.profileSettings);
          setStats(snapshot.stats);
          setCategories(snapshot.categories);
          setUser(snapshot.user);
        },
      });
    } catch (error) {
      if (userSessionRequestTracker.isCurrent(loginUserSessionGeneration)) {
        throw error;
      }
    } finally {
      if (userSessionRequestTracker.isCurrent(loginUserSessionGeneration)) {
        setIsLoading(false);
      }
    }
  }

  async function retryPublicConfig() {
    const requestGeneration = beginScopedRequest(userSessionRequestTracker, dashboardRequestTracker);
    setIsLoading(true);
    clearClientJsonRequestCache();
    try {
      const resolvedPublicConfig = resolveProductConfig(await apiRequest<unknown>('/api/config')).config;
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        return;
      }
      setPublicConfig(resolvedPublicConfig);
      setPublicConfigErrorMessage('');
      if (user) {
        const [profileSettingsResult, dashboardResult] = await Promise.allSettled([
          apiRequest<{ settings: UserProfileSettings }>('/api/profile/settings'),
          getDashboardSnapshot({ force: true }, resolvedPublicConfig),
        ]);
        if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
          return;
        }
        if (profileSettingsResult.status === 'fulfilled') {
          setProfileSettings(profileSettingsResult.value.settings);
        }
        if (dashboardResult.status === 'fulfilled') {
          setStats(dashboardResult.value.stats);
          setCategories(dashboardResult.value.categories);
        } else {
          setErrorMessage(getErrorMessage(dashboardResult.reason, '工作台数据加载失败'));
        }
      }
    } catch (error) {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        setPublicConfig(null);
        setPublicConfigErrorMessage(getErrorMessage(error, '人工智能训练师题库配置加载失败'));
      }
    } finally {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, dashboardRequestTracker)) {
        setIsLoading(false);
      }
    }
  }

  async function handleLogout() {
    setMobileMenuOpen(false);
    clearSessionState('', null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        return;
      }
      console.error('Logout request failed after local session was cleared', error);
    }
  }

  function clearSessionState(nextErrorMessage = '', nextViewName: ViewName | null = 'dashboard'): number {
    const nextUserSessionGeneration = userSessionRequestTracker.advanceGeneration();
    resetBootstrapAppSnapshot();
    setUser(null);
    setPracticeState(null);
    setExamState(null);
    setStats(null);
    setCategories(null);
    setProfileSettings(null);
    setIsStartingPractice(false);
    setPendingPracticeTitle('');
    setPendingPracticeView(null);
    setMobileMenuOpen(false);
    setErrorMessage(nextErrorMessage);
    if (nextViewName) {
      onViewChange?.(nextViewName);
    }
    return nextUserSessionGeneration;
  }

  function openView(viewName: ViewName) {
    setMobileMenuOpen(false);
    onViewChange?.(viewName);
  }

  function clearPracticeState() {
    practiceRequestTracker.advanceGeneration();
    setPracticeState(null);
    setIsStartingPractice(false);
    setPendingPracticeTitle('');
    setPendingPracticeView(null);
  }

  async function startPractice(mode: PracticeMode, title: string, extra: Record<string, unknown> = {}, runMode: PracticeRunMode = 'normal') {
    const requestGeneration = beginScopedRequest(userSessionRequestTracker, practiceRequestTracker);
    setErrorMessage('');
    setMobileMenuOpen(false);
    let viewName: ViewName = 'practice';
    if (mode === 'wrong') {
      viewName = 'wrong';
    } else if (mode === 'favorite') {
      viewName = 'favorite';
    }
    setPendingPracticeTitle(title);
    setPendingPracticeView(viewName);
    setIsStartingPractice(true);
    onViewChange?.(viewName);
    const defaultPracticeLimit = getDefaultPracticeLimit(
      mode,
      publicConfig,
      profileSettings,
      loadSavedPracticeSettings()?.batchSize,
    );
    try {
      const response = await apiRequest<{ session: PracticeSession; questions?: StudyQuestion[] }>('/api/practice/sessions', {
        method: 'POST',
        body: JSON.stringify({ mode, limit: defaultPracticeLimit, ...extra }),
      });
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, practiceRequestTracker)) {
        return;
      }
      const questions = response.questions ?? await fetchPracticeSessionQuestions(response.session.id);
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, practiceRequestTracker)) {
        return;
      }
      setPracticeState({ session: response.session, questions, title, runMode });
    } catch (error) {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, practiceRequestTracker)) {
        throw error;
      }
    } finally {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, practiceRequestTracker)) {
        setIsStartingPractice(false);
        setPendingPracticeTitle('');
        setPendingPracticeView(null);
      }
    }
  }

  async function startExam(options: ExamStartOptions = {}) {
    const requestGeneration = beginScopedRequest(userSessionRequestTracker, examRequestTracker);
    setErrorMessage('');
    setMobileMenuOpen(false);
    try {
      const response = await apiRequest<{ exam: ExamSession; questions: StudyQuestion[] }>('/api/exams', {
        method: 'POST',
        body: JSON.stringify({
          questionCount: options.questionCount ?? profileSettings?.defaultExamQuestionCount ?? EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
          durationMinutes: options.durationMinutes ?? profileSettings?.defaultExamDurationMinutes ?? EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
          questionTypes: options.questionTypes,
          questionTypePoints: options.questionTypePoints,
        }),
      });
      if (!isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, examRequestTracker)) {
        return;
      }
      setExamState({ exam: response.exam, questions: response.questions, report: null });
      onViewChange?.('exam');
    } catch (error) {
      if (isScopedRequestCurrent(requestGeneration, userSessionRequestTracker, examRequestTracker)) {
        throw error;
      }
    }
  }

  async function activateNavigation(viewName: ViewName) {
    if (viewName === 'practice') {
      const profilePracticeMode = profileSettings?.defaultPracticeMode ?? 'sequential';
      const profilePracticeRunMode = profileSettings?.defaultPracticeRunMode ?? 'normal';
      const profilePracticeExtra = profileSettings?.skipMasteredByDefault ? { skipMastered: true } : {};
      await startPractice(profilePracticeMode, getProfilePracticeTitle(profilePracticeMode), profilePracticeExtra, profilePracticeRunMode);
      return;
    }

    if (viewName === 'wrong') {
      clearPracticeState();
      openView(viewName);
      return;
    }

    if (viewName === 'favorite') {
      clearPracticeState();
      openView(viewName);
      return;
    }

    if (viewName === 'exam') {
      if (examState && !examState.report) {
        openView(viewName);
        return;
      }
      setExamState(null);
      openView(viewName);
      return;
    }

    openView(viewName);
  }

  return {
    user,
    stats,
    categories,
    publicConfig,
    publicConfigErrorMessage,
    profileSettings,
    practiceState,
    examState,
    darkMode,
    mobileMenuOpen,
    isLoading,
    isStartingPractice,
    pendingPracticeTitle,
    pendingPracticeView,
    errorMessage,
    setExamState,
    setErrorMessage,
    refreshDashboard,
    retryPublicConfig,
    setProfileSettings,
    handleLogin,
    handleLogout,
    openView,
    startPractice,
    startExam,
    activateNavigation,
    clearPracticeState,
    toggleDarkMode: () => setDarkMode((value) => !value),
  };
}

function getBootstrapAppSnapshot(): Promise<BootstrapAppSnapshot> {
  const cache = getBootstrapCache();
  const now = Date.now();
  if (cache.snapshot && now - cache.fetchedAt < BOOTSTRAP_SNAPSHOT_STALE_MS) {
    return Promise.resolve(cache.snapshot);
  }
  if (cache.promise && now - cache.requestedAt < BOOTSTRAP_RETRY_COOLDOWN_MS) {
    return cache.promise;
  }
  if (!cache.promise) {
    const cacheGeneration = cache.generation;
    cache.requestedAt = now;
    let requestPromise: Promise<BootstrapAppSnapshot>;
    requestPromise = fetchBootstrapAppSnapshot()
      .then((snapshot) => {
        if (cache.generation === cacheGeneration) {
          cache.snapshot = snapshot;
          cache.fetchedAt = Date.now();
        }
        return snapshot;
      })
      .finally(() => {
        if (cache.generation === cacheGeneration && cache.promise === requestPromise) {
          cache.promise = null;
        }
      });
    cache.promise = requestPromise;
  }
  return cache.promise;
}

async function fetchBootstrapAppSnapshot(): Promise<BootstrapAppSnapshot> {
  return loadBootstrapAppSnapshot({
    loadPublicConfig: () => apiRequest<unknown>('/api/config'),
    loadSession: () => apiRequest<{ user: User | null }>('/api/auth/me'),
    loadProfileSettings: () => apiRequest<{ settings: UserProfileSettings }>('/api/profile/settings'),
    loadDashboard: (resolvedPublicConfig) => getDashboardSnapshot({ force: false }, resolvedPublicConfig),
  });
}

export async function loadBootstrapAppSnapshot(input: {
  loadPublicConfig: () => Promise<unknown>;
  loadSession: () => Promise<{ user: User | null }>;
  loadProfileSettings: () => Promise<{ settings: UserProfileSettings }>;
  loadDashboard: (publicConfig: PublicAppConfig) => Promise<DashboardSnapshot>;
}): Promise<BootstrapAppSnapshot> {
  const [publicConfigResult, sessionResult] = await Promise.allSettled([
    input.loadPublicConfig(),
    input.loadSession(),
  ]);
  const user = sessionResult.status === 'fulfilled' ? sessionResult.value.user : null;
  if (publicConfigResult.status === 'rejected') {
    return createPublicConfigFailureSnapshot(user, publicConfigResult.reason);
  }

  let publicConfig: PublicAppConfig;
  try {
    publicConfig = resolveProductConfig(publicConfigResult.value).config;
  } catch (error) {
    return createPublicConfigFailureSnapshot(user, error);
  }
  if (!user) {
    return {
      publicConfig,
      publicConfigErrorMessage: '',
      profileSettings: null,
      user: null,
      stats: null,
      categories: null,
    };
  }

  const [profileSettingsResult, dashboardResult] = await Promise.allSettled([
    input.loadProfileSettings(),
    input.loadDashboard(publicConfig),
  ]);
  return {
    publicConfig,
    publicConfigErrorMessage: '',
    profileSettings: profileSettingsResult.status === 'fulfilled' ? profileSettingsResult.value.settings : null,
    user,
    stats: dashboardResult.status === 'fulfilled' ? dashboardResult.value.stats : null,
    categories: dashboardResult.status === 'fulfilled' ? dashboardResult.value.categories : null,
  };
}

export async function completeLoginSession(input: {
  authenticate: () => Promise<{ user: User }>;
  loadPublicConfig: () => Promise<unknown>;
  loadProfileSettings: () => Promise<{ settings: UserProfileSettings }>;
  loadDashboard: (publicConfig: PublicAppConfig) => Promise<DashboardSnapshot>;
  publish: (snapshot: AuthenticatedAppSnapshot) => void;
}): Promise<void> {
  const authenticationResponse = await input.authenticate();
  const publicConfig = resolveProductConfig(await input.loadPublicConfig()).config;
  const [profileSettingsResponse, dashboardSnapshot] = await Promise.all([
    input.loadProfileSettings().catch(() => null),
    input.loadDashboard(publicConfig),
  ]);
  input.publish({
    publicConfig,
    profileSettings: profileSettingsResponse?.settings ?? null,
    user: authenticationResponse.user,
    stats: dashboardSnapshot.stats,
    categories: dashboardSnapshot.categories,
  });
}

function createPublicConfigFailureSnapshot(user: User | null, error: unknown): BootstrapAppSnapshot {
  return {
    publicConfig: null,
    publicConfigErrorMessage: getErrorMessage(error, '人工智能训练师题库配置加载失败'),
    profileSettings: null,
    user,
    stats: null,
    categories: null,
  };
}

function getDashboardSnapshot(
  options: DashboardRefreshOptions,
  publicConfig: PublicAppConfig,
): Promise<DashboardSnapshot> {
  const cache = getDashboardCache();
  const now = Date.now();
  if (!options.force && cache.snapshot && now - cache.fetchedAt < DASHBOARD_SNAPSHOT_STALE_MS) {
    return Promise.resolve(cache.snapshot);
  }
  if (!options.force && cache.promise) {
    return cache.promise;
  }

  const cacheGeneration = cache.generation;
  let requestPromise: Promise<DashboardSnapshot>;
  requestPromise = fetchDashboardSnapshotFromApi(publicConfig)
    .then((snapshot) => {
      if (cache.generation === cacheGeneration) {
        cache.snapshot = snapshot;
        cache.fetchedAt = Date.now();
      }
      return snapshot;
    })
    .finally(() => {
      if (cache.generation === cacheGeneration && cache.promise === requestPromise) {
        cache.promise = null;
      }
    });
  cache.promise = requestPromise;
  return requestPromise;
}

async function fetchDashboardSnapshotFromApi(publicConfig: PublicAppConfig): Promise<DashboardSnapshot> {
  const defaultQuestionBankId = resolveDefaultQuestionBankId(publicConfig);
  const [stats, categories] = await Promise.all([
    apiRequest<StatsOverview>('/api/stats/overview'),
    apiRequest<CategoryResponse>(`/api/banks/${defaultQuestionBankId}/categories`),
  ]);
  return { stats, categories };
}

function resetBootstrapAppSnapshot(): void {
  clearClientJsonRequestCache();
  const bootstrapCache = getBootstrapCache();
  bootstrapCache.generation += 1;
  bootstrapCache.promise = null;
  bootstrapCache.snapshot = null;
  bootstrapCache.fetchedAt = 0;
  bootstrapCache.requestedAt = 0;

  const dashboardCache = getDashboardCache();
  dashboardCache.generation += 1;
  dashboardCache.promise = null;
  dashboardCache.snapshot = null;
  dashboardCache.fetchedAt = 0;
}

async function fetchPracticeSessionQuestions(sessionId: number): Promise<StudyQuestion[]> {
  const sessionQuestionsPath = '/api/practice/sessions/' + sessionId + '/questions';
  const questionsResponse = await apiRequest<{ questions: StudyQuestion[] }>(sessionQuestionsPath);
  return questionsResponse.questions;
}

function getBootstrapCache(): BootstrapAppRuntimeCache {
  if (typeof window === 'undefined') {
    return fallbackBootstrapCache;
  }
  window.__xqqStudyBootstrapCache__ ??= {
    generation: INITIAL_RUNTIME_CACHE_GENERATION,
    promise: null,
    snapshot: null,
    fetchedAt: 0,
    requestedAt: 0,
  };
  return window.__xqqStudyBootstrapCache__;
}

function getDashboardCache(): DashboardSnapshotRuntimeCache {
  if (typeof window === 'undefined') {
    return fallbackDashboardCache;
  }
  window.__xqqStudyDashboardCache__ ??= {
    generation: INITIAL_RUNTIME_CACHE_GENERATION,
    promise: null,
    snapshot: null,
    fetchedAt: 0,
  };
  return window.__xqqStudyDashboardCache__;
}

function getDefaultPracticeLimit(
  mode: PracticeMode,
  publicConfig: PublicAppConfig | null,
  profileSettings: UserProfileSettings | null,
  storedPracticeBatchSize: number | undefined,
): number {
  const practiceConfig = publicConfig?.practice;
  const profileBatchSize = storedPracticeBatchSize
    || profileSettings?.defaultBatchSize
    || practiceConfig?.defaultBatchSize
    || PRACTICE_LIMITS.DEFAULT_BATCH_SIZE;
  if (mode === 'sequential') {
    return profileBatchSize;
  }
  if (mode === 'wrong' || mode === 'favorite') {
    return practiceConfig?.wrongFavoriteMax ?? PRACTICE_LIMITS.WRONG_FAVORITE_MAX;
  }
  if (mode === 'cramPack') {
    return Math.min(profileBatchSize, practiceConfig?.cramPackMax ?? PRACTICE_LIMITS.CRAM_PACK_MAX);
  }
  return profileBatchSize;
}

function getProfilePracticeTitle(mode: PracticeMode): string {
  if (mode === 'random') {
    return '随机刷题';
  }
  if (mode === 'unattempted') {
    return '未做题';
  }
  if (mode === 'cramPack') {
    return '必背题包';
  }
  if (mode === 'repeat') {
    return '智能重复';
  }
  return '顺序刷题';
}

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error && error.message ? error.message : fallbackMessage;
}
