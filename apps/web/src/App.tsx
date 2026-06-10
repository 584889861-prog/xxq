
import { Alert, ConfigProvider, FloatButton, Spin, theme } from 'antd';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useCallback } from 'react';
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

export function App() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const activeView = getViewNameFromPathname(location.pathname);
  const navigateToView = useCallback((viewName: typeof activeView) => {
    navigate(getViewPath(viewName));
  }, [navigate]);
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

  function renderRoutedViews() {
    return (
      <>
        {errorMessage && <Alert className="error" type="error" message={errorMessage} showIcon />}
        <Routes>
          <Route path="/" element={<Navigate to={getViewPath('dashboard')} replace />} />
          <Route
            path={getViewPath('dashboard')}
            element={(
              <Dashboard
                stats={stats}
                categories={categories}
                onStartPractice={startPractice}
                onStartExam={startExam}
                onOpenView={openView}
                onRefresh={refreshDashboard}
              />
            )}
          />
          <Route path={getViewPath('practice')} element={renderPracticeView('practice')} />
          <Route path={getViewPath('wrong')} element={renderPracticeView('wrong')} />
          <Route path={getViewPath('favorite')} element={renderPracticeView('favorite')} />
          <Route path={getViewPath('exam')} element={renderExamView()} />
          <Route path={getViewPath('stats')} element={<StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} />} />
          <Route path={getViewPath('bank')} element={<QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />} />
          <Route path={getViewPath('plan')} element={<StudyPlanPanel onStartPractice={startPractice} onError={setErrorMessage} />} />
          <Route path="*" element={<Navigate to={getViewPath('dashboard')} replace />} />
        </Routes>
      </>
    );
  }

  function renderPracticeView(viewName: typeof activeView) {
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
            {renderRoutedViews()}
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
            {renderRoutedViews()}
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
