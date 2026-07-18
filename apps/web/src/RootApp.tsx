import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { ReloadOutlined } from '@ant-design/icons';
import { Alert, Button as AntdButton, ConfigProvider, FloatButton, Modal, Space, Spin, theme } from 'antd';
import { history, useLocation } from '@@/exports';
import { PRACTICE_LAUNCH_PROFILES, type PracticeLimitKey, type PublicAppConfig } from '@xqq-study/shared';
import {
  BACK_TOP_DESKTOP_BOTTOM_OFFSET,
  BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE,
  BACK_TOP_MOBILE_BOTTOM_OFFSET,
  BACK_TOP_RIGHT_OFFSET,
  BACK_TOP_VISIBILITY_HEIGHT,
  CHART_COLORS,
} from './appConstants';
import { EmptyPanel } from './components/EmptyPanel';
import { BootLoading, BOOT_LOADING_PROGRESS } from './components/BootLoading';
import {
  getNavigationLabel,
  getRuntimePageTitle,
  getViewNameFromPathname,
  getViewPath,
  type SidebarMenuActionKey,
} from './components/navigation';
import {
  type PracticeLaunchConfig,
  type PracticeLaunchValues,
} from './components/PracticeLauncherModal';
import { AppControllerProvider, useAppControllerContext } from './hooks/AppControllerContext';
import { useAppController } from './hooks/useAppController';
import { useWindowEvent } from './hooks/useWindowEvent';
import { useIsMobile } from './responsive';
import type { ExamState, PracticeState, ViewName } from './types';
import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from './constants';
import type { CategoryResponse } from './api/client';
import { resolveProductConfig, runAutomaticPracticeStart } from './utils/productConfig';

const Dashboard = lazyRoute(() => import('./pages/Dashboard'), (module) => ({ default: module.Dashboard }));
const DesktopAppShell = lazyRoute(() => import('./components/AppShell'), (module) => ({ default: module.DesktopAppShell }));
const ExamPanel = lazyRoute(() => import('./pages/ExamPanel'), (module) => ({ default: module.ExamPanel }));
const ExamStartPanel = lazyRoute(() => import('./pages/ExamPanel'), (module) => ({ default: module.ExamStartPanel }));
const FavoritePanel = lazyRoute(() => import('./pages/FavoritePanel'), (module) => ({ default: module.FavoritePanel }));
const LearningCenterPanel = lazyRoute(() => import('./pages/LearningCenterPanel'), (module) => ({ default: module.LearningCenterPanel }));
const LoginScreen = lazyRoute(() => import('./components/LoginScreen'), (module) => ({ default: module.LoginScreen }));
const MobileAppShell = lazyRoute(() => import('./components/AppShell'), (module) => ({ default: module.MobileAppShell }));
const PracticePanel = lazyRoute(() => import('./pages/PracticePanel'), (module) => ({ default: module.PracticePanel }));
const PracticeLauncherModal = lazyRoute(() => import('./components/PracticeLauncherModal'), (module) => ({ default: module.PracticeLauncherModal }));
const QuestionBankPanel = lazyRoute(() => import('./pages/QuestionBankPanel'), (module) => ({ default: module.QuestionBankPanel }));
const ReleaseNotesPanel = lazyRoute(() => import('./pages/ReleaseNotesPanel'), (module) => ({ default: module.ReleaseNotesPanel }));
const ReviewTodayPanel = lazyRoute(() => import('./pages/ReviewTodayPanel'), (module) => ({ default: module.ReviewTodayPanel }));
const StatsPanel = lazyRoute(() => import('./pages/StatsPanel'), (module) => ({ default: module.StatsPanel }));
const StudyPlanPanel = lazyRoute(() => import('./pages/StudyPlanPanel'), (module) => ({ default: module.StudyPlanPanel }));
const WrongBookPanel = lazyRoute(() => import('./pages/WrongBookPanel'), (module) => ({ default: module.WrongBookPanel }));
const ROUTED_VIEW_LOADING_RETRY_DELAY_MS = 3_000;
const ROUTED_VIEW_IMPORT_RETRY_DELAY_MS = 800;
const LOGIN_PATH = '/login';
const ROOT_PATH = '/';
const DEFAULT_AUTHENTICATED_VIEW: ViewName = 'dashboard';
const PAGE_SCROLL_RESET_POSITION = 0;
const DESKTOP_APP_CONTENT_SELECTOR = '.proAppShell .ant-pro-layout-content';
const MOBILE_APP_CONTENT_SELECTOR = '.mobileAppContent';
const PAGE_SCROLL_CONTAINER_SELECTORS = [
  DESKTOP_APP_CONTENT_SELECTOR,
  MOBILE_APP_CONTENT_SELECTOR,
] as const;
const GLOBAL_ERROR_AUTO_CLEAR_DELAY_MS = 8_000;
const DEFAULT_PRODUCT_BRAND_NAME = '人工智能训练师刷题';

const PRACTICE_LIMIT_FALLBACKS: Record<PracticeLimitKey, number> = {
  totalQuestions: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
  defaultBatchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
  wrongFavoriteMax: PRACTICE_LIMITS.WRONG_FAVORITE_MAX,
  cramPackMax: PRACTICE_LIMITS.CRAM_PACK_MAX,
  maxBatchSize: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
};

export function RootApp() {
  const navigateToView = useCallback((viewName: ViewName) => {
    history.push(getViewPath(viewName));
  }, []);
  const appController = useAppController({ onViewChange: navigateToView });

  return (
    <AppControllerProvider value={appController}>
      <RootAppContent />
    </AppControllerProvider>
  );
}

function RootAppContent() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const activeView = getViewNameFromPathname(location.pathname);
  const autoStartViewRef = useRef<ViewName | null>(null);
  const previousActiveViewRef = useRef<ViewName | null>(null);
  const [practiceLaunchConfig, setPracticeLaunchConfig] = useState<PracticeLaunchConfig | null>(null);
  const [pendingExamExitView, setPendingExamExitView] = useState<ViewName | null>(null);
  const {
    user,
    stats,
    categories,
    publicConfig,
    publicConfigErrorMessage,
    profileSettings,
    practiceState,
    examState,
    darkMode,
    isLoading,
    isStartingPractice,
    pendingPracticeTitle,
    pendingPracticeView,
    errorMessage,
    setExamState,
    setErrorMessage,
    setProfileSettings,
    clearPracticeState,
    refreshDashboard,
    retryPublicConfig,
    handleLogin,
    handleLogout,
    startPractice,
    startExam,
    activateNavigation,
    toggleDarkMode,
  } = useAppControllerContext();

  useEffect(() => {
    document.body.dataset.xqqTheme = darkMode ? 'dark' : 'light';
    return () => {
      delete document.body.dataset.xqqTheme;
    };
  }, [darkMode]);

  useEffect(() => {
    if (!errorMessage) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      setErrorMessage('');
    }, GLOBAL_ERROR_AUTO_CLEAR_DELAY_MS);
    return () => window.clearTimeout(timerId);
  }, [errorMessage, setErrorMessage]);

  useEffect(() => {
    const normalizedPathname = location.pathname.replace(/\/+$/u, '') || '/';
    const activeViewPath = getViewPath(activeView);
    if (!isLoading && !user) {
      if (normalizedPathname !== LOGIN_PATH) {
        history.replace(LOGIN_PATH);
      }
      return;
    }
    if (user && normalizedPathname === LOGIN_PATH) {
      history.replace(getViewPath(DEFAULT_AUTHENTICATED_VIEW));
      return;
    }
    if (normalizedPathname === ROOT_PATH) {
      history.replace(getViewPath(DEFAULT_AUTHENTICATED_VIEW));
      return;
    }
    if (normalizedPathname !== activeViewPath) {
      history.replace(activeViewPath);
    }
  }, [activeView, isLoading, location.pathname, user]);

  useEffect(() => {
    void runAutomaticPracticeStart({
      activeView,
      isLoading,
      user,
      practiceState,
      publicConfig,
      activateNavigation: async (viewName) => {
        if (autoStartViewRef.current === viewName) {
          return;
        }
        autoStartViewRef.current = viewName;
        try {
          await activateNavigation(viewName);
        } finally {
          autoStartViewRef.current = null;
        }
      },
    }).catch((error: unknown) => setErrorMessage(error instanceof Error ? error.message : '创建练习失败'));
  }, [activateNavigation, activeView, isLoading, practiceState, publicConfig, setErrorMessage, user]);

  const handleSidebarMenuAction = useCallback(async (actionKey: SidebarMenuActionKey) => {
    const launchConfig = createPracticeLaunchConfig(actionKey, publicConfig, categories);
    if (!launchConfig) {
      return;
    }
    setPracticeLaunchConfig(launchConfig);
  }, [categories, publicConfig]);

  async function startConfiguredPractice(config: PracticeLaunchConfig, values: PracticeLaunchValues) {
    await startPractice(
      config.mode,
      config.title,
      {
        ...(config.extra ?? {}),
        ...(config.questionBankExamId ? { questionBankExamId: config.questionBankExamId } : {}),
        limit: values.limit,
        skipMastered: values.skipMastered,
        ...(values.difficulty ? { difficulty: values.difficulty } : {}),
      },
      config.runMode ?? 'normal',
    );
    setPracticeLaunchConfig(null);
  }

  const currentPageTitle = isStartingPractice && pendingPracticeView === activeView && pendingPracticeTitle
    ? pendingPracticeTitle
    : getRuntimePageTitle(activeView, { practiceState });
  const productBrandName = publicConfig?.product.brandName ?? DEFAULT_PRODUCT_BRAND_NAME;
  const hasActiveExam = Boolean(examState && !examState.report);

  const guardedActivateNavigation = useCallback(async (viewName: ViewName) => {
    if (activeView === 'exam' && hasActiveExam && viewName !== 'exam') {
      setPendingExamExitView(viewName);
      return;
    }
    await activateNavigation(viewName);
  }, [activateNavigation, activeView, hasActiveExam]);

  useEffect(() => {
    if (isLoading) {
      document.title = `加载中 - ${productBrandName}`;
      return;
    }
    document.title = user ? `${currentPageTitle} - ${productBrandName}` : `登录 - ${productBrandName}`;
  }, [currentPageTitle, isLoading, productBrandName, user]);

  useEffect(() => {
    if (!user || isLoading) {
      return;
    }
    const previousActiveView = previousActiveViewRef.current;
    previousActiveViewRef.current = activeView;
    if (previousActiveView === null || previousActiveView === activeView) {
      return;
    }

    const animationFrameId = window.requestAnimationFrame(() => {
      resetRoutedPageScrollPosition();
    });
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [activeView, isLoading, user]);

  const handleBeforeUnload = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  }, []);
  useWindowEvent('beforeunload', handleBeforeUnload, hasActiveExam);

  async function saveExamAndLeave() {
    const targetView = pendingExamExitView;
    setPendingExamExitView(null);
    if (targetView) {
      await activateNavigation(targetView);
    }
  }

  async function abandonExamAndLeave() {
    const targetView = pendingExamExitView;
    setPendingExamExitView(null);
    setExamState(null);
    if (targetView) {
      await activateNavigation(targetView);
    }
  }

  function renderRoutedView() {
    return (
      <Suspense fallback={<RoutedViewFallback />}>
        {errorMessage && (
          <Alert
            className="appGlobalError"
            type="error"
            message="操作失败"
            description={errorMessage}
            showIcon
            closable
            onClose={() => setErrorMessage('')}
          />
        )}
        {activeView === 'dashboard' && (
          <Dashboard
            stats={stats}
            categories={categories}
            onError={setErrorMessage}
            onOpenStats={() => history.push(getViewPath('stats'))}
            onRefresh={refreshDashboard}
            onStartPractice={startPractice}
            onStartExam={() => guardedActivateNavigation('exam')}
          />
        )}
        {activeView === 'learning' && <LearningCenterPanel onStartPractice={startPractice} onError={setErrorMessage} />}
        {(activeView === 'practice' || activeView === 'favorite') && renderPracticeView(activeView)}
        {activeView === 'review' && <ReviewTodayPanel onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'wrong' && renderWrongBookView()}
        {activeView === 'exam' && renderExamView()}
        {activeView === 'stats' && <StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} onStartPractice={startPractice} />}
        {activeView === 'bank' && <QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'plan' && publicConfig && <StudyPlanPanel publicConfig={publicConfig} onStartPractice={startPractice} onStartExam={() => guardedActivateNavigation('exam')} onError={setErrorMessage} />}
        {activeView === 'updates' && <ReleaseNotesPanel />}
      </Suspense>
    );
  }

  function renderPracticeView(viewName: ViewName) {
    if (isStartingPractice && pendingPracticeView === viewName) {
      return <PracticeRouteLoading title={pendingPracticeTitle || getNavigationLabel(viewName)} />;
    }
    if (viewName === 'favorite' && practiceState?.session.mode !== 'favorite') {
      return (
        <FavoritePanel
          categories={categories}
          onError={setErrorMessage}
          onRefresh={refreshDashboard}
          onStartPractice={startPractice}
        />
      );
    }
    if (practiceState && viewName === 'favorite' && practiceState.session.mode === 'favorite') {
      return (
        <>
          <PracticeListReturnBar
            title="收藏题刷题中"
            description="返回列表后可筛选、取消收藏或重新选择练习范围。"
            actionLabel="返回收藏列表管理"
            onReturn={clearPracticeState}
          />
          <PracticePanel practiceState={practiceState} onStartPractice={startPractice} onRefresh={refreshDashboard} onError={setErrorMessage} />
        </>
      );
    }
    return practiceState
      ? <PracticePanel practiceState={practiceState} onStartPractice={startPractice} onRefresh={refreshDashboard} onError={setErrorMessage} />
      : (
        <EmptyPanel
          title={getNavigationLabel(viewName)}
          text="当前没有练习队列，可直接开始顺序刷题或切换到乱序刷题。"
          actions={(
            <Space wrap>
              <AntdButton type="primary" onClick={() => void startPractice('sequential', '顺序刷题')}>
                开始顺序刷题
              </AntdButton>
              <AntdButton onClick={() => void startPractice('random', '乱序刷题')}>
                乱序刷题
              </AntdButton>
            </Space>
          )}
        />
      );
  }

  function renderWrongBookView() {
    if (isStartingPractice && pendingPracticeView === 'wrong') {
      return <PracticeRouteLoading title={pendingPracticeTitle || getNavigationLabel('wrong')} />;
    }
    return practiceState?.session.mode === 'wrong'
      ? <PracticePanel practiceState={practiceState} onStartPractice={startPractice} onRefresh={refreshDashboard} onError={setErrorMessage} />
      : <WrongBookPanel onStartPractice={startPractice} onError={setErrorMessage} />;
  }

  function renderExamView() {
    return examState
      ? (
        <ExamPanel
          examState={examState}
          onExamChange={(state) => setExamState(state)}
          onRefresh={refreshDashboard}
          onStartNewExam={() => guardedActivateNavigation('exam')}
          onStartWrongReview={() => startPractice('wrong', '考试错题回顾')}
          onError={setErrorMessage}
        />
      )
      : <ExamStartPanel profileSettings={profileSettings} publicConfig={publicConfig} onStartExam={startExam} onError={setErrorMessage} />;
  }

  async function handleLogoutAndRedirectToLogin() {
    const logoutPromise = handleLogout();
    history.replace(LOGIN_PATH);
    await logoutPromise;
  }

  if (isLoading) {
    return <BootLoading progress={BOOT_LOADING_PROGRESS.bootstrapData} />;
  }

  const publicConfigFailureView = (
    <BootLoading
      progress={BOOT_LOADING_PROGRESS.bootstrapData}
      text={publicConfigErrorMessage || '人工智能训练师题库配置加载失败'}
      action={(
        <AntdButton type="primary" icon={<ReloadOutlined />} onClick={() => void retryPublicConfig()}>
          重新加载
        </AntdButton>
      )}
    />
  );

  if (publicConfigErrorMessage) {
    return publicConfigFailureView;
  }

  if (!user) {
    return (
      <Suspense fallback={<BootLoading progress={BOOT_LOADING_PROGRESS.routeAssets} />}>
        <LoginScreen errorMessage={errorMessage} publicConfig={publicConfig} onLogin={handleLogin} onError={setErrorMessage} />
      </Suspense>
    );
  }

  if (!publicConfig) {
    return publicConfigFailureView;
  }

  return (
    <ConfigProvider theme={{ algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { borderRadius: 6, colorPrimary: CHART_COLORS.progress } }}>
      <>
        <Suspense fallback={<BootLoading progress={BOOT_LOADING_PROGRESS.routeAssets} />}>
          {isMobile ? (
            <MobileAppShell
              activeView={activeView}
              darkMode={darkMode}
              hideBottomNavigation={shouldHideMobileBottomNavigation(activeView, practiceState, examState)}
              publicConfig={publicConfig}
              user={user}
              onLogout={handleLogoutAndRedirectToLogin}
              onNavigate={guardedActivateNavigation}
              onProfileSettingsSaved={setProfileSettings}
              onToggleDarkMode={toggleDarkMode}
            >
              {renderRoutedView()}
            </MobileAppShell>
          ) : (
            <DesktopAppShell
              activeView={activeView}
              darkMode={darkMode}
              profileSettings={profileSettings}
              publicConfig={publicConfig}
              user={user}
              onLogout={handleLogoutAndRedirectToLogin}
              onMenuAction={handleSidebarMenuAction}
              onNavigate={guardedActivateNavigation}
              onProfileSettingsSaved={setProfileSettings}
              onToggleDarkMode={toggleDarkMode}
            >
              {renderRoutedView()}
            </DesktopAppShell>
          )}
        </Suspense>
        <FloatButton.BackTop
          tooltip="返回顶部"
          visibilityHeight={BACK_TOP_VISIBILITY_HEIGHT}
          style={{
            right: BACK_TOP_RIGHT_OFFSET,
            bottom: isMobile
              ? `var(${BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE}, ${BACK_TOP_MOBILE_BOTTOM_OFFSET}px)`
              : BACK_TOP_DESKTOP_BOTTOM_OFFSET,
          }}
        />
        {practiceLaunchConfig && (
          <Suspense fallback={null}>
            <PracticeLauncherModal
              config={practiceLaunchConfig}
              onCancel={() => setPracticeLaunchConfig(null)}
              onStart={startConfiguredPractice}
            />
          </Suspense>
        )}
        <Modal
          title="正在进行模拟考试"
          open={Boolean(pendingExamExitView)}
          footer={(
            <Space wrap>
              <AntdButton onClick={() => setPendingExamExitView(null)}>
                继续考试
              </AntdButton>
              <AntdButton type="primary" onClick={() => void saveExamAndLeave()}>
                保存并离开
              </AntdButton>
              <AntdButton danger onClick={() => void abandonExamAndLeave()}>
                放弃本次考试
              </AntdButton>
            </Space>
          )}
          onCancel={() => setPendingExamExitView(null)}
        >
          <p>当前考试尚未交卷。保存并离开会保留答案、当前位置和剩余时间；放弃会清除本次考试草稿。</p>
          <p>目标页面：{pendingExamExitView ? getNavigationLabel(pendingExamExitView) : ''}</p>
        </Modal>
      </>
    </ConfigProvider>
  );
}

function shouldHideMobileBottomNavigation(
  activeView: ViewName,
  practiceState: PracticeState | null,
  examState: ExamState | null,
): boolean {
  if (activeView === 'practice') {
    return true;
  }
  if (activeView === 'favorite' && practiceState?.session.mode === 'favorite') {
    return true;
  }
  if (activeView === 'wrong' && practiceState?.session.mode === 'wrong') {
    return true;
  }
  return activeView === 'exam' && Boolean(examState);
}

function resetRoutedPageScrollPosition(): void {
  const scrollOptions: ScrollToOptions = {
    top: PAGE_SCROLL_RESET_POSITION,
    left: PAGE_SCROLL_RESET_POSITION,
    behavior: 'auto',
  };
  window.scrollTo(scrollOptions);
  for (const selector of PAGE_SCROLL_CONTAINER_SELECTORS) {
    document.querySelector<HTMLElement>(selector)?.scrollTo(scrollOptions);
  }
}

function PracticeRouteLoading({ title }: { title: string }) {
  return (
    <div className="routeLoadingPage compact">
      <Spin size="large" tip="正在进入练习">
        <div className="bootSpinContent" />
      </Spin>
      <strong>{title}</strong>
      <span>正在创建练习队列</span>
    </div>
  );
}

function PracticeListReturnBar({
  title,
  description,
  actionLabel,
  onReturn,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onReturn: () => void;
}) {
  return (
    <div className="practiceListReturnBar">
      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      <AntdButton onClick={onReturn}>{actionLabel}</AntdButton>
    </div>
  );
}

function RoutedViewFallback() {
  const [showRetryAction, setShowRetryAction] = useState(false);

  useEffect(() => {
    const timerId = window.setTimeout(() => setShowRetryAction(true), ROUTED_VIEW_LOADING_RETRY_DELAY_MS);
    return () => window.clearTimeout(timerId);
  }, []);

  if (showRetryAction) {
    return (
      <BootLoading
        progress={BOOT_LOADING_PROGRESS.slowRouteAssets}
        text="页面资源仍在加载"
        action={(
          <Space direction="vertical" align="center">
            <span>如果首次进入遇到资源加载失败，可以重新加载后恢复。</span>
            <AntdButton type="primary" icon={<ReloadOutlined />} onClick={() => window.location.reload()}>
              重新加载
            </AntdButton>
          </Space>
        )}
      />
    );
  }

  return <BootLoading progress={BOOT_LOADING_PROGRESS.routeAssets} />;
}

function lazyRoute<TModule, TComponent extends ComponentType<any>>(
  loadModule: () => Promise<TModule>,
  resolveComponent: (module: TModule) => { default: TComponent },
) {
  return lazy(async () => resolveComponent(await loadRouteModule(loadModule)));
}

async function loadRouteModule<TModule>(loadModule: () => Promise<TModule>): Promise<TModule> {
  try {
    return await loadModule();
  } catch (error) {
    console.error('Routed view import failed, retrying once', error);
    await waitForRouteRetry();
    return loadModule();
  }
}

function waitForRouteRetry(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ROUTED_VIEW_IMPORT_RETRY_DELAY_MS);
  });
}

function createPracticeLaunchConfig(
  actionKey: SidebarMenuActionKey,
  publicConfig: PublicAppConfig | null,
  categories: CategoryResponse | null,
): PracticeLaunchConfig | null {
  const productConfigResolution = publicConfig ? resolveProductConfig(publicConfig) : null;
  const launchProfile = (productConfigResolution?.config.practice.modes ?? PRACTICE_LAUNCH_PROFILES)
    .find((item) => item.key === actionKey);
  if (!launchProfile) {
    return null;
  }
  const questionBankExamId = 'questionBankExamId' in launchProfile ? launchProfile.questionBankExamId : undefined;
  const activeQuestionBank = productConfigResolution?.activeQuestionBank;
  const questionBankLimit = activeQuestionBank && questionBankExamId === activeQuestionBank.examId
    ? activeQuestionBank.totalQuestions
    : undefined;
  return {
    ...launchProfile,
    questionBankExamId,
    defaultLimit: getPracticeLimitValue(launchProfile.defaultLimitKey, publicConfig),
    maxLimit: questionBankLimit ?? getPracticeLimitValue(launchProfile.maxLimitKey, publicConfig),
    difficultyOptions: (categories?.difficulties ?? []).map((item) => ({
      value: item.difficulty,
      label: `${item.difficulty}（${item.questionCount}）`,
    })),
  };
}

function getPracticeLimitValue(limitKey: PracticeLimitKey, publicConfig: PublicAppConfig | null): number {
  return publicConfig?.practice[limitKey] ?? PRACTICE_LIMIT_FALLBACKS[limitKey];
}
