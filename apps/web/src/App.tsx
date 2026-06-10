import { ReactNode, useEffect, useState } from 'react';
import { useKeyPress } from 'ahooks';
import { Alert, App as AntdApp, Button as AntdButton, Checkbox, ConfigProvider, Input, Radio, Select, Segmented as AntdSegmented, Tag, theme } from 'antd';
import { Column, Gauge, Line } from '@ant-design/charts';
import { LoginForm, PageContainer, ProCard, ProForm, ProFormDigit, ProFormText, ProFormTextArea, ProLayout, StatisticCard, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, Card as MobileCard, Form as MobileForm, Input as MobileInput, NavBar, NoticeBar, TabBar } from 'antd-mobile';
import { AI_MEMORY_KINDS, type AiMemoryKind } from '@xqq-study/shared';
import {
  BarChart3,
  Bookmark,
  BookOpen,
  Bot,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Edit3,
  Filter,
  Flag,
  ImageIcon,
  LogOut,
  Moon,
  MoreHorizontal,
  NotebookPen,
  Plus,
  MessageSquare,
  Play,
  RefreshCcw,
  Search,
  ShieldCheck,
  Star,
  Sun,
  Target,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ApiRequestError,
  apiRequest,
  CategoryResponse,
  ExamReport,
  ExamSession,
  QuestionImage,
  QuestionInteractions,
  PracticeSession,
  StatsOverview,
  StudyPlan,
  StudyQuestion,
  TodayStudyTask,
  User,
  subscribeAuthExpired,
} from './api/client';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, STUDY_PLAN_CONSTANTS } from './constants';
import { MotionList, MotionPage, MotionValue } from './motion';
import { useIsMobile } from './responsive';

type ViewName = 'dashboard' | 'practice' | 'wrong' | 'favorite' | 'exam' | 'stats' | 'bank' | 'plan';
type PracticeMode = 'sequential' | 'random' | 'chapter' | 'knowledge' | 'wrong' | 'favorite' | 'unattempted' | 'highFrequency' | 'highFrequencyWrong' | 'reviewDue' | 'cramPack' | 'repeat';
type PracticeRunMode = 'normal' | 'memorize' | 'speed';
type MemorizeDisplayMode = 'questionFirst' | 'answerFirst' | 'optionsMasked' | 'answerMasked' | 'explanationMasked';

interface NavigationItem {
  key: ViewName;
  label: string;
  icon: ReactNode;
  priority: 'primary' | 'secondary';
}

interface PracticeState {
  session: PracticeSession;
  questions: StudyQuestion[];
  title: string;
  runMode: PracticeRunMode;
}

interface ExamState {
  exam: ExamSession;
  questions: StudyQuestion[];
  report: ExamReport | null;
}

interface AiSimilarQuestionDraft {
  question: string;
  referenceAnswer: string;
  explanation: string;
  type?: string;
  options?: string[];
}

interface LoginFormValues {
  username: string;
  password: string;
}

const QUESTION_IMAGE_FIELDS = ['questionHtml', 'answerHtml', 'explanationHtml'] as const;
const OPTION_IMAGE_FIELD_PREFIX = 'option:';
const IMAGE_RELATIVE_PATH_PATTERN = /^images\/[^/\\]+$/u;
const SPEED_ANSWER_KEYS = ['A', 'B', 'C', 'D'] as const;
const NEXT_QUESTION_SHORTCUT_KEY = 'ARROWRIGHT';
const PREVIOUS_QUESTION_SHORTCUT_KEY = 'ARROWLEFT';
const ANSWER_SUBMIT_SHORTCUT_KEY = 'ENTER';
const KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR = 'input, textarea, select';
const SPEED_MODE_NEXT_DELAY_MS = 180;
const REVIEW_INTERVAL_TEXT = '当天 / 1天 / 3天 / 7天 / 15天 / 30天';
const OPTION_LABEL_CODE_OFFSET = 'A'.charCodeAt(0);
const AUTH_EXPIRED_MESSAGE_KEY = 'auth-expired';
const AUTH_EXPIRED_MESSAGE_DURATION_SECONDS = 4;
const DASHBOARD_CHART_ITEM_LIMIT = 6;
const QUESTION_BANK_SEARCH_LIMIT = 80;
const INTERACTION_PREVIEW_LIMIT = 5;
const DEFAULT_AI_PLAN_REMAINING_DAYS = 20;
const DEFAULT_AI_PLAN_DAILY_HOURS = 2;
const DEFAULT_AI_PLAN_TOTAL_QUESTIONS = 900;
const CHART_PERCENT_MAX = 100;
const CHART_PERCENT_MIN = 0;
const DASHBOARD_GAUGE_SIZE = 112;
const CHART_COLORS = {
  progress: '#16736f',
  accuracy: '#c9792f',
  trend: '#16736f',
} as const;
const AI_EXPLAIN_QUICK_PROMPTS = [
  { label: '考什么', prompt: '这题考什么？请指出核心考点和常见陷阱。' },
  { label: '怎么记', prompt: '这题怎么记住？请给记忆方法。' },
  { label: '口诀', prompt: '有没有口诀？请给一个适合考前背诵的口诀。' },
  { label: '做法', prompt: '这类题怎么做？请给解题步骤。' },
] as const;
const AI_MEMORY_ACTION_LABELS: Record<AiMemoryKind, string> = {
  mnemonic: '生成口诀',
  analogy: '生成类比',
  speed: '速记法',
  knowledgeSummary: '知识点总结',
  cheatSheet: '考前小抄',
};
const AI_MEMORY_ACTIONS = AI_MEMORY_KINDS.map((kind) => ({ label: AI_MEMORY_ACTION_LABELS[kind], kind }));
const QUESTION_TAG_FILTER_OPTIONS = [
  { value: '', label: '全部标签' },
  { value: '高频', label: '高频' },
  { value: '重点', label: '重点' },
  { value: '易错', label: '易错' },
] as const;
const QUESTION_IMAGE_FIELD_OPTIONS = QUESTION_IMAGE_FIELDS.map((field) => ({ value: field, label: field }));
const MASTERY_LEVELS = [
  { score: 0, label: '未做' },
  { score: 1, label: '完全不会' },
  { score: 2, label: '有印象' },
  { score: 3, label: '模糊' },
  { score: 4, label: '基本会' },
  { score: 5, label: '已掌握' },
] as const;
const NAVIGATION_ITEMS: NavigationItem[] = [
  { key: 'dashboard', label: '工作台', icon: <BookOpen size={18} />, priority: 'primary' },
  { key: 'practice', label: '顺序刷题', icon: <Play size={18} />, priority: 'primary' },
  { key: 'wrong', label: '错题本', icon: <XCircle size={18} />, priority: 'primary' },
  { key: 'favorite', label: '收藏题', icon: <Bookmark size={18} />, priority: 'secondary' },
  { key: 'exam', label: '模拟考试', icon: <Timer size={18} />, priority: 'secondary' },
  { key: 'stats', label: '数据统计', icon: <BarChart3 size={18} />, priority: 'secondary' },
  { key: 'bank', label: '题库管理', icon: <Edit3 size={18} />, priority: 'secondary' },
  { key: 'plan', label: '学习计划', icon: <CalendarDays size={18} />, priority: 'secondary' },
];

export function App() {
  const { message } = AntdApp.useApp();
  const isMobile = useIsMobile();
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryResponse | null>(null);
  const [activeView, setActiveView] = useState<ViewName>('dashboard');
  const [practiceState, setPracticeState] = useState<PracticeState | null>(null);
  const [examState, setExamState] = useState<ExamState | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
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
    apiRequest<{ user: User }>('/api/auth/me')
      .then((response) => {
        setUser(response.user);
        return refreshDashboard();
      })
      .catch(() => setUser(null))
      .finally(() => setIsLoading(false));
  }, []);

  async function refreshDashboard() {
    const [statsResponse, categoryResponse] = await Promise.all([
      apiRequest<StatsOverview>('/api/stats/overview'),
      apiRequest<CategoryResponse>('/api/banks/1/categories'),
    ]);
    setStats(statsResponse);
    setCategories(categoryResponse);
  }

  async function handleLogin(username: string, password: string) {
    setErrorMessage('');
    const response = await apiRequest<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setUser(response.user);
    await refreshDashboard();
  }

  async function handleLogout() {
    setMobileMenuOpen(false);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        return;
      }
      throw error;
    }
    clearSessionState();
  }

  function clearSessionState(nextErrorMessage = '') {
    setUser(null);
    setPracticeState(null);
    setExamState(null);
    setStats(null);
    setCategories(null);
    setActiveView('dashboard');
    setMobileMenuOpen(false);
    setErrorMessage(nextErrorMessage);
  }

  function openView(viewName: ViewName) {
    setMobileMenuOpen(false);
    setActiveView(viewName);
  }

  async function startPractice(mode: PracticeMode, title: string, extra: Record<string, unknown> = {}, runMode: PracticeRunMode = 'normal') {
    setErrorMessage('');
    setMobileMenuOpen(false);
    const defaultPracticeLimit = mode === 'wrong' || mode === 'favorite'
      ? PRACTICE_LIMITS.WRONG_FAVORITE_MAX
      : mode === 'cramPack'
        ? PRACTICE_LIMITS.CRAM_PACK_MAX
        : PRACTICE_LIMITS.DEFAULT_BATCH_SIZE;
    const response = await apiRequest<{ session: PracticeSession }>('/api/practice/sessions', {
      method: 'POST',
      body: JSON.stringify({ mode, limit: defaultPracticeLimit, ...extra }),
    });
    const questionsResponse = await apiRequest<{ questions: StudyQuestion[] }>(`/api/practice/sessions/${response.session.id}/questions`);
    setPracticeState({ session: response.session, questions: questionsResponse.questions, title, runMode });
    let viewName: ViewName = 'practice';
    if (mode === 'wrong') {
      viewName = 'wrong';
    } else if (mode === 'favorite') {
      viewName = 'favorite';
    }
    setActiveView(viewName);
  }

  async function startExam() {
    setErrorMessage('');
    setMobileMenuOpen(false);
    const response = await apiRequest<{ exam: ExamSession; questions: StudyQuestion[] }>('/api/exams', {
      method: 'POST',
      body: JSON.stringify({
        questionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
        durationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
      }),
    });
    setExamState({ exam: response.exam, questions: response.questions, report: null });
    setActiveView('exam');
  }

  async function activateNavigation(viewName: ViewName) {
    if (viewName === 'practice') {
      await startPractice('sequential', '顺序刷题');
      return;
    }

    if (viewName === 'wrong') {
      await startPractice('wrong', '错题本');
      return;
    }

    if (viewName === 'favorite') {
      await startPractice('favorite', '收藏题');
      return;
    }

    if (viewName === 'exam') {
      await startExam();
      return;
    }

    openView(viewName);
  }

  function renderActiveView() {
    return (
      <>
        {errorMessage && <div className="error">{errorMessage}</div>}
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
        {(activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && practiceState && (
          <PracticePanel practiceState={practiceState} onRefresh={refreshDashboard} onError={setErrorMessage} />
        )}
        {(activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && !practiceState && (
          <EmptyPanel title={getNavigationLabel(activeView)} text="请选择练习入口" />
        )}
        {activeView === 'exam' && examState && (
          <ExamPanel examState={examState} onExamChange={setExamState} onRefresh={refreshDashboard} onError={setErrorMessage} />
        )}
        {activeView === 'exam' && !examState && <EmptyPanel title="模拟考试" text="请先创建考试" />}
        {activeView === 'stats' && <StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} />}
        {activeView === 'bank' && <QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'plan' && <StudyPlanPanel onStartPractice={startPractice} onError={setErrorMessage} />}
      </>
    );
  }

  if (isLoading) {
    return <div className="boot">加载中</div>;
  }

  if (!user) {
    return <LoginScreen errorMessage={errorMessage} onLogin={handleLogin} onError={setErrorMessage} />;
  }

  return (
    <ConfigProvider theme={{ algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { borderRadius: 6, colorPrimary: CHART_COLORS.progress } }}>
      {isMobile ? (
        <MobileAppShell
          activeView={activeView}
          darkMode={darkMode}
          user={user}
          onLogout={handleLogout}
          onNavigate={activateNavigation}
          onToggleDarkMode={() => setDarkMode((value) => !value)}
        >
          {renderActiveView()}
        </MobileAppShell>
      ) : (
        <DesktopAppShell
          activeView={activeView}
          darkMode={darkMode}
          user={user}
          onLogout={handleLogout}
          onNavigate={activateNavigation}
          onToggleDarkMode={() => setDarkMode((value) => !value)}
        >
          {renderActiveView()}
        </DesktopAppShell>
      )}
    </ConfigProvider>
  );
}

function DesktopAppShell({
  activeView,
  darkMode,
  user,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  const route = {
    path: '/',
    routes: NAVIGATION_ITEMS.map((item) => ({
      path: `/${item.key}`,
      key: item.key,
      name: item.label,
      icon: item.icon,
    })),
  };

  return (
    <div className={darkMode ? 'proAppShell dark' : 'proAppShell'}>
      <ProLayout
        title="HCIP 安全刷题"
        logo={<ShieldCheck size={24} />}
        route={route}
        location={{ pathname: `/${activeView}` }}
        menu={{ type: 'group' }}
        menuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const viewName = item.key as ViewName | undefined;
          return (
            <span className="proMenuItem" onClick={() => viewName && void onNavigate(viewName)}>
              {dom}
            </span>
          );
        }}
        avatarProps={{
          title: user.username,
          size: 'small',
        }}
        actionsRender={() => [
          <AntdButton
            key="theme"
            type="text"
            icon={darkMode ? <Sun size={17} /> : <Moon size={17} />}
            onClick={onToggleDarkMode}
          >
            {darkMode ? '日间' : '夜间'}
          </AntdButton>,
          <AntdButton key="logout" type="text" icon={<LogOut size={17} />} onClick={() => void onLogout()}>
            退出
          </AntdButton>,
        ]}
      >
        <PageContainer
          title={getNavigationLabel(activeView)}
          subTitle={activeView === 'dashboard' ? '按练习、考试、复习节奏统一调度' : undefined}
          extra={activeView === 'dashboard' ? <Tag color="success">Pro 工作台</Tag> : undefined}
        >
          <main className="proAppContent">{children}</main>
        </PageContainer>
      </ProLayout>
    </div>
  );
}

function MobileAppShell({
  activeView,
  darkMode,
  user,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  return (
    <div className={darkMode ? 'mobileAppShell dark' : 'mobileAppShell'}>
      <NavBar
        back={null}
        right={(
          <div className="mobileShellActions">
            <MobileButton size="mini" fill="none" onClick={onToggleDarkMode}>
              {darkMode ? <Sun size={17} /> : <Moon size={17} />}
            </MobileButton>
            <MobileButton size="mini" fill="none" onClick={() => void onLogout()}>
              <LogOut size={17} />
            </MobileButton>
          </div>
        )}
      >
        <span className="mobileShellTitle">HCIP 安全刷题</span>
      </NavBar>
      <div className="mobileShellUser">{user.username}</div>
      <main className="mobileAppContent">{children}</main>
      <TabBar activeKey={activeView} onChange={(key) => void onNavigate(key as ViewName)} className="mobileRouteTabs">
        {NAVIGATION_ITEMS.map((item) => (
          <TabBar.Item key={item.key} icon={item.icon} title={item.label} />
        ))}
      </TabBar>
    </div>
  );
}

function LoginScreen({
  errorMessage,
  onLogin,
  onError
}: {
  errorMessage: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const isMobile = useIsMobile();
  const [submitting, setSubmitting] = useState(false);

  async function submitLogin(values: LoginFormValues): Promise<boolean> {
    setSubmitting(true);
    try {
      await onLogin(values.username, values.password);
      return true;
    } catch (error) {
      onError(error instanceof Error ? error.message : '登录失败');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  if (isMobile) {
    return (
      <div className="loginPage mobileLoginPage">
        <MobileCard className="mobileLoginCard">
          <div className="loginMark">
            <ShieldCheck size={34} />
          </div>
          <h1>HCIP 安全刷题</h1>
          {errorMessage && <NoticeBar color="alert" content={errorMessage} className="loginAlert" />}
          <MobileForm
            layout="vertical"
            initialValues={{ username: 'admin', password: '' }}
            footer={(
              <MobileButton block color="primary" type="submit" loading={submitting}>
                登录
              </MobileButton>
            )}
            onFinish={(values) => {
              void submitLogin(values as LoginFormValues);
            }}
          >
            <MobileForm.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: '请输入账号' }]}
            >
              <MobileInput autoComplete="username" placeholder="请输入账号" />
            </MobileForm.Item>
            <MobileForm.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <MobileInput autoComplete="current-password" placeholder="请输入密码" type="password" />
            </MobileForm.Item>
          </MobileForm>
        </MobileCard>
      </div>
    );
  }

  return (
    <div className="loginPage">
      <LoginForm<LoginFormValues>
        className="loginPanel proLoginPanel"
        title="HCIP 安全刷题"
        logo={<ShieldCheck size={34} />}
        initialValues={{ username: 'admin', password: '' }}
        submitter={{
          searchConfig: { submitText: '登录' },
          submitButtonProps: {
            icon: <ShieldCheck size={18} />,
            loading: submitting,
            block: true,
          },
        }}
        onFinish={submitLogin}
      >
        {errorMessage && <Alert type="error" message={errorMessage} showIcon className="loginAlert" />}
        <ProFormText
          name="username"
          label="账号"
          fieldProps={{ autoComplete: 'username' }}
          rules={[{ required: true, message: '请输入账号' }]}
        />
        <ProFormText.Password
          name="password"
          label="密码"
          fieldProps={{ autoComplete: 'current-password' }}
          rules={[{ required: true, message: '请输入密码' }]}
        />
      </LoginForm>
    </div>
  );
}

function Dashboard({
  stats,
  categories,
  onStartPractice,
  onStartExam,
  onOpenView,
  onRefresh
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onStartExam: () => Promise<void>;
  onOpenView: (viewName: ViewName) => void;
  onRefresh: () => Promise<void>;
}) {
  return (
    <section>
      <PageHeader title="学习工作台" action={<IconButton label="刷新" icon={<RefreshCcw size={17} />} onClick={onRefresh} />} />
      <MotionList className="metricGrid">
        <Metric key="totalAnswered" label="累计答题" value={stats?.totalAnswered ?? 0} />
        <Metric key="correctRate" label="正确率" value={`${stats?.correctRate ?? 0}%`} />
        <Metric key="wrongCount" label="错题数" value={stats?.wrongCount ?? 0} />
        <Metric key="highFrequencyWrongCount" label="高频错题" value={stats?.highFrequencyWrongCount ?? 0} />
        <Metric key="todayAnswered" label="今日完成" value={stats?.todayAnswered ?? 0} />
        <Metric key="streakDays" label="连续学习" value={`${stats?.streakDays ?? 0}天`} />
        <Metric key="progressPercent" label="学习进度" value={`${stats?.progressPercent ?? 0}%`} />
      </MotionList>
      <DashboardCharts stats={stats} categories={categories} />
      <MotionList className="actionBand" type="alpha">
        <AntdButton key="sequential" type="primary" icon={<Play size={18} />} onClick={() => onStartPractice('sequential', '顺序刷题')}>
          顺序刷题
        </AntdButton>
        <AntdButton key="random" className="actionSecondary" icon={<RefreshCcw size={18} />} onClick={() => onStartPractice('random', '随机刷题')}>
          随机刷题
        </AntdButton>
        <AntdButton key="wrong" type="primary" icon={<XCircle size={18} />} onClick={() => onStartPractice('wrong', '错题本')}>
          错题本
        </AntdButton>
        <AntdButton key="unattempted" className="actionSecondary" icon={<Target size={18} />} onClick={() => onStartPractice('unattempted', '只刷未做题')}>
          未做题
        </AntdButton>
        <AntdButton key="highFrequency" type="primary" icon={<Flag size={18} />} onClick={() => onStartPractice('highFrequency', '高频题练习')}>
          高频题
        </AntdButton>
        <AntdButton key="highFrequencyWrong" type="primary" icon={<XCircle size={18} />} onClick={() => onStartPractice('highFrequencyWrong', '高频错题练习')}>
          高频错题
        </AntdButton>
        <AntdButton key="reviewDue" type="primary" icon={<CalendarDays size={18} />} onClick={() => onStartPractice('reviewDue', '今日待复习')}>
          待复习
        </AntdButton>
        <AntdButton key="memorize" type="primary" icon={<BookOpen size={18} />} onClick={() => onStartPractice('reviewDue', '题目背诵模式', { skipMastered: true }, 'memorize')}>
          背题模式
        </AntdButton>
        <AntdButton key="speed" type="primary" icon={<Target size={18} />} onClick={() => onStartPractice('random', '秒刷模式', { skipMastered: true }, 'speed')}>
          秒刷模式
        </AntdButton>
        <AntdButton key="exam" className="actionSecondary" icon={<Timer size={18} />} onClick={onStartExam}>
          模拟考试
        </AntdButton>
        <AntdButton key="cramPack" type="primary" icon={<Bookmark size={18} />} onClick={() => onStartPractice('cramPack', '考前必背题包', { skipMastered: true })}>
          必背题包
        </AntdButton>
        <AntdButton key="favorite" className="actionSecondary" icon={<Bookmark size={18} />} onClick={() => onStartPractice('favorite', '收藏题')}>
          收藏题
        </AntdButton>
        <AntdButton key="stats" className="actionSecondary" icon={<BarChart3 size={18} />} onClick={() => onOpenView('stats')}>
          数据统计
        </AntdButton>
        <AntdButton key="bank" className="actionSecondary" icon={<Edit3 size={18} />} onClick={() => onOpenView('bank')}>
          题库管理
        </AntdButton>
        <AntdButton key="plan" className="actionSecondary" icon={<CalendarDays size={18} />} onClick={() => onOpenView('plan')}>
          学习计划
        </AntdButton>
      </MotionList>
      <MotionList className="studyModeGrid">
        <div key="review-center" className="studyModePanel">
          <div>
            <strong>今日复习中心</strong>
            <span>错题 {stats?.wrongCount ?? 0} 道，今日已刷 {stats?.todayAnswered ?? 0} 道</span>
          </div>
          <AntdButton type="primary" onClick={() => onStartPractice('reviewDue', '今日待复习', { skipMastered: true })}>开始</AntdButton>
        </div>
        <div key="smart-repeat" className="studyModePanel">
          <div>
            <strong>智能组题</strong>
            <span>未掌握、反复错题、高频题优先，自动跳过已掌握题</span>
          </div>
          <AntdButton type="primary" onClick={() => onStartPractice('repeat', '智能强化组题', { skipMastered: true })}>组题</AntdButton>
        </div>
        <div key="ebbinghaus" className="studyModePanel">
          <div>
            <strong>艾宾浩斯复习</strong>
            <span>{REVIEW_INTERVAL_TEXT}</span>
          </div>
          <AntdButton type="primary" onClick={() => onStartPractice('reviewDue', '艾宾浩斯复习')}>复习</AntdButton>
        </div>
      </MotionList>
      <div className="sectionSplit">
        <div>
          <h2>章节练习</h2>
          <MotionList className="chapterList">
            {(categories?.chapters ?? []).map((chapter) => (
              <AntdButton
                key={chapter.name}
                className="chapterRow"
                block
                onClick={() => onStartPractice('chapter', chapter.name, { chapter: chapter.name })}
              >
                <span>{chapter.name}</span>
                <small>{chapter.questionCount} 题 · {chapter.correctRate}%</small>
              </AntdButton>
            ))}
          </MotionList>
        </div>
        <div>
          <h2>薄弱知识点</h2>
          <div className="weakList">
            {(stats?.weakKnowledgePoints ?? []).length === 0 && <span className="emptyText">暂无错题记录</span>}
            {(stats?.weakKnowledgePoints ?? []).map((item) => (
              <div key={item.knowledgePoint} className="weakItem">
                <span>{item.knowledgePoint}</span>
                <strong>{item.wrongCount}/{item.answered}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function DashboardCharts({ stats, categories }: { stats: StatsOverview | null; categories: CategoryResponse | null }) {
  const progressPercent = clampPercent(stats?.progressPercent ?? 0);
  const correctRate = clampPercent(stats?.correctRate ?? 0);
  const chapterChartData = (categories?.chapters ?? [])
    .slice(0, DASHBOARD_CHART_ITEM_LIMIT)
    .map((chapter) => ({
      chapter: chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answeredText: `${chapter.answered}/${chapter.questionCount}`,
    }));
  const examChartData = (stats?.examTrend ?? [])
    .slice(-DASHBOARD_CHART_ITEM_LIMIT)
    .map((exam) => ({
      exam: `第${exam.examId}次`,
      score: clampPercent(exam.score),
      submittedAt: exam.submittedAt.slice(0, 10),
    }));
  const completedText = stats
    ? `累计 ${stats.totalAnswered} 题，今日 ${stats.todayAnswered} 题`
    : '暂无答题数据';
  const accuracyText = stats
    ? `错题 ${stats.wrongCount} 道，收藏 ${stats.favoriteCount} 道`
    : '暂无正确率数据';

  return (
    <MotionList className="dashboardChartGridPro">
      <ProCard key="progress" title="学习进度" bordered>
        <div className="dashboardGaugeBody">
          <Gauge
            percent={progressPercent / CHART_PERCENT_MAX}
            height={DASHBOARD_GAUGE_SIZE}
            range={{ color: CHART_COLORS.progress }}
            statistic={{ content: { formatter: () => `${progressPercent}%` } }}
          />
          <div className="dashboardGaugeCopy">
            <strong><MotionValue value={`${progressPercent}%`} /></strong>
            <span>{completedText}</span>
          </div>
        </div>
      </ProCard>
      <ProCard key="accuracy" title="答题正确率" bordered>
        <div className="dashboardGaugeBody">
          <Gauge
            percent={correctRate / CHART_PERCENT_MAX}
            height={DASHBOARD_GAUGE_SIZE}
            range={{ color: CHART_COLORS.accuracy }}
            statistic={{ content: { formatter: () => `${correctRate}%` } }}
          />
          <div className="dashboardGaugeCopy">
            <strong><MotionValue value={`${correctRate}%`} /></strong>
            <span>{accuracyText}</span>
          </div>
        </div>
      </ProCard>
      <ProCard key="chapters" title="章节正确率" bordered>
        {chapterChartData.length === 0 && <span className="emptyText">暂无章节数据</span>}
        {chapterChartData.length > 0 && (
          <Column
            data={chapterChartData}
            xField="chapter"
            yField="correctRate"
            height={180}
            colorField="chapter"
            axis={{
              x: { labelAutoRotate: false, labelAutoHide: true },
              y: { title: false },
            }}
            tooltip={{
              items: [
                { field: 'correctRate', name: '正确率', valueFormatter: (value: number) => `${value}%` },
                { field: 'answeredText', name: '已答/总题' },
              ],
            }}
          />
        )}
      </ProCard>
      <ProCard key="exams" title="考试趋势" bordered>
        {examChartData.length === 0 && <span className="emptyText">暂无考试记录</span>}
        {examChartData.length > 0 && (
          <Line
            data={examChartData}
            xField="exam"
            yField="score"
            height={180}
            shapeField="smooth"
            colorField={() => CHART_COLORS.trend}
            point={{ sizeField: 4 }}
            tooltip={{
              items: [
                { field: 'score', name: '分数' },
                { field: 'submittedAt', name: '交卷日期' },
              ],
            }}
          />
        )}
      </ProCard>
    </MotionList>
  );
}

function PracticePanel({
  practiceState,
  onRefresh,
  onError
}: {
  practiceState: PracticeState;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [answeredQuestions, setAnsweredQuestions] = useState<Record<number, StudyQuestion>>({});
  const [questionStateOverrides, setQuestionStateOverrides] = useState<Record<number, StudyQuestion['state']>>({});
  const [answerMode, setAnswerMode] = useState<'immediate' | 'batch'>('immediate');
  const [showBatchAnswers, setShowBatchAnswers] = useState(false);
  const [memorizeDisplayMode, setMemorizeDisplayMode] = useState<MemorizeDisplayMode>('questionFirst');
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [isExplanationRevealed, setIsExplanationRevealed] = useState(false);
  const [areOptionsRevealed, setAreOptionsRevealed] = useState(false);
  const [interactionText, setInteractionText] = useState('');
  const [interactionType, setInteractionType] = useState<'notes' | 'feedback' | 'comments'>('notes');
  const [interactions, setInteractions] = useState<QuestionInteractions | null>(null);
  const [aiContent, setAiContent] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isAnswerDrawerOpen, setIsAnswerDrawerOpen] = useState(false);
  const currentQuestion = practiceState.questions[currentIndex];
  const answeredQuestion = currentQuestion ? answeredQuestions[currentQuestion.id] : null;
  const isMemorizeMode = practiceState.runMode === 'memorize';
  const isSpeedMode = practiceState.runMode === 'speed';
  const isFetchedMemorizeDetail = isMemorizeMode && Boolean(answeredQuestion);
  const hasSubmittedAnswer = Boolean(answeredQuestion) && !isFetchedMemorizeDetail;

  useEffect(() => {
    setCurrentIndex(0);
    setSelectedAnswers([]);
    setAnsweredQuestions({});
    setQuestionStateOverrides({});
    setShowBatchAnswers(false);
    setIsAnswerDrawerOpen(false);
    resetStudyModeRevealState();
  }, [practiceState.session.id]);

  useEffect(() => {
    setInteractions(null);
    setAiContent('');
    setIsAnswerDrawerOpen(false);
    if (!currentQuestion) {
      return;
    }
    apiRequest<QuestionInteractions>(`/api/questions/${currentQuestion.id}/interactions`)
      .then(setInteractions)
      .catch(() => setInteractions(null));
    if (isMemorizeMode) {
      apiRequest<{ question: StudyQuestion }>(`/api/questions/${currentQuestion.id}`)
        .then((response) => setAnsweredQuestions((current) => ({ ...current, [currentQuestion.id]: response.question })))
        .catch(() => undefined);
    }
  }, [currentQuestion?.id, isMemorizeMode, practiceState.session.id]);

  useKeyPress((event) => {
    if (!currentQuestion || (!isSpeedMode && !isMemorizeMode) || isKeyboardEventFromTextInput(event)) {
      return false;
    }

    const normalizedKey = getNormalizedKeyboardKey(event);
    return normalizedKey === NEXT_QUESTION_SHORTCUT_KEY
      || normalizedKey === PREVIOUS_QUESTION_SHORTCUT_KEY
      || normalizedKey === ANSWER_SUBMIT_SHORTCUT_KEY
      || SPEED_ANSWER_KEYS.includes(normalizedKey as (typeof SPEED_ANSWER_KEYS)[number]);
  }, (event) => {
    if (!currentQuestion) {
      return;
    }

    const normalizedKey = getNormalizedKeyboardKey(event);
    if (normalizedKey === NEXT_QUESTION_SHORTCUT_KEY) {
      event.preventDefault();
      goToQuestion(currentIndex + 1);
      return;
    }
    if (normalizedKey === PREVIOUS_QUESTION_SHORTCUT_KEY) {
      event.preventDefault();
      goToQuestion(currentIndex - 1);
      return;
    }
    if (normalizedKey === ANSWER_SUBMIT_SHORTCUT_KEY && isSpeedMode && selectedAnswers.length > 0 && !hasSubmittedAnswer) {
      event.preventDefault();
      void submitAnswer();
      return;
    }
    if (!SPEED_ANSWER_KEYS.includes(normalizedKey as (typeof SPEED_ANSWER_KEYS)[number])) {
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
      setSelectedAnswers(currentQuestion.type === '判断' ? [targetOption.text] : [targetOption.key]);
    }
  });

  function resetStudyModeRevealState() {
    setIsAnswerRevealed(false);
    setIsExplanationRevealed(false);
    setAreOptionsRevealed(false);
  }

  function goToQuestion(targetIndex: number) {
    const safeTargetIndex = Math.min(Math.max(targetIndex, 0), practiceState.questions.length - 1);
    setCurrentIndex(safeTargetIndex);
    setSelectedAnswers([]);
    setIsAnswerDrawerOpen(false);
    resetStudyModeRevealState();
  }

  async function submitAnswer() {
    if (!currentQuestion) {
      return;
    }
    try {
      const response = await apiRequest<{ result: { isCorrect: boolean }; question: StudyQuestion }>(
        `/api/practice/sessions/${practiceState.session.id}/answers`,
        {
          method: 'POST',
          body: JSON.stringify({
            questionId: currentQuestion.id,
            answers: selectedAnswers,
            elapsedSeconds: 0,
          }),
        },
      );
      setAnsweredQuestions((current) => ({ ...current, [currentQuestion.id]: response.question }));
      await onRefresh();
      if (isSpeedMode) {
        window.setTimeout(() => goToQuestion(currentIndex + 1), SPEED_MODE_NEXT_DELAY_MS);
      } else {
        setIsAnswerDrawerOpen(true);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : '提交失败');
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
      await onRefresh();
      return response.state;
    } catch (error) {
      onError(error instanceof Error ? error.message : '更新状态失败');
      return null;
    }
  }

  async function markMastery(mastery: '掌握' | '模糊' | '不会') {
    if (!currentQuestion) {
      return;
    }
    const updatedState = await updateState(currentQuestion.id, { mastery });
    if (updatedState && (isMemorizeMode || isSpeedMode)) {
      goToQuestion(currentIndex + 1);
    }
  }

  async function addInteraction() {
    if (!currentQuestion || interactionText.trim().length === 0) {
      return;
    }
    const endpoint = interactionType === 'notes'
      ? 'notes'
      : interactionType === 'feedback'
        ? 'feedback'
        : 'comments';
    await apiRequest(`/api/questions/${currentQuestion.id}/${endpoint}`, {
      method: 'POST',
      body: JSON.stringify({ content: interactionText.trim() }),
    });
    setInteractionText('');
    setInteractions(await apiRequest<QuestionInteractions>(`/api/questions/${currentQuestion.id}/interactions`));
  }

  async function runAiTool(tool: 'explain' | 'similar' | 'summary' | 'memory', options: { prompt?: string; kind?: AiMemoryKind } = {}) {
    if (!currentQuestion) {
      return;
    }
    setIsAiLoading(true);
    setAiContent('生成中...');
    try {
      if (tool === 'summary') {
        const response = await apiRequest<{ content: string }>('/api/ai/summary', {
          method: 'POST',
          body: JSON.stringify({ chapter: currentQuestion.chapter }),
        });
        setAiContent(response.content);
        return;
      }

      if (tool === 'memory') {
        const response = await apiRequest<{ content: string }>('/api/ai/memory', {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQuestion.id, kind: options.kind ?? 'mnemonic' }),
        });
        setAiContent(response.content);
        return;
      }

      if (tool === 'similar') {
        const variantSeed = `${currentQuestion.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const response = await apiRequest<{ question: AiSimilarQuestionDraft }>('/api/ai/similar', {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQuestion.id, variantSeed }),
        });
        setAiContent(formatSimilarQuestionDraft(response.question));
        return;
      }

      const response = await apiRequest<{ content: string }>('/api/ai/explain', {
            method: 'POST',
            body: JSON.stringify({ questionId: currentQuestion.id, prompt: options.prompt }),
      });
      setAiContent(response.content);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 生成失败';
      setAiContent(message);
      onError(message);
    } finally {
      setIsAiLoading(false);
    }
  }

  if (!currentQuestion) {
    return <EmptyPanel title={practiceState.title} text="暂无题目" />;
  }

  const shouldShowAnswer = hasSubmittedAnswer && (answerMode === 'immediate' || showBatchAnswers);
  const displayQuestion = answeredQuestion ?? {
    ...currentQuestion,
    state: questionStateOverrides[currentQuestion.id] ?? currentQuestion.state,
  };
  const masteryLevel = getMasteryLevel(displayQuestion);
  const shouldShowViewerAnswer = shouldShowAnswer || isMemorizeMode;
  const shouldRevealAnswer = shouldShowAnswer || isAnswerRevealed || memorizeDisplayMode === 'answerFirst';
  const shouldRevealExplanation = shouldShowAnswer || isExplanationRevealed;
  const shouldRevealOptions = !isMemorizeMode || memorizeDisplayMode !== 'optionsMasked' || areOptionsRevealed;
  const canSubmitAnswer = hasSelectedAnswer(displayQuestion, selectedAnswers);
  const canShowAnswerDrawer = isMemorizeMode || hasSubmittedAnswer || showBatchAnswers;

  function openAnswerDrawer() {
    if (isMemorizeMode) {
      setIsAnswerRevealed(true);
      setIsExplanationRevealed(true);
    } else if (answerMode === 'batch') {
      setShowBatchAnswers(true);
    }
    setIsAnswerDrawerOpen(true);
  }

  return (
    <section>
      <PageHeader
        title={practiceState.title}
        subtitle={`${currentIndex + 1}/${practiceState.questions.length}`}
        action={<ProgressPill value={practiceState.questions.length === 0 ? 0 : Math.round(((currentIndex + 1) / practiceState.questions.length) * 100)} />}
      />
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
          <Segmented value={answerMode} options={['immediate', 'batch']} labels={{ immediate: '立即看答案', batch: '整组看答案' }} onChange={(value) => setAnswerMode(value as 'immediate' | 'batch')} />
        )}
        {isMemorizeMode && (
          <div className="revealActions">
            <IconButton label="显示答案" icon={<CheckCircle2 size={17} />} onClick={() => setIsAnswerRevealed(true)} />
            <IconButton label="显示解析" icon={<BookOpen size={17} />} onClick={() => setIsExplanationRevealed(true)} />
            {memorizeDisplayMode === 'optionsMasked' && <IconButton label="显示选项" icon={<ClipboardList size={17} />} onClick={() => setAreOptionsRevealed(true)} />}
          </div>
        )}
        {isSpeedMode && <span className="shortcutHint">A/B/C/D 选项 · Enter 提交 · 方向键切题</span>}
        {!isMemorizeMode && answerMode === 'batch' && (
          <IconButton label="显示整组答案" icon={<BookOpen size={17} />} onClick={() => setShowBatchAnswers(true)} />
        )}
      </div>
      <div className="memoryStrip">
        <span>熟练度 {masteryLevel.score}：{masteryLevel.label}</span>
        <span>答对 {displayQuestion.state.correctCount} 次</span>
        <span>答错 {displayQuestion.state.wrongCount} 次</span>
        <span>下次复习 {displayQuestion.state.nextReviewAt ? displayQuestion.state.nextReviewAt.slice(0, 10) : '待安排'}</span>
      </div>
      <QuestionViewer
        question={displayQuestion}
        selectedAnswers={selectedAnswers}
        answered={shouldShowViewerAnswer}
        displayMode={isMemorizeMode ? memorizeDisplayMode : 'questionFirst'}
        revealAnswer={shouldRevealAnswer}
        revealExplanation={shouldRevealExplanation}
        revealOptions={shouldRevealOptions}
        onSelectedAnswersChange={setSelectedAnswers}
      />
      <div className="questionActions">
        <IconButton
          label={displayQuestion.state.isFavorite ? '取消收藏' : '收藏'}
          icon={<Star size={17} />}
          onClick={() => {
            void updateState(displayQuestion.id, { isFavorite: !displayQuestion.state.isFavorite });
          }}
        />
        <IconButton
          label={displayQuestion.state.isImportant ? '取消重点' : '重点题'}
          icon={<Flag size={17} />}
          onClick={() => {
            void updateState(displayQuestion.id, { isImportant: !displayQuestion.state.isImportant });
          }}
        />
        <Segmented
          value={displayQuestion.state.mastery ?? ''}
          options={['掌握', '模糊', '不会']}
          onChange={(value) => updateState(displayQuestion.id, { mastery: value })}
        />
        {(isMemorizeMode || isSpeedMode) && (
          <>
            <AntdButton onClick={() => markMastery('掌握')}>会了</AntdButton>
            <AntdButton onClick={() => markMastery('模糊')}>模糊</AntdButton>
            <AntdButton onClick={() => markMastery('不会')}>不会</AntdButton>
          </>
        )}
        {!hasSubmittedAnswer && !isMemorizeMode && (
          <AntdButton className="desktopSubmitButton" type="primary" icon={<CheckCircle2 size={18} />} onClick={submitAnswer} disabled={!canSubmitAnswer}>
            确定
          </AntdButton>
        )}
      </div>
      <div className="pager practicePager">
        <AntdButton
          disabled={currentIndex === 0}
          icon={<ChevronLeft size={18} />}
          onClick={() => goToQuestion(currentIndex - 1)}
        >
          上一题
        </AntdButton>
        <AntdButton
          disabled={currentIndex >= practiceState.questions.length - 1}
          onClick={() => goToQuestion(currentIndex + 1)}
        >
          下一题 <ChevronRight size={18} />
        </AntdButton>
      </div>
      <details className="assistPanel">
        <summary>
          <span>AI 辅助与笔记</span>
          <small>{aiContent ? '已生成内容' : '讲题、类似题、口诀、笔记'}</small>
        </summary>
        <div className="assistActions">
          <IconButton label="AI 讲题" icon={<Bot size={17} />} onClick={() => runAiTool('explain')} />
          <IconButton label="生成类似题" icon={<RefreshCcw size={17} />} onClick={() => runAiTool('similar')} />
          <IconButton label="总结章节" icon={<NotebookPen size={17} />} onClick={() => runAiTool('summary')} />
          <IconButton label="语音读题" icon={<MessageSquare size={17} />} onClick={() => speakText(displayQuestion.question)} />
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
        {aiContent && <pre aria-busy={isAiLoading}>{aiContent}</pre>}
        <div className="interactionEditor">
          <Segmented value={interactionType} options={['notes', 'feedback', 'comments']} labels={{ notes: '笔记', feedback: '纠错', comments: '评论' }} onChange={(value) => setInteractionType(value as 'notes' | 'feedback' | 'comments')} />
          <Input.TextArea value={interactionText} onChange={(event) => setInteractionText(event.target.value)} placeholder="记录笔记、纠错反馈或评论" />
          <AntdButton type="primary" icon={<NotebookPen size={18} />} onClick={addInteraction}>
            保存
          </AntdButton>
        </div>
        {interactions && (
          <div className="interactionList">
            {[...interactions.notes, ...interactions.feedback, ...interactions.comments].slice(0, INTERACTION_PREVIEW_LIMIT).map((item) => (
              <div key={`${item.id}-${item.createdAt}`}>{item.content}</div>
            ))}
          </div>
        )}
      </details>
      <div className="mobileQuestionBar">
        <AntdButton disabled={currentIndex === 0} icon={<ChevronLeft size={18} />} onClick={() => goToQuestion(currentIndex - 1)}>
          上一题
        </AntdButton>
        {!isMemorizeMode && !hasSubmittedAnswer ? (
          <AntdButton type="primary" disabled={!canSubmitAnswer} icon={<CheckCircle2 size={18} />} onClick={submitAnswer}>
            确定
          </AntdButton>
        ) : (
          <AntdButton type="primary" disabled={!canShowAnswerDrawer} icon={<BookOpen size={18} />} onClick={openAnswerDrawer}>
            解析
          </AntdButton>
        )}
        <AntdButton disabled={currentIndex >= practiceState.questions.length - 1} onClick={() => goToQuestion(currentIndex + 1)}>
          下一题 <ChevronRight size={18} />
        </AntdButton>
      </div>
      <div className={`mobileAnswerDrawer ${isAnswerDrawerOpen ? 'open' : ''}`} aria-hidden={!isAnswerDrawerOpen}>
        <div className="mobileAnswerDrawerHeader">
          <strong>答案与解析</strong>
          <AntdButton type="text" icon={<XCircle size={18} />} onClick={() => setIsAnswerDrawerOpen(false)} aria-label="关闭解析" />
        </div>
        <QuestionAnswerPanel
          question={displayQuestion}
          showAnswer={shouldRevealAnswer || isAnswerDrawerOpen}
          showExplanation={shouldRevealExplanation || isAnswerDrawerOpen}
        />
      </div>
    </section>
  );
}

function ExamPanel({
  examState,
  onExamChange,
  onRefresh,
  onError
}: {
  examState: ExamState;
  onExamChange: (state: ExamState) => void;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerMap, setAnswerMap] = useState<Record<number, string[]>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(examState.exam.durationMinutes * 60);
  const currentQuestion = examState.questions[currentIndex];

  useEffect(() => {
    if (examState.report) {
      return;
    }
    const timerId = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [examState.report]);

  useEffect(() => {
    if (remainingSeconds === 0 && !examState.report) {
      void submitExam();
    }
  }, [remainingSeconds, examState.report]);

  async function submitExam() {
    try {
      const response = await apiRequest<{ report: ExamReport }>(`/api/exams/${examState.exam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: examState.questions.map((question) => ({
            questionId: question.id,
            answers: answerMap[question.id] ?? [],
            elapsedSeconds: 0,
          })),
        }),
      });
      onExamChange({ ...examState, report: response.report });
      await onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : '交卷失败');
    }
  }

  if (examState.report) {
    return (
      <section>
        <PageHeader title="考试报告" subtitle={`得分 ${examState.report.score}`} />
        <div className="metricGrid">
          <Metric label="总题数" value={examState.report.totalQuestions} />
          <Metric label="答对" value={examState.report.correctCount} />
          <Metric label="正确率" value={`${examState.report.score}%`} />
          <Metric label="错题" value={examState.report.wrongQuestionIds.length} />
        </div>
      </section>
    );
  }

  if (!currentQuestion) {
    return <EmptyPanel title="模拟考试" text="暂无试题" />;
  }

  return (
    <section>
      <PageHeader
        title="模拟考试"
        subtitle={`${currentIndex + 1}/${examState.questions.length}`}
        action={<span className="timer"><Timer size={17} /> {formatDuration(remainingSeconds)}</span>}
      />
      <QuestionViewer
        question={currentQuestion}
        selectedAnswers={answerMap[currentQuestion.id] ?? []}
        answered={false}
        onSelectedAnswersChange={(answers) => setAnswerMap((current) => ({ ...current, [currentQuestion.id]: answers }))}
      />
      <div className="pager">
        <AntdButton disabled={currentIndex === 0} icon={<ChevronLeft size={18} />} onClick={() => setCurrentIndex((value) => Math.max(0, value - 1))}>
          上一题
        </AntdButton>
        <AntdButton disabled={currentIndex >= examState.questions.length - 1} onClick={() => setCurrentIndex((value) => Math.min(examState.questions.length - 1, value + 1))}>
          下一题 <ChevronRight size={18} />
        </AntdButton>
        <AntdButton className="examSubmitButton" danger type="primary" icon={<ClipboardList size={18} />} onClick={submitExam}>
          交卷
        </AntdButton>
      </div>
    </section>
  );
}

function QuestionViewer({
  question,
  selectedAnswers,
  answered,
  displayMode = 'questionFirst',
  revealAnswer,
  revealExplanation,
  revealOptions = true,
  onSelectedAnswersChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  answered: boolean;
  displayMode?: MemorizeDisplayMode;
  revealAnswer?: boolean;
  revealExplanation?: boolean;
  revealOptions?: boolean;
  onSelectedAnswersChange: (answers: string[]) => void;
}) {
  const shouldShowQuestionContent = displayMode !== 'answerFirst' || revealAnswer;
  const shouldShowAnswerContent = revealAnswer ?? answered;
  const shouldShowExplanationContent = revealExplanation ?? answered;
  const shouldShowAnswerBox = answered && (shouldShowAnswerContent || shouldShowExplanationContent || displayMode === 'answerMasked' || displayMode === 'explanationMasked');

  return (
    <article className="questionPanel">
      <div className="questionMeta">
        <span>#{question.questionNumber}</span>
        <span>{question.type}</span>
        <span>{question.chapter}</span>
        <span>{question.difficulty}</span>
      </div>
      {shouldShowQuestionContent ? (
        <HtmlContentWithImages
          className="questionText"
          html={question.questionHtml || question.question}
          images={question.images.filter((image) => image.field === 'questionHtml')}
        />
      ) : (
        <div className="reversePrompt">
          <span>参考答案</span>
          <strong>{question.referenceAnswer}</strong>
        </div>
      )}
      {revealOptions ? (
        <AnswerControl question={question} selectedAnswers={selectedAnswers} disabled={answered} onChange={onSelectedAnswersChange} />
      ) : (
        <div className="maskedBlock">选项已遮挡</div>
      )}
      <div className="tagLine">
        <span>{question.knowledgePoint}</span>
        {question.tags.map((tag) => <em key={tag}>{tag}</em>)}
      </div>
      {shouldShowAnswerBox && (
        <QuestionAnswerPanel question={question} showAnswer={shouldShowAnswerContent} showExplanation={shouldShowExplanationContent} />
      )}
    </article>
  );
}

function QuestionAnswerPanel({
  question,
  showAnswer,
  showExplanation,
}: {
  question: StudyQuestion;
  showAnswer: boolean;
  showExplanation: boolean;
}) {
  const answerImages = question.images.filter((image) => image.field === 'answerHtml' || image.field === 'explanationHtml');
  const answerDetailHtml = question.explanationHtml || (!question.explanation ? question.answerHtml ?? '' : '');

  return (
    <div className="answerBox">
      {showAnswer ? <strong>参考答案：{question.referenceAnswer}</strong> : <div className="maskedBlock">答案已遮挡</div>}
      {showExplanation && question.explanation && <p>{question.explanation}</p>}
      {showExplanation ? <HtmlContentWithImages html={answerDetailHtml} images={answerImages} /> : <div className="maskedBlock">解析已遮挡</div>}
    </div>
  );
}

function HtmlContentWithImages({ className, html, images }: { className?: string; html: string; images: QuestionImage[] }) {
  const missingImages = images.filter((image) => !htmlContainsImage(html, image));

  return (
    <div className={className}>
      {html && <div dangerouslySetInnerHTML={{ __html: html }} />}
      <ImageGallery images={missingImages} />
    </div>
  );
}

function ImageGallery({ images }: { images: QuestionImage[] }) {
  if (images.length === 0) {
    return null;
  }

  return (
    <div className="imageGallery">
      {images.map((image) => (
        <img key={`${image.field}:${image.relativePath}`} src={image.publicPath} alt="" />
      ))}
    </div>
  );
}

function htmlContainsImage(html: string, image: QuestionImage): boolean {
  return html.includes(image.publicPath) || html.includes(image.url) || html.includes(image.relativePath);
}

function AnswerControl({
  question,
  selectedAnswers,
  disabled,
  onChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  disabled: boolean;
  onChange: (answers: string[]) => void;
}) {
  if (question.type === '填空') {
    return (
      <Input
        className="answerInput"
        disabled={disabled}
        value={selectedAnswers[0] ?? ''}
        onChange={(event) => onChange([event.target.value])}
      />
    );
  }

  if (question.type === '拖拽' || question.type === '连线') {
    return (
      <Input.TextArea
        className="answerInput mapInput"
        disabled={disabled}
        value={selectedAnswers.join('，')}
        onChange={(event) => onChange(event.target.value.split(/[，,、\s]+/u).filter(Boolean))}
      />
    );
  }

  const isMultiple = question.type === '多选';
  return (
    <MotionList className="optionList">
      {question.options.map((option) => {
        const checked = selectedAnswers.includes(option.key) || selectedAnswers.includes(option.text);
        return (
          <label key={option.key} className={checked ? 'selected' : ''}>
            {isMultiple ? (
              <Checkbox
                disabled={disabled}
                checked={checked}
                onChange={(event) => {
                  onChange(event.target.checked ? [...selectedAnswers, option.key] : selectedAnswers.filter((value) => value !== option.key));
                }}
              />
            ) : (
              <Radio
                name={`question-${question.id}`}
                disabled={disabled}
                checked={checked}
                onChange={() => {
                  onChange(question.type === '判断' ? [option.text] : [option.key]);
                }}
              />
            )}
            <span>
              {option.key && question.type !== '判断' ? `${option.key}. ` : ''}{option.text}
            </span>
            <ImageGallery images={getOptionImages(question, option)} />
          </label>
        );
      })}
    </MotionList>
  );
}

function getOptionImages(question: StudyQuestion, option: StudyQuestion['options'][number]): QuestionImage[] {
  const optionImages = option.images ?? [];
  if (optionImages.length > 0) {
    return optionImages;
  }

  return question.images.filter((image) => image.field === optionImageField(option.key));
}

function optionImageField(optionKey: string): string {
  return `${OPTION_IMAGE_FIELD_PREFIX}${optionKey.trim().toUpperCase()}`;
}

function QuestionBankPanel({
  categories,
  onStartPractice,
  onError
}: {
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [chapter, setChapter] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [tag, setTag] = useState('');
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [selectedQuestion, setSelectedQuestion] = useState<StudyQuestion | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<StudyQuestion & { tagsText: string }>>({});

  async function searchQuestions() {
    const query = new URLSearchParams();
    if (keyword) query.set('keyword', keyword);
    if (chapter) query.set('chapter', chapter);
    if (type) query.set('type', type);
    if (difficulty) query.set('difficulty', difficulty);
    if (tag) query.set('tag', tag);
    query.set('limit', String(QUESTION_BANK_SEARCH_LIMIT));
    const response = await apiRequest<{ questions: StudyQuestion[] }>(`/api/questions?${query.toString()}`);
    setQuestions(response.questions);
    if (response.questions[0]) {
      selectQuestion(response.questions[0]);
    }
  }

  function selectQuestion(question: StudyQuestion) {
    setSelectedQuestion(question);
    setEditDraft({
      question: question.question,
      questionHtml: question.questionHtml,
      referenceAnswer: question.referenceAnswer,
      answerText: question.answerText,
      answerHtml: question.answerHtml,
      explanation: question.explanation,
      explanationHtml: question.explanationHtml,
      images: question.images.map((image) => ({ ...image })),
      chapter: question.chapter,
      knowledgePoint: question.knowledgePoint,
      difficulty: question.difficulty,
      source: question.source,
      tagsText: question.tags.join('，')
    });
  }

  async function saveQuestion() {
    if (!selectedQuestion) {
      return;
    }
    try {
      const response = await apiRequest<{ question: StudyQuestion }>(`/api/questions/${selectedQuestion.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question: editDraft.question,
          questionHtml: editDraft.questionHtml,
          referenceAnswer: editDraft.referenceAnswer,
          answerText: editDraft.answerText,
          answerHtml: editDraft.answerHtml,
          explanation: editDraft.explanation,
          explanationHtml: editDraft.explanationHtml,
          images: (editDraft.images ?? [])
            .filter((image) => image.url && IMAGE_RELATIVE_PATH_PATTERN.test(image.relativePath))
            .map((image) => ({
              field: image.field,
              url: image.url,
              relativePath: image.relativePath,
              publicPath: image.publicPath,
            })),
          chapter: editDraft.chapter,
          knowledgePoint: editDraft.knowledgePoint,
          difficulty: editDraft.difficulty,
          source: editDraft.source,
          tags: String(editDraft.tagsText ?? '').split(/[，,、\s]+/u).filter(Boolean),
        }),
      });
      setSelectedQuestion(response.question);
      setQuestions((current) => current.map((question) => question.id === response.question.id ? response.question : question));
    } catch (error) {
      onError(error instanceof Error ? error.message : '保存题目失败');
    }
  }

  useEffect(() => {
    void searchQuestions();
  }, []);

  return (
    <section>
      <PageHeader title="题库管理" subtitle="编辑题干、答案、解析、分类、难度、来源和标签" />
      <div className="filterPanel">
        <Input allowClear placeholder="搜索题干、解析、知识点" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        <Select
          value={chapter}
          onChange={setChapter}
          options={[
            { value: '', label: '全部章节' },
            ...(categories?.chapters ?? []).map((item) => ({ value: item.name, label: item.name })),
          ]}
        />
        <Select
          value={type}
          onChange={setType}
          options={[
            { value: '', label: '全部题型' },
            ...(categories?.questionTypes ?? []).map((item) => ({ value: item.type, label: item.type })),
          ]}
        />
        <Select
          value={difficulty}
          onChange={setDifficulty}
          options={[
            { value: '', label: '全部难度' },
            ...(categories?.difficulties ?? []).map((item) => ({ value: item.difficulty, label: item.difficulty })),
          ]}
        />
        <Select value={tag} onChange={setTag} options={[...QUESTION_TAG_FILTER_OPTIONS]} />
        <AntdButton type="primary" icon={<Search size={18} />} onClick={searchQuestions}>搜索</AntdButton>
      </div>
      <div className="managerGrid">
        <div className="questionList">
          {questions.map((question) => (
            <AntdButton key={question.id} block className={selectedQuestion?.id === question.id ? 'questionListItem active' : 'questionListItem'} onClick={() => selectQuestion(question)}>
              <strong>#{question.questionNumber} {question.type}</strong>
              <span>{question.question}</span>
            </AntdButton>
          ))}
        </div>
        <div className="editorPanel">
          {!selectedQuestion && <EmptyPanel title="题目编辑" text="请选择题目" />}
          {selectedQuestion && (
            <ProForm submitter={false} layout="vertical" className="questionEditorForm">
              <ProFormTextArea label="题干" fieldProps={{ value: editDraft.question ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, question: event.target.value })) }} />
              <ProFormTextArea label="题干 HTML" fieldProps={{ value: editDraft.questionHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, questionHtml: event.target.value })) }} />
              <ProFormText label="正确答案" fieldProps={{ value: editDraft.referenceAnswer ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, referenceAnswer: event.target.value })) }} />
              <ProFormTextArea label="答案 HTML" fieldProps={{ value: editDraft.answerHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, answerHtml: event.target.value })) }} />
              <ProFormTextArea label="答案解析" fieldProps={{ value: editDraft.explanation ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, explanation: event.target.value })) }} />
              <ProFormTextArea label="解析 HTML" fieldProps={{ value: editDraft.explanationHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, explanationHtml: event.target.value })) }} />
              <QuestionImageEditor
                images={editDraft.images ?? []}
                onChange={(images) => setEditDraft((current) => ({ ...current, images }))}
              />
              <div className="editorRow">
                <ProFormText label="章节" fieldProps={{ value: editDraft.chapter ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, chapter: event.target.value })) }} />
                <ProFormText label="知识点" fieldProps={{ value: editDraft.knowledgePoint ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, knowledgePoint: event.target.value })) }} />
              </div>
              <div className="editorRow">
                <ProFormText label="难度" fieldProps={{ value: editDraft.difficulty ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, difficulty: event.target.value })) }} />
                <ProFormText label="来源" fieldProps={{ value: editDraft.source ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, source: event.target.value })) }} />
              </div>
              <ProFormText label="标签" fieldProps={{ value: editDraft.tagsText ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, tagsText: event.target.value })) }} />
              <div className="questionActions">
                <AntdButton type="primary" icon={<CheckCircle2 size={18} />} onClick={saveQuestion}>保存题目</AntdButton>
                <AntdButton icon={<Filter size={18} />} onClick={() => onStartPractice('knowledge', selectedQuestion.knowledgePoint, { knowledgePoint: selectedQuestion.knowledgePoint })}>
                  练这个知识点
                </AntdButton>
              </div>
            </ProForm>
          )}
        </div>
      </div>
    </section>
  );
}

function QuestionImageEditor({ images, onChange }: { images: QuestionImage[]; onChange: (images: QuestionImage[]) => void }) {
  function updateImage(imageIndex: number, patch: Partial<QuestionImage>) {
    onChange(images.map((image, currentIndex) => {
      if (currentIndex !== imageIndex) {
        return image;
      }

      const relativePath = patch.relativePath ?? image.relativePath;
      return {
        ...image,
        ...patch,
        relativePath,
        publicPath: patch.publicPath ?? publicPathForRelativePath(relativePath)
      };
    }));
  }

  function addImage() {
    onChange([
      ...images,
      {
        field: 'questionHtml',
        url: '',
        relativePath: 'images/',
        localPath: '',
        publicPath: '/question-images/'
      }
    ]);
  }

  function removeImage(imageIndex: number) {
    onChange(images.filter((_, currentIndex) => currentIndex !== imageIndex));
  }

  return (
    <div className="imageEditor">
      <div className="editorSectionTitle">
        <span><ImageIcon size={17} /> 图片</span>
        <AntdButton type="text" icon={<Plus size={17} />} onClick={addImage} title="添加图片" />
      </div>
      {images.map((image, imageIndex) => (
        <div className="imageEditRow" key={`${image.field}:${image.relativePath}:${imageIndex}`}>
          <Select value={image.field} onChange={(field) => updateImage(imageIndex, { field })} options={QUESTION_IMAGE_FIELD_OPTIONS} />
          <Input value={image.url} placeholder="url" onChange={(event) => updateImage(imageIndex, { url: event.target.value })} />
          <Input value={image.relativePath} placeholder="relativePath" onChange={(event) => updateImage(imageIndex, { relativePath: event.target.value })} />
          <Input value={image.localPath} placeholder="localPath" onChange={(event) => updateImage(imageIndex, { localPath: event.target.value })} />
          {IMAGE_RELATIVE_PATH_PATTERN.test(image.relativePath) && <img src={publicPathForRelativePath(image.relativePath)} alt="" />}
          <AntdButton type="text" danger icon={<Trash2 size={17} />} onClick={() => removeImage(imageIndex)} title="删除图片" />
        </div>
      ))}
    </div>
  );
}

function publicPathForRelativePath(relativePath: string): string {
  const imageFileName = relativePath.split(/[\\/]/u).pop() ?? '';
  return `/question-images/${imageFileName}`;
}

function StudyPlanPanel({
  onStartPractice,
  onError
}: {
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [task, setTask] = useState<TodayStudyTask | null>(null);
  const [examDate, setExamDate] = useState('2026-07-09');
  const [dailyGoal, setDailyGoal] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_GOAL);
  const [targetScore, setTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [reminderTime, setReminderTime] = useState<string>(STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);
  const [aiRemainingDays, setAiRemainingDays] = useState(DEFAULT_AI_PLAN_REMAINING_DAYS);
  const [aiDailyHours, setAiDailyHours] = useState(DEFAULT_AI_PLAN_DAILY_HOURS);
  const [aiTotalQuestions, setAiTotalQuestions] = useState(DEFAULT_AI_PLAN_TOTAL_QUESTIONS);
  const [aiTargetScore, setAiTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [aiPlanContent, setAiPlanContent] = useState('');
  const [isAiPlanLoading, setIsAiPlanLoading] = useState(false);

  async function loadPlan() {
    const [planResponse, taskResponse] = await Promise.all([
      apiRequest<{ plan: StudyPlan | null }>('/api/study-plan'),
      apiRequest<{ task: TodayStudyTask }>('/api/study-plan/today'),
    ]);
    setPlan(planResponse.plan);
    setTask(taskResponse.task);
    setAiRemainingDays(taskResponse.task.remainingDays || DEFAULT_AI_PLAN_REMAINING_DAYS);
    setAiTotalQuestions(taskResponse.task.unattemptedCount || DEFAULT_AI_PLAN_TOTAL_QUESTIONS);
    if (planResponse.plan) {
      setExamDate(planResponse.plan.examDate);
      setDailyGoal(planResponse.plan.dailyGoal);
      setTargetScore(planResponse.plan.targetScore);
      setAiTargetScore(planResponse.plan.targetScore);
      setReminderTime(planResponse.plan.reminderTime ?? STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);
    }
  }

  async function savePlan() {
    try {
      const response = await apiRequest<{ plan: StudyPlan }>('/api/study-plan', {
        method: 'PUT',
        body: JSON.stringify({ examDate, dailyGoal, targetScore, reminderTime }),
      });
      setPlan(response.plan);
      await loadPlan();
    } catch (error) {
      onError(error instanceof Error ? error.message : '保存计划失败');
    }
  }

  async function generateAiStudyPlan() {
    setIsAiPlanLoading(true);
    setAiPlanContent('生成中...');
    try {
      const response = await apiRequest<{ content: string }>('/api/ai/study-plan', {
        method: 'POST',
        body: JSON.stringify({
          remainingDays: aiRemainingDays,
          dailyHours: aiDailyHours,
          totalQuestions: aiTotalQuestions,
          targetScore: aiTargetScore,
        }),
      });
      setAiPlanContent(response.content);
    } catch (error) {
      const message = error instanceof Error ? error.message : '生成计划失败';
      setAiPlanContent(message);
      onError(message);
    } finally {
      setIsAiPlanLoading(false);
    }
  }

  useEffect(() => {
    void loadPlan();
  }, []);

  return (
    <section>
      <PageHeader title="学习计划" subtitle={task?.summary} />
      <MotionList className="metricGrid">
        <Metric key="dailyQuestionGoal" label="每日目标" value={task?.dailyQuestionGoal ?? dailyGoal} />
        <Metric key="remainingDays" label="距离考试" value={`${task?.remainingDays ?? 0}天`} />
        <Metric key="todayDueCount" label="今日待复习" value={task?.todayDueCount ?? 0} />
        <Metric key="unattemptedCount" label="未做题" value={task?.unattemptedCount ?? 0} />
      </MotionList>
      <ProForm className="planEditor" layout="vertical" submitter={false}>
        <ProFormText
          name="examDate"
          label="考试日期"
          fieldProps={{ type: 'date', value: examDate, onChange: (event) => setExamDate(event.target.value) }}
        />
        <ProFormDigit
          name="dailyGoal"
          label="每日刷题目标"
          min={1}
          max={STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL}
          fieldProps={{ value: dailyGoal, onChange: (value) => setDailyGoal(Number(value ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_GOAL)) }}
        />
        <ProFormDigit
          name="targetScore"
          label="目标分"
          min={1}
          max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE}
          fieldProps={{ value: targetScore, onChange: (value) => setTargetScore(Number(value ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE)) }}
        />
        <ProFormText
          name="reminderTime"
          label="提醒时间"
          fieldProps={{ type: 'time', value: reminderTime, onChange: (event) => setReminderTime(event.target.value) }}
        />
        <AntdButton type="primary" icon={<CalendarDays size={18} />} onClick={savePlan}>保存计划</AntdButton>
      </ProForm>
      <div className="aiPlanPanel">
        <div className="editorSectionTitle">
          <span><Bot size={17} /> AI 复习计划</span>
          <AntdButton type="text" icon={<Bot size={17} />} onClick={generateAiStudyPlan} disabled={isAiPlanLoading} title="生成复习计划" />
        </div>
        <ProForm className="aiPlanForm" layout="vertical" submitter={false}>
          <ProFormDigit
            name="aiRemainingDays"
            label="剩余天数"
            min={1}
            fieldProps={{ value: aiRemainingDays, onChange: (value) => setAiRemainingDays(Number(value ?? DEFAULT_AI_PLAN_REMAINING_DAYS)) }}
          />
          <ProFormDigit
            name="aiDailyHours"
            label="每天小时"
            min={0.5}
            fieldProps={{ step: 0.5, value: aiDailyHours, onChange: (value) => setAiDailyHours(Number(value ?? DEFAULT_AI_PLAN_DAILY_HOURS)) }}
          />
          <ProFormDigit
            name="aiTotalQuestions"
            label="题库题数"
            min={1}
            fieldProps={{ value: aiTotalQuestions, onChange: (value) => setAiTotalQuestions(Number(value ?? DEFAULT_AI_PLAN_TOTAL_QUESTIONS)) }}
          />
          <ProFormDigit
            name="aiTargetScore"
            label="目标分"
            min={1}
            max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE}
            fieldProps={{ value: aiTargetScore, onChange: (value) => setAiTargetScore(Number(value ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE)) }}
          />
          <AntdButton type="primary" icon={<Bot size={18} />} onClick={generateAiStudyPlan} disabled={isAiPlanLoading}>生成计划</AntdButton>
        </ProForm>
        {aiPlanContent && <pre className="aiResult" aria-busy={isAiPlanLoading}>{aiPlanContent}</pre>}
      </div>
      <MotionList className="actionBand" type="alpha">
        <AntdButton key="today-task" type="primary" icon={<Target size={18} />} onClick={() => onStartPractice('unattempted', '每日未做题任务', { limit: dailyGoal })}>今日任务</AntdButton>
        <AntdButton key="review-due" type="primary" icon={<CalendarDays size={18} />} onClick={() => onStartPractice('reviewDue', '今日待复习')}>待复习题</AntdButton>
        <AntdButton key="repeat" type="primary" icon={<RefreshCcw size={18} />} onClick={() => onStartPractice('repeat', '反复练习')}>反复练习</AntdButton>
        <AntdButton key="high-frequency-wrong" type="primary" icon={<XCircle size={18} />} onClick={() => onStartPractice('highFrequencyWrong', '高频错题练习')}>高频错题</AntdButton>
        <AntdButton key="high-frequency" type="primary" icon={<Flag size={18} />} onClick={() => onStartPractice('highFrequency', '考前冲刺高频题')}>冲刺计划</AntdButton>
        <AntdButton key="cram-pack" type="primary" icon={<Bookmark size={18} />} onClick={() => onStartPractice('cramPack', '考前必背题包', { skipMastered: true })}>必背题包</AntdButton>
      </MotionList>
      <MotionList className="weakList">
        {(task?.phases ?? []).map((phase) => <div key={phase} className="weakItem"><span>{phase}</span></div>)}
      </MotionList>
    </section>
  );
}

function StatsPanel({ stats, categories, onRefresh }: { stats: StatsOverview | null; categories: CategoryResponse | null; onRefresh: () => Promise<void> }) {
  const [aiMistakeContent, setAiMistakeContent] = useState('');
  const [isAiMistakeLoading, setIsAiMistakeLoading] = useState(false);
  const chapterAccuracyData = (stats?.chapterAccuracy.length ? stats.chapterAccuracy : (categories?.chapters ?? []))
    .map((chapter) => ({
      chapter: 'chapter' in chapter ? chapter.chapter : chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answered: chapter.answered,
    }));
  const examTrendData = (stats?.examTrend ?? []).map((exam) => ({
    exam: `第${exam.examId}次`,
    score: clampPercent(exam.score),
    submittedAt: exam.submittedAt.slice(0, 10),
  }));

  async function analyzeMistakes() {
    setIsAiMistakeLoading(true);
    setAiMistakeContent('生成中...');
    try {
      const response = await apiRequest<{ content: string }>('/api/ai/mistakes', { method: 'POST' });
      setAiMistakeContent(response.content);
    } catch (error) {
      setAiMistakeContent(error instanceof Error ? error.message : '错因分析失败');
    } finally {
      setIsAiMistakeLoading(false);
    }
  }

  return (
    <section>
      <PageHeader
        title="数据统计"
        action={(
          <div className="headerActions">
            <IconButton label="AI 总结错因" icon={<Bot size={17} />} onClick={analyzeMistakes} />
            <IconButton label="刷新" icon={<RefreshCcw size={17} />} onClick={onRefresh} />
          </div>
        )}
      />
      <MotionList className="metricGrid">
        <Metric key="totalAnswered" label="累计答题" value={stats?.totalAnswered ?? 0} />
        <Metric key="correctRate" label="正确率" value={`${stats?.correctRate ?? 0}%`} />
        <Metric key="averageElapsedSeconds" label="平均用时" value={`${stats?.averageElapsedSeconds ?? 0}s`} />
        <Metric key="favoriteCount" label="收藏题" value={stats?.favoriteCount ?? 0} />
        <Metric key="highFrequencyWrongCount" label="高频错题" value={stats?.highFrequencyWrongCount ?? 0} />
      </MotionList>
      {aiMistakeContent && <pre className="aiResult" aria-busy={isAiMistakeLoading}>{aiMistakeContent}</pre>}
      <MotionList className="statsChartGrid">
        <ProCard key="chapterAccuracy" title="章节正确率" bordered>
          {chapterAccuracyData.length === 0 && <span className="emptyText">暂无章节数据</span>}
          {chapterAccuracyData.length > 0 && (
            <Column
              data={chapterAccuracyData}
              xField="chapter"
              yField="correctRate"
              height={300}
              colorField="chapter"
              axis={{
                x: { labelAutoHide: true },
                y: { title: false },
              }}
              tooltip={{
                items: [
                  { field: 'correctRate', name: '正确率', valueFormatter: (value: number) => `${value}%` },
                  { field: 'answered', name: '已答题数' },
                ],
              }}
            />
          )}
        </ProCard>
        <ProCard key="examTrend" title="考试趋势" bordered>
          {examTrendData.length === 0 && <span className="emptyText">暂无考试记录</span>}
          {examTrendData.length > 0 && (
            <Line
              data={examTrendData}
              xField="exam"
              yField="score"
              height={300}
              shapeField="smooth"
              colorField={() => CHART_COLORS.trend}
              point={{ sizeField: 4 }}
              tooltip={{
                items: [
                  { field: 'score', name: '分数' },
                  { field: 'submittedAt', name: '交卷日期' },
                ],
              }}
            />
          )}
        </ProCard>
      </MotionList>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <StatisticCard className="metric" statistic={{ title: label, value }} />
  );
}

function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="pageHeader">
      <div>
        <h1>{title}</h1>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {action}
    </header>
  );
}

function IconButton({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void | Promise<void> }) {
  return (
    <AntdButton className="iconButton" icon={icon} onClick={onClick} title={label}>
      {label}
    </AntdButton>
  );
}

function ProgressPill({ value }: { value: number }) {
  return <span className="progressPill"><Target size={17} /> <MotionValue value={`${value}%`} /></span>;
}

function getNavigationLabel(viewName: ViewName): string {
  return NAVIGATION_ITEMS.find((item) => item.key === viewName)?.label ?? '工作台';
}

function isKeyboardEventFromTextInput(event: KeyboardEvent): boolean {
  return event.target instanceof HTMLElement
    && Boolean(event.target.closest(KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR));
}

function getNormalizedKeyboardKey(event: KeyboardEvent): string {
  return event.key.toUpperCase();
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return CHART_PERCENT_MIN;
  }

  return Math.min(CHART_PERCENT_MAX, Math.max(CHART_PERCENT_MIN, Math.round(value)));
}

function getMasteryLevel(question: StudyQuestion) {
  if (question.state.mastery === '掌握') {
    return MASTERY_LEVELS[5];
  }
  if (question.state.mastery === '模糊') {
    return question.state.correctCount > question.state.wrongCount ? MASTERY_LEVELS[4] : MASTERY_LEVELS[3];
  }
  if (question.state.mastery === '不会') {
    return question.state.answeredCount > 0 ? MASTERY_LEVELS[1] : MASTERY_LEVELS[2];
  }
  return MASTERY_LEVELS[0];
}

function hasSelectedAnswer(question: StudyQuestion, selectedAnswers: string[]): boolean {
  if (question.type === '填空' || question.type === '拖拽' || question.type === '连线') {
    return selectedAnswers.some((answer) => answer.trim().length > 0);
  }

  return selectedAnswers.length > 0;
}

function Segmented({
  value,
  options,
  labels,
  onChange
}: {
  value: string;
  options: string[];
  labels?: Record<string, string>;
  onChange: (value: string) => void;
}) {
  const segmentedOptions = options.map((option) => ({
    label: labels?.[option] ?? option,
    value: option,
  }));

  return (
    <AntdSegmented
      className="appSegmented"
      value={value}
      options={segmentedOptions}
      onChange={(nextValue) => onChange(String(nextValue))}
    />
  );
}

function EmptyPanel({ title, text }: { title: string; text: string }) {
  return (
    <section>
      <PageHeader title={title} />
      <div className="emptyPanel">
        <Search size={26} />
        <span>{text}</span>
      </div>
    </section>
  );
}

function speakText(text: string) {
  if (!('speechSynthesis' in window)) {
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  window.speechSynthesis.speak(utterance);
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatSimilarQuestionDraft(draft: AiSimilarQuestionDraft): string {
  return [
    draft.type ? `题型：${draft.type}` : '',
    `题目：${draft.question}`,
    draft.options?.length
      ? `选项：\n${draft.options.map((option, index) => `${String.fromCharCode(OPTION_LABEL_CODE_OFFSET + index)}. ${option}`).join('\n')}`
      : '',
    `参考答案：${draft.referenceAnswer}`,
    `解析：${draft.explanation}`,
  ].filter(Boolean).join('\n');
}
