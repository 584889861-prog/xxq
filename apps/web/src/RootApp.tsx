import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ConfigProvider, FloatButton, Spin, theme } from 'antd';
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
import { useIsMobile } from './responsive';
import type { ViewName } from './types';
import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from './constants';
import type { CategoryResponse } from './api/client';

const Dashboard = lazy(() => import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })));
const DesktopAppShell = lazy(() => import('./components/AppShell').then((module) => ({ default: module.DesktopAppShell })));
const ExamPanel = lazy(() => import('./pages/ExamPanel').then((module) => ({ default: module.ExamPanel })));
const LoginScreen = lazy(() => import('./components/LoginScreen').then((module) => ({ default: module.LoginScreen })));
const MobileAppShell = lazy(() => import('./components/AppShell').then((module) => ({ default: module.MobileAppShell })));
const PracticePanel = lazy(() => import('./pages/PracticePanel').then((module) => ({ default: module.PracticePanel })));
const PracticeLauncherModal = lazy(() => import('./components/PracticeLauncherModal').then((module) => ({ default: module.PracticeLauncherModal })));
const QuestionBankPanel = lazy(() => import('./pages/QuestionBankPanel').then((module) => ({ default: module.QuestionBankPanel })));
const ReleaseNotesPanel = lazy(() => import('./pages/ReleaseNotesPanel').then((module) => ({ default: module.ReleaseNotesPanel })));
const ReviewTodayPanel = lazy(() => import('./pages/ReviewTodayPanel').then((module) => ({ default: module.ReviewTodayPanel })));
const StatsPanel = lazy(() => import('./pages/StatsPanel').then((module) => ({ default: module.StatsPanel })));
const StudyPlanPanel = lazy(() => import('./pages/StudyPlanPanel').then((module) => ({ default: module.StudyPlanPanel })));
const WrongBookPanel = lazy(() => import('./pages/WrongBookPanel').then((module) => ({ default: module.WrongBookPanel })));
const ROUTED_VIEW_LOADING_TIP = '页面加载中';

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
  const [practiceLaunchConfig, setPracticeLaunchConfig] = useState<PracticeLaunchConfig | null>(null);
  const {
    user,
    stats,
    categories,
    publicConfig,
    practiceState,
    examState,
    darkMode,
    isLoading,
    errorMessage,
    setExamState,
    setErrorMessage,
    refreshDashboard,
    handleLogin,
    handleLogout,
    startPractice,
    startExam,
    activateNavigation,
    toggleDarkMode,
  } = useAppControllerContext();

  useEffect(() => {
    const normalizedPathname = location.pathname.replace(/\/+$/u, '') || '/';
    const activeViewPath = getViewPath(activeView);
    if (!isLoading && !user) {
      return;
    }
    if (user && normalizedPathname === '/login') {
      history.replace(activeViewPath);
      return;
    }
    if (normalizedPathname === '/' || normalizedPathname !== activeViewPath) {
      history.replace(activeViewPath);
    }
  }, [activeView, isLoading, location.pathname, user]);

  useEffect(() => {
    if (!user || isLoading) {
      return;
    }
    if ((activeView === 'practice' || activeView === 'favorite') && !practiceState) {
      if (autoStartViewRef.current === activeView) {
        return;
      }
      autoStartViewRef.current = activeView;
      void activateNavigation(activeView)
        .catch((error: unknown) => setErrorMessage(error instanceof Error ? error.message : '创建练习失败'))
        .finally(() => {
          autoStartViewRef.current = null;
        });
      return;
    }
    if (activeView === 'exam' && !examState) {
      if (autoStartViewRef.current === activeView) {
        return;
      }
      autoStartViewRef.current = activeView;
      void startExam()
        .catch((error: unknown) => setErrorMessage(error instanceof Error ? error.message : '创建考试失败'))
        .finally(() => {
          autoStartViewRef.current = null;
        });
    }
  }, [activeView, examState, isLoading, practiceState, user]);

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
        limit: values.limit,
        skipMastered: values.skipMastered,
        ...(values.difficulty ? { difficulty: values.difficulty } : {}),
      },
      config.runMode ?? 'normal',
    );
    setPracticeLaunchConfig(null);
  }

  const currentPageTitle = getRuntimePageTitle(activeView, { practiceState });

  useEffect(() => {
    if (isLoading) {
      document.title = '加载中 - HCIP 安全刷题';
      return;
    }
    document.title = user ? `${currentPageTitle} - HCIP 安全刷题` : '登录 - HCIP 安全刷题';
  }, [currentPageTitle, isLoading, user]);

  function renderRoutedView() {
    return (
      <Suspense fallback={<RoutedViewFallback />}>
        {errorMessage && <Alert className="error" type="error" message={errorMessage} showIcon />}
        {activeView === 'dashboard' && (
          <Dashboard
            stats={stats}
            categories={categories}
            onError={setErrorMessage}
            onOpenStats={() => history.push(getViewPath('stats'))}
            onRefresh={refreshDashboard}
            onStartPractice={startPractice}
            onStartExam={startExam}
          />
        )}
        {(activeView === 'practice' || activeView === 'favorite') && renderPracticeView(activeView)}
        {activeView === 'review' && <ReviewTodayPanel onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'wrong' && renderWrongBookView()}
        {activeView === 'exam' && renderExamView()}
        {activeView === 'stats' && <StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} onStartPractice={startPractice} />}
        {activeView === 'bank' && <QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'plan' && <StudyPlanPanel onStartPractice={startPractice} onStartExam={startExam} onError={setErrorMessage} />}
        {activeView === 'updates' && <ReleaseNotesPanel />}
      </Suspense>
    );
  }

  function renderPracticeView(viewName: ViewName) {
    return practiceState
      ? <PracticePanel practiceState={practiceState} onStartPractice={startPractice} onRefresh={refreshDashboard} onError={setErrorMessage} />
      : <EmptyPanel title={getNavigationLabel(viewName)} text="请选择练习入口" />;
  }

  function renderWrongBookView() {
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
          onStartNewExam={startExam}
          onStartWrongReview={() => startPractice('wrong', '考试错题回顾')}
          onError={setErrorMessage}
        />
      )
      : <EmptyPanel title="模拟考试" text="请先创建考试" />;
  }

  if (isLoading) {
    return (
      <div className="boot">
        <Spin size="large" tip="加载中">
          <div className="bootSpinContent" />
        </Spin>
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<RoutedViewFallback />}>
        <LoginScreen errorMessage={errorMessage} onLogin={handleLogin} onError={setErrorMessage} />
      </Suspense>
    );
  }

  return (
    <ConfigProvider theme={{ algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { borderRadius: 6, colorPrimary: CHART_COLORS.progress } }}>
      <>
        <Suspense fallback={<RoutedViewFallback />}>
          {isMobile ? (
            <MobileAppShell
              activeView={activeView}
              darkMode={darkMode}
              onLogout={handleLogout}
              onNavigate={activateNavigation}
              onToggleDarkMode={toggleDarkMode}
            >
              {renderRoutedView()}
            </MobileAppShell>
          ) : (
            <DesktopAppShell
              activeView={activeView}
              darkMode={darkMode}
              pageTitle={currentPageTitle}
              user={user}
              onLogout={handleLogout}
              onMenuAction={handleSidebarMenuAction}
              onNavigate={activateNavigation}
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
      </>
    </ConfigProvider>
  );
}

function RoutedViewFallback() {
  return (
    <div className="boot">
      <Spin size="large" tip={ROUTED_VIEW_LOADING_TIP}>
        <div className="bootSpinContent" />
      </Spin>
    </div>
  );
}

function createPracticeLaunchConfig(
  actionKey: SidebarMenuActionKey,
  publicConfig: PublicAppConfig | null,
  categories: CategoryResponse | null,
): PracticeLaunchConfig | null {
  const launchProfile = (publicConfig?.practice.modes ?? PRACTICE_LAUNCH_PROFILES).find((item) => item.key === actionKey);
  if (!launchProfile) {
    return null;
  }
  return {
    ...launchProfile,
    defaultLimit: getPracticeLimitValue(launchProfile.defaultLimitKey, publicConfig),
    maxLimit: getPracticeLimitValue(launchProfile.maxLimitKey, publicConfig),
    difficultyOptions: (categories?.difficulties ?? []).map((item) => ({
      value: item.difficulty,
      label: `${item.difficulty}（${item.questionCount}）`,
    })),
  };
}

function getPracticeLimitValue(limitKey: PracticeLimitKey, publicConfig: PublicAppConfig | null): number {
  return publicConfig?.practice[limitKey] ?? PRACTICE_LIMIT_FALLBACKS[limitKey];
}
