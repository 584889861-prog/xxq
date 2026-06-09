import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LogOut,
  Play,
  RefreshCcw,
  Search,
  ShieldCheck,
  Star,
  Target,
  Timer,
  XCircle
} from 'lucide-react';
import {
  apiRequest,
  CategoryResponse,
  ExamReport,
  ExamSession,
  PracticeSession,
  StatsOverview,
  StudyQuestion,
  User
} from './api/client';

type ViewName = 'dashboard' | 'practice' | 'wrong' | 'favorite' | 'exam' | 'stats';
type PracticeMode = 'sequential' | 'random' | 'chapter' | 'wrong' | 'favorite';

interface PracticeState {
  session: PracticeSession;
  questions: StudyQuestion[];
  title: string;
}

interface ExamState {
  exam: ExamSession;
  questions: StudyQuestion[];
  report: ExamReport | null;
}

const DEFAULT_EXAM_QUESTION_COUNT = 60;
const DEFAULT_EXAM_DURATION_MINUTES = 90;

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryResponse | null>(null);
  const [activeView, setActiveView] = useState<ViewName>('dashboard');
  const [practiceState, setPracticeState] = useState<PracticeState | null>(null);
  const [examState, setExamState] = useState<ExamState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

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
      apiRequest<CategoryResponse>('/api/banks/1/categories')
    ]);
    setStats(statsResponse);
    setCategories(categoryResponse);
  }

  async function handleLogin(username: string, password: string) {
    setErrorMessage('');
    const response = await apiRequest<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    setUser(response.user);
    await refreshDashboard();
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setPracticeState(null);
    setExamState(null);
    setStats(null);
    setCategories(null);
    setActiveView('dashboard');
  }

  async function startPractice(mode: PracticeMode, title: string, extra: Record<string, unknown> = {}) {
    setErrorMessage('');
    const response = await apiRequest<{ session: PracticeSession }>('/api/practice/sessions', {
      method: 'POST',
      body: JSON.stringify({ mode, limit: mode === 'wrong' || mode === 'favorite' ? 200 : 20, ...extra })
    });
    const questionsResponse = await apiRequest<{ questions: StudyQuestion[] }>(`/api/practice/sessions/${response.session.id}/questions`);
    setPracticeState({ session: response.session, questions: questionsResponse.questions, title });
    setActiveView(mode === 'wrong' ? 'wrong' : mode === 'favorite' ? 'favorite' : 'practice');
  }

  async function startExam() {
    setErrorMessage('');
    const response = await apiRequest<{ exam: ExamSession; questions: StudyQuestion[] }>('/api/exams', {
      method: 'POST',
      body: JSON.stringify({
        questionCount: DEFAULT_EXAM_QUESTION_COUNT,
        durationMinutes: DEFAULT_EXAM_DURATION_MINUTES
      })
    });
    setExamState({ exam: response.exam, questions: response.questions, report: null });
    setActiveView('exam');
  }

  if (isLoading) {
    return <div className="boot">加载中</div>;
  }

  if (!user) {
    return <LoginScreen errorMessage={errorMessage} onLogin={handleLogin} onError={setErrorMessage} />;
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <ShieldCheck size={26} />
          <div>
            <strong>HCIP 安全刷题</strong>
            <span>{user.username}</span>
          </div>
        </div>
        <nav>
          <button className={activeView === 'dashboard' ? 'active' : ''} onClick={() => setActiveView('dashboard')}>
            <BookOpen size={18} /> 工作台
          </button>
          <button className={activeView === 'practice' ? 'active' : ''} onClick={() => startPractice('sequential', '顺序刷题')}>
            <Play size={18} /> 顺序刷题
          </button>
          <button onClick={() => startPractice('random', '随机刷题')}>
            <RefreshCcw size={18} /> 随机刷题
          </button>
          <button className={activeView === 'wrong' ? 'active' : ''} onClick={() => startPractice('wrong', '错题本')}>
            <XCircle size={18} /> 错题本
          </button>
          <button className={activeView === 'favorite' ? 'active' : ''} onClick={() => startPractice('favorite', '收藏题')}>
            <Bookmark size={18} /> 收藏题
          </button>
          <button className={activeView === 'exam' ? 'active' : ''} onClick={startExam}>
            <Timer size={18} /> 模拟考试
          </button>
          <button className={activeView === 'stats' ? 'active' : ''} onClick={() => setActiveView('stats')}>
            <BarChart3 size={18} /> 数据统计
          </button>
        </nav>
        <button className="logout" onClick={handleLogout}>
          <LogOut size={18} /> 退出
        </button>
      </aside>

      <main className="main">
        {errorMessage && <div className="error">{errorMessage}</div>}
        {activeView === 'dashboard' && (
          <Dashboard
            stats={stats}
            categories={categories}
            onStartPractice={startPractice}
            onStartExam={startExam}
            onRefresh={refreshDashboard}
          />
        )}
        {(activeView === 'practice' || activeView === 'wrong' || activeView === 'favorite') && practiceState && (
          <PracticePanel practiceState={practiceState} onRefresh={refreshDashboard} onError={setErrorMessage} />
        )}
        {activeView === 'exam' && examState && (
          <ExamPanel examState={examState} onExamChange={setExamState} onRefresh={refreshDashboard} onError={setErrorMessage} />
        )}
        {activeView === 'stats' && <StatsPanel stats={stats} categories={categories} onRefresh={refreshDashboard} />}
      </main>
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
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await onLogin(username, password);
    } catch (error) {
      onError(error instanceof Error ? error.message : '登录失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="loginPage">
      <form className="loginPanel" onSubmit={submitLogin}>
        <div className="loginMark">
          <ShieldCheck size={34} />
        </div>
        <h1>HCIP 安全刷题</h1>
        <label>
          账号
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
        </label>
        <label>
          密码
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        {errorMessage && <div className="formError">{errorMessage}</div>}
        <button type="submit" disabled={submitting}>
          <ShieldCheck size={18} /> 登录
        </button>
      </form>
    </div>
  );
}

function Dashboard({
  stats,
  categories,
  onStartPractice,
  onStartExam,
  onRefresh
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
  onStartExam: () => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  return (
    <section>
      <PageHeader title="学习工作台" action={<IconButton label="刷新" icon={<RefreshCcw size={17} />} onClick={onRefresh} />} />
      <div className="metricGrid">
        <Metric label="累计答题" value={stats?.totalAnswered ?? 0} />
        <Metric label="正确率" value={`${stats?.correctRate ?? 0}%`} />
        <Metric label="错题数" value={stats?.wrongCount ?? 0} />
        <Metric label="今日完成" value={stats?.todayAnswered ?? 0} />
      </div>
      <div className="actionBand">
        <button onClick={() => onStartPractice('sequential', '顺序刷题')}>
          <Play size={18} /> 顺序刷题
        </button>
        <button onClick={() => onStartPractice('random', '随机刷题')}>
          <RefreshCcw size={18} /> 随机刷题
        </button>
        <button onClick={() => onStartPractice('wrong', '错题本')}>
          <XCircle size={18} /> 错题本
        </button>
        <button onClick={onStartExam}>
          <Timer size={18} /> 模拟考试
        </button>
      </div>
      <div className="sectionSplit">
        <div>
          <h2>章节练习</h2>
          <div className="chapterList">
            {(categories?.chapters ?? []).map((chapter) => (
              <button
                key={chapter.name}
                className="chapterRow"
                onClick={() => onStartPractice('chapter', chapter.name, { chapter: chapter.name })}
              >
                <span>{chapter.name}</span>
                <small>{chapter.questionCount} 题 · {chapter.correctRate}%</small>
              </button>
            ))}
          </div>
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
  const currentQuestion = practiceState.questions[currentIndex];
  const answeredQuestion = currentQuestion ? answeredQuestions[currentQuestion.id] : null;

  useEffect(() => {
    setCurrentIndex(0);
    setSelectedAnswers([]);
    setAnsweredQuestions({});
  }, [practiceState.session.id]);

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
            elapsedSeconds: 0
          })
        }
      );
      setAnsweredQuestions((current) => ({ ...current, [currentQuestion.id]: response.question }));
      await onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : '提交失败');
    }
  }

  async function updateState(questionId: number, patch: Record<string, unknown>) {
    const response = await apiRequest<{ state: StudyQuestion['state'] }>(`/api/questions/${questionId}/state`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
    setAnsweredQuestions((current) => {
      const existingQuestion = current[questionId];
      return existingQuestion ? { ...current, [questionId]: { ...existingQuestion, state: response.state } } : current;
    });
    await onRefresh();
  }

  if (!currentQuestion) {
    return <EmptyPanel title={practiceState.title} text="暂无题目" />;
  }

  const displayQuestion = answeredQuestion ?? currentQuestion;

  return (
    <section>
      <PageHeader
        title={practiceState.title}
        subtitle={`${currentIndex + 1}/${practiceState.questions.length}`}
        action={<ProgressPill value={practiceState.questions.length === 0 ? 0 : Math.round(((currentIndex + 1) / practiceState.questions.length) * 100)} />}
      />
      <QuestionViewer
        question={displayQuestion}
        selectedAnswers={selectedAnswers}
        answered={Boolean(answeredQuestion)}
        onSelectedAnswersChange={setSelectedAnswers}
      />
      <div className="questionActions">
        <IconButton
          label={displayQuestion.state.isFavorite ? '取消收藏' : '收藏'}
          icon={<Star size={17} />}
          onClick={() => updateState(displayQuestion.id, { isFavorite: !displayQuestion.state.isFavorite })}
        />
        <Segmented
          value={displayQuestion.state.mastery ?? ''}
          options={['掌握', '模糊', '不会']}
          onChange={(value) => updateState(displayQuestion.id, { mastery: value })}
        />
        {!answeredQuestion && (
          <button className="primary" onClick={submitAnswer}>
            <CheckCircle2 size={18} /> 提交答案
          </button>
        )}
      </div>
      <div className="pager">
        <button
          disabled={currentIndex === 0}
          onClick={() => {
            setCurrentIndex((value) => Math.max(0, value - 1));
            setSelectedAnswers([]);
          }}
        >
          <ChevronLeft size={18} /> 上一题
        </button>
        <button
          disabled={currentIndex >= practiceState.questions.length - 1}
          onClick={() => {
            setCurrentIndex((value) => Math.min(practiceState.questions.length - 1, value + 1));
            setSelectedAnswers([]);
          }}
        >
          下一题 <ChevronRight size={18} />
        </button>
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
  const currentQuestion = examState.questions[currentIndex];
  const remainingMinutes = Math.max(0, examState.exam.durationMinutes);

  async function submitExam() {
    try {
      const response = await apiRequest<{ report: ExamReport }>(`/api/exams/${examState.exam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: examState.questions.map((question) => ({
            questionId: question.id,
            answers: answerMap[question.id] ?? [],
            elapsedSeconds: 0
          }))
        })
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
        action={<span className="timer"><Timer size={17} /> {remainingMinutes} 分钟</span>}
      />
      <QuestionViewer
        question={currentQuestion}
        selectedAnswers={answerMap[currentQuestion.id] ?? []}
        answered={false}
        onSelectedAnswersChange={(answers) => setAnswerMap((current) => ({ ...current, [currentQuestion.id]: answers }))}
      />
      <div className="pager">
        <button disabled={currentIndex === 0} onClick={() => setCurrentIndex((value) => Math.max(0, value - 1))}>
          <ChevronLeft size={18} /> 上一题
        </button>
        <button disabled={currentIndex >= examState.questions.length - 1} onClick={() => setCurrentIndex((value) => Math.min(examState.questions.length - 1, value + 1))}>
          下一题 <ChevronRight size={18} />
        </button>
        <button className="danger" onClick={submitExam}>
          <ClipboardList size={18} /> 交卷
        </button>
      </div>
    </section>
  );
}

function QuestionViewer({
  question,
  selectedAnswers,
  answered,
  onSelectedAnswersChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  answered: boolean;
  onSelectedAnswersChange: (answers: string[]) => void;
}) {
  return (
    <article className="questionPanel">
      <div className="questionMeta">
        <span>#{question.questionNumber}</span>
        <span>{question.type}</span>
        <span>{question.chapter}</span>
        <span>{question.difficulty}</span>
      </div>
      <div className="questionText" dangerouslySetInnerHTML={{ __html: question.questionHtml || question.question }} />
      <AnswerControl question={question} selectedAnswers={selectedAnswers} disabled={answered} onChange={onSelectedAnswersChange} />
      <div className="tagLine">
        <span>{question.knowledgePoint}</span>
        {question.tags.map((tag) => <em key={tag}>{tag}</em>)}
      </div>
      {answered && (
        <div className="answerBox">
          <strong>参考答案：{question.referenceAnswer}</strong>
          {question.explanation && <p>{question.explanation}</p>}
          {question.explanationHtml && <div dangerouslySetInnerHTML={{ __html: question.explanationHtml }} />}
          {!question.explanation && question.answerHtml && <div dangerouslySetInnerHTML={{ __html: question.answerHtml }} />}
        </div>
      )}
    </article>
  );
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
      <input
        className="answerInput"
        disabled={disabled}
        value={selectedAnswers[0] ?? ''}
        onChange={(event) => onChange([event.target.value])}
      />
    );
  }

  if (question.type === '拖拽' || question.type === '连线') {
    return (
      <textarea
        className="answerInput mapInput"
        disabled={disabled}
        value={selectedAnswers.join('，')}
        onChange={(event) => onChange(event.target.value.split(/[，,、\s]+/u).filter(Boolean))}
      />
    );
  }

  const isMultiple = question.type === '多选';
  return (
    <div className="optionList">
      {question.options.map((option) => {
        const checked = selectedAnswers.includes(option.key) || selectedAnswers.includes(option.text);
        return (
          <label key={option.key} className={checked ? 'selected' : ''}>
            <input
              type={isMultiple ? 'checkbox' : 'radio'}
              name={`question-${question.id}`}
              disabled={disabled}
              checked={checked}
              onChange={(event) => {
                if (isMultiple) {
                  onChange(event.target.checked ? [...selectedAnswers, option.key] : selectedAnswers.filter((value) => value !== option.key));
                } else {
                  onChange(question.type === '判断' ? [option.text] : [option.key]);
                }
              }}
            />
            <span>{option.key && question.type !== '判断' ? `${option.key}. ` : ''}{option.text}</span>
          </label>
        );
      })}
    </div>
  );
}

function StatsPanel({ stats, categories, onRefresh }: { stats: StatsOverview | null; categories: CategoryResponse | null; onRefresh: () => Promise<void> }) {
  return (
    <section>
      <PageHeader title="数据统计" action={<IconButton label="刷新" icon={<RefreshCcw size={17} />} onClick={onRefresh} />} />
      <div className="metricGrid">
        <Metric label="累计答题" value={stats?.totalAnswered ?? 0} />
        <Metric label="正确率" value={`${stats?.correctRate ?? 0}%`} />
        <Metric label="平均用时" value={`${stats?.averageElapsedSeconds ?? 0}s`} />
        <Metric label="收藏题" value={stats?.favoriteCount ?? 0} />
      </div>
      <div className="sectionSplit">
        <div>
          <h2>章节正确率</h2>
          <div className="barList">
            {(categories?.chapters ?? []).map((chapter) => (
              <div key={chapter.name} className="barRow">
                <span>{chapter.name}</span>
                <div><i style={{ width: `${chapter.correctRate}%` }} /></div>
                <strong>{chapter.correctRate}%</strong>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2>考试趋势</h2>
          <div className="weakList">
            {(stats?.examTrend ?? []).length === 0 && <span className="emptyText">暂无考试记录</span>}
            {(stats?.examTrend ?? []).map((exam) => (
              <div key={exam.examId} className="weakItem">
                <span>第 {exam.examId} 次</span>
                <strong>{exam.score}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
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
    <button className="iconButton" onClick={onClick} title={label}>
      {icon}
      {label}
    </button>
  );
}

function ProgressPill({ value }: { value: number }) {
  return <span className="progressPill"><Target size={17} /> {value}%</span>;
}

function Segmented({ value, options, onChange }: { value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button key={option} className={value === option ? 'active' : ''} onClick={() => onChange(option)}>
          {option}
        </button>
      ))}
    </div>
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
