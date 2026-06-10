import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ConfigProvider, FloatButton, Spin, theme } from 'antd';
import { history, useLocation } from '@@/exports';
import {
  BACK_TOP_DESKTOP_BOTTOM_OFFSET,
  BACK_TOP_MOBILE_BOTTOM_OFFSET,
  BACK_TOP_RIGHT_OFFSET,
  BACK_TOP_VISIBILITY_HEIGHT,
  CHART_COLORS,
} from './appConstants';
import { DesktopAppShell, MobileAppShell } from './components/AppShell';
import { EmptyPanel } from './components/EmptyPanel';
import { LoginScreen } from './components/LoginScreen';
import {
  getNavigationLabel,
  getViewNameFromPathname,
  getViewPath,
  type SidebarMenuActionKey,
} from './components/navigation';
import {
  PracticeLauncherModal,
  type PracticeLaunchConfig,
  type PracticeLaunchValues,
} from './components/PracticeLauncherModal';
import { useAppController } from './hooks/useAppController';
import { Dashboard } from './pages/Dashboard';
import { ExamPanel } from './pages/ExamPanel';
import { PracticePanel } from './pages/PracticePanel';
import { QuestionBankPanel } from './pages/QuestionBankPanel';
import { StatsPanel } from './pages/StatsPanel';
import { StudyPlanPanel } from './pages/StudyPlanPanel';
import { useIsMobile } from './responsive';
import type { ViewName } from './types';
import { PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS } from './constants';

const PRACTICE_LAUNCH_CONFIGS: Partial<Record<SidebarMenuActionKey, PracticeLaunchConfig>> = {
  'practice-random': {
    key: 'practice-random',
    title: '乱序刷题',
    description: '从题库中随机抽题，适合检测真实掌握情况。',
    mode: 'random',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
  'practice-unattempted': {
    key: 'practice-unattempted',
    title: '未做题',
    description: '优先刷还没有练过的题，适合推进整体题库进度。',
    mode: 'unattempted',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    defaultSkipMastered: false,
    allowSkipMastered: false,
  },
  'practice-high-frequency': {
    key: 'practice-high-frequency',
    title: '高频题',
    description: '集中练习高频标签题目，适合考前强化。',
    mode: 'highFrequency',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
  'practice-cram-pack': {
    key: 'practice-cram-pack',
    title: '必背题包',
    description: '综合错题、重点题、高频题和待复习题，生成考前冲刺题包。',
    mode: 'cramPack',
    defaultLimit: 50,
    maxLimit: PRACTICE_LIMITS.CRAM_PACK_MAX,
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  'review-center': {
    key: 'review-center',
    title: '复习中心',
    description: '按错题、重点题、高频题和复习到期状态综合组题。',
    mode: 'cramPack',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: PRACTICE_LIMITS.CRAM_PACK_MAX,
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  'review-smart-repeat': {
    key: 'review-smart-repeat',
    title: '智能组题',
    description: '优先抽取未掌握和反复出错的题，自动避开已掌握题。',
    mode: 'repeat',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  'review-ebbinghaus': {
    key: 'review-ebbinghaus',
    title: '艾宾浩斯复习',
    description: '只抽取已经到复习时间的题，按记忆周期推进。',
    mode: 'reviewDue',
    defaultLimit: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    maxLimit: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
};

export function RootApp() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const activeView = getViewNameFromPathname(location.pathname);
  const autoStartViewRef = useRef<ViewName | null>(null);
  const [practiceLaunchConfig, setPracticeLaunchConfig] = useState<PracticeLaunchConfig | null>(null);
  const navigateToView = useCallback((viewName: ViewName) => {
    history.push(getViewPath(viewName));
  }, []);
  const {
    user,
    stats,
    categories,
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
  } = useAppController({ onViewChange: navigateToView });

  useEffect(() => {
    const normalizedPathname = location.pathname.replace(/\/+$/u, '') || '/';
    const activeViewPath = getViewPath(activeView);
    if (normalizedPathname === '/' || normalizedPathname !== activeViewPath) {
      history.replace(activeViewPath);
    }
  }, [activeView, location.pathname]);

  useEffect(() => {
    if (!user || isLoading) {
      return;
    }
    if ((activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && !practiceState) {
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
    const launchConfig = PRACTICE_LAUNCH_CONFIGS[actionKey];
    if (!launchConfig) {
      return;
    }
    setPracticeLaunchConfig(launchConfig);
  }, []);

  async function startConfiguredPractice(config: PracticeLaunchConfig, values: PracticeLaunchValues) {
    await startPractice(
      config.mode,
      config.title,
      {
        ...(config.extra ?? {}),
        limit: values.limit,
        skipMastered: values.skipMastered,
      },
      config.runMode ?? 'normal',
    );
    setPracticeLaunchConfig(null);
  }

  const currentPageTitle = (activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && practiceState
    ? practiceState.title
    : getNavigationLabel(activeView);

  function renderRoutedView() {
    return (
      <>
        {errorMessage && <Alert className="error" type="error" message={errorMessage} showIcon />}
        {activeView === 'dashboard' && (
          <Dashboard
            stats={stats}
            categories={categories}
            onRefresh={refreshDashboard}
          />
        )}
        {(activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && renderPracticeView(activeView)}
        {activeView === 'exam' && renderExamView()}
        {activeView === 'stats' && <StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} />}
        {activeView === 'bank' && <QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'plan' && <StudyPlanPanel onStartPractice={startPractice} onError={setErrorMessage} />}
      </>
    );
  }

  function renderPracticeView(viewName: ViewName) {
    return practiceState
      ? <PracticePanel practiceState={practiceState} onStartPractice={startPractice} onRefresh={refreshDashboard} onError={setErrorMessage} />
      : <EmptyPanel title={getNavigationLabel(viewName)} text="请选择练习入口" />;
  }

  function renderExamView() {
    return examState
      ? <ExamPanel examState={examState} onExamChange={(state) => setExamState(state)} onRefresh={refreshDashboard} onError={setErrorMessage} />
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
    return <LoginScreen errorMessage={errorMessage} onLogin={handleLogin} onError={setErrorMessage} />;
  }

  return (
    <ConfigProvider theme={{ algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { borderRadius: 6, colorPrimary: CHART_COLORS.progress } }}>
      <>
        {isMobile ? (
          <MobileAppShell
            activeView={activeView}
            darkMode={darkMode}
            user={user}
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
        <FloatButton.BackTop
          tooltip="返回顶部"
          visibilityHeight={BACK_TOP_VISIBILITY_HEIGHT}
          style={{
            right: BACK_TOP_RIGHT_OFFSET,
            bottom: isMobile ? BACK_TOP_MOBILE_BOTTOM_OFFSET : BACK_TOP_DESKTOP_BOTTOM_OFFSET,
          }}
        />
        <PracticeLauncherModal
          config={practiceLaunchConfig}
          onCancel={() => setPracticeLaunchConfig(null)}
          onStart={startConfiguredPractice}
        />
      </>
    </ConfigProvider>
  );
}
