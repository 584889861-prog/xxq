import { useCallback, useEffect } from 'react';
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
import { getNavigationLabel, getViewNameFromPathname, getViewPath } from './components/navigation';
import { useAppController } from './hooks/useAppController';
import { Dashboard } from './pages/Dashboard';
import { ExamPanel } from './pages/ExamPanel';
import { PracticePanel } from './pages/PracticePanel';
import { QuestionBankPanel } from './pages/QuestionBankPanel';
import { StatsPanel } from './pages/StatsPanel';
import { StudyPlanPanel } from './pages/StudyPlanPanel';
import { useIsMobile } from './responsive';
import type { ViewName } from './types';

export function RootApp() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const activeView = getViewNameFromPathname(location.pathname);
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
    openView,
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

  function renderRoutedView() {
    return (
      <>
        {errorMessage && <Alert className="error" type="error" message={errorMessage} showIcon />}
        {activeView === 'dashboard' && (
          <Dashboard
            stats={stats}
            categories={categories}
            onStartPractice={startPractice}
            onStartExam={startExam}
            onOpenView={openView}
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
      ? <PracticePanel practiceState={practiceState} onRefresh={refreshDashboard} onError={setErrorMessage} />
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
            user={user}
            onLogout={handleLogout}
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
      </>
    </ConfigProvider>
  );
}
