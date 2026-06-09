import { FormEvent, ReactNode, useEffect, useState } from 'react';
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
} from './api/client';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, STUDY_PLAN_CONSTANTS } from './constants';

type ViewName = 'dashboard' | 'practice' | 'wrong' | 'favorite' | 'exam' | 'stats' | 'bank' | 'plan';
type PracticeMode = 'sequential' | 'random' | 'chapter' | 'knowledge' | 'wrong' | 'favorite' | 'unattempted' | 'highFrequency' | 'reviewDue' | 'repeat';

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


const QUESTION_IMAGE_FIELDS = ['questionHtml', 'answerHtml', 'explanationHtml'] as const;
const IMAGE_RELATIVE_PATH_PATTERN = /^images\/[^/\\]+$/u;

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryResponse | null>(null);
  const [activeView, setActiveView] = useState<ViewName>('dashboard');
  const [practiceState, setPracticeState] = useState<PracticeState | null>(null);
  const [examState, setExamState] = useState<ExamState | null>(null);
  const [darkMode, setDarkMode] = useState(false);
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
      body: JSON.stringify({ mode, limit: mode === 'wrong' || mode === 'favorite' ? PRACTICE_LIMITS.WRONG_FAVORITE_MAX : PRACTICE_LIMITS.DEFAULT_BATCH_SIZE, ...extra }),
    });
    const questionsResponse = await apiRequest<{ questions: StudyQuestion[] }>(`/api/practice/sessions/${response.session.id}/questions`);
    setPracticeState({ session: response.session, questions: questionsResponse.questions, title });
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

  if (isLoading) {
    return <div className="boot">加载中</div>;
  }

  if (!user) {
    return <LoginScreen errorMessage={errorMessage} onLogin={handleLogin} onError={setErrorMessage} />;
  }

  return (
    <div className={darkMode ? 'shell dark' : 'shell'}>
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
          <button className={activeView === 'bank' ? 'active' : ''} onClick={() => setActiveView('bank')}>
            <Edit3 size={18} /> 题库管理
          </button>
          <button className={activeView === 'plan' ? 'active' : ''} onClick={() => setActiveView('plan')}>
            <CalendarDays size={18} /> 学习计划
          </button>
        </nav>
        <button className="modeSwitch" onClick={() => setDarkMode((value) => !value)}>
          {darkMode ? <Sun size={18} /> : <Moon size={18} />} {darkMode ? '日间模式' : '夜间模式'}
        </button>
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
        {activeView === 'bank' && <QuestionBankPanel categories={categories} onStartPractice={startPractice} onError={setErrorMessage} />}
        {activeView === 'plan' && <StudyPlanPanel onStartPractice={startPractice} onError={setErrorMessage} />}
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
        <Metric label="连续学习" value={`${stats?.streakDays ?? 0}天`} />
        <Metric label="学习进度" value={`${stats?.progressPercent ?? 0}%`} />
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
        <button onClick={() => onStartPractice('unattempted', '只刷未做题')}>
          <Target size={18} /> 未做题
        </button>
        <button onClick={() => onStartPractice('highFrequency', '高频题练习')}>
          <Flag size={18} /> 高频题
        </button>
        <button onClick={() => onStartPractice('reviewDue', '今日待复习')}>
          <CalendarDays size={18} /> 待复习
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
  const [answerMode, setAnswerMode] = useState<'immediate' | 'batch'>('immediate');
  const [showBatchAnswers, setShowBatchAnswers] = useState(false);
  const [interactionText, setInteractionText] = useState('');
  const [interactionType, setInteractionType] = useState<'notes' | 'feedback' | 'comments'>('notes');
  const [interactions, setInteractions] = useState<QuestionInteractions | null>(null);
  const [aiContent, setAiContent] = useState('');
  const currentQuestion = practiceState.questions[currentIndex];
  const answeredQuestion = currentQuestion ? answeredQuestions[currentQuestion.id] : null;

  useEffect(() => {
    setCurrentIndex(0);
    setSelectedAnswers([]);
    setAnsweredQuestions({});
    setShowBatchAnswers(false);
  }, [practiceState.session.id]);

  useEffect(() => {
    setInteractions(null);
    setAiContent('');
    if (!currentQuestion) {
      return;
    }
    apiRequest<QuestionInteractions>(`/api/questions/${currentQuestion.id}/interactions`)
      .then(setInteractions)
      .catch(() => setInteractions(null));
  }, [currentQuestion?.id]);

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
    } catch (error) {
      onError(error instanceof Error ? error.message : '提交失败');
    }
  }

  async function updateState(questionId: number, patch: Record<string, unknown>) {
    const response = await apiRequest<{ state: StudyQuestion['state'] }>(`/api/questions/${questionId}/state`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setAnsweredQuestions((current) => {
      const existingQuestion = current[questionId];
      return existingQuestion ? { ...current, [questionId]: { ...existingQuestion, state: response.state } } : current;
    });
    await onRefresh();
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

  async function runAiTool(tool: 'explain' | 'similar' | 'summary') {
    if (!currentQuestion) {
      return;
    }
    if (tool === 'summary') {
      const response = await apiRequest<{ content: string }>('/api/ai/summary', {
        method: 'POST',
        body: JSON.stringify({ chapter: currentQuestion.chapter }),
      });
      setAiContent(response.content);
      return;
    }

    const response = await apiRequest<{ content?: string; question?: { question: string; referenceAnswer: string; explanation: string } }>(`/api/ai/${tool}`, {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQuestion.id }),
    });
    setAiContent(response.content ?? `${response.question?.question}\n参考答案：${response.question?.referenceAnswer}\n${response.question?.explanation}`);
  }

  if (!currentQuestion) {
    return <EmptyPanel title={practiceState.title} text="暂无题目" />;
  }

  const shouldShowAnswer = Boolean(answeredQuestion) && (answerMode === 'immediate' || showBatchAnswers);
  const displayQuestion = answeredQuestion ?? currentQuestion;

  return (
    <section>
      <PageHeader
        title={practiceState.title}
        subtitle={`${currentIndex + 1}/${practiceState.questions.length}`}
        action={<ProgressPill value={practiceState.questions.length === 0 ? 0 : Math.round(((currentIndex + 1) / practiceState.questions.length) * 100)} />}
      />
      <div className="toolbarLine">
        <Segmented value={answerMode} options={['immediate', 'batch']} labels={{ immediate: '立即看答案', batch: '整组看答案' }} onChange={(value) => setAnswerMode(value as 'immediate' | 'batch')} />
        {answerMode === 'batch' && (
          <IconButton label="显示整组答案" icon={<BookOpen size={17} />} onClick={() => setShowBatchAnswers(true)} />
        )}
      </div>
      <QuestionViewer
        question={displayQuestion}
        selectedAnswers={selectedAnswers}
        answered={shouldShowAnswer}
        onSelectedAnswersChange={setSelectedAnswers}
      />
      <div className="questionActions">
        <IconButton
          label={displayQuestion.state.isFavorite ? '取消收藏' : '收藏'}
          icon={<Star size={17} />}
          onClick={() => updateState(displayQuestion.id, { isFavorite: !displayQuestion.state.isFavorite })}
        />
        <IconButton
          label={displayQuestion.state.isImportant ? '取消重点' : '重点题'}
          icon={<Flag size={17} />}
          onClick={() => updateState(displayQuestion.id, { isImportant: !displayQuestion.state.isImportant })}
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
      <div className="assistPanel">
        <div className="assistActions">
          <IconButton label="AI 讲题" icon={<Bot size={17} />} onClick={() => runAiTool('explain')} />
          <IconButton label="生成类似题" icon={<RefreshCcw size={17} />} onClick={() => runAiTool('similar')} />
          <IconButton label="总结章节" icon={<NotebookPen size={17} />} onClick={() => runAiTool('summary')} />
          <IconButton label="语音读题" icon={<MessageSquare size={17} />} onClick={() => speakText(displayQuestion.question)} />
        </div>
        {aiContent && <pre>{aiContent}</pre>}
        <div className="interactionEditor">
          <Segmented value={interactionType} options={['notes', 'feedback', 'comments']} labels={{ notes: '笔记', feedback: '纠错', comments: '评论' }} onChange={(value) => setInteractionType(value as 'notes' | 'feedback' | 'comments')} />
          <textarea value={interactionText} onChange={(event) => setInteractionText(event.target.value)} placeholder="记录笔记、纠错反馈或评论" />
          <button className="primary" onClick={addInteraction}>
            <NotebookPen size={18} /> 保存
          </button>
        </div>
        {interactions && (
          <div className="interactionList">
            {[...interactions.notes, ...interactions.feedback, ...interactions.comments].slice(0, 5).map((item) => (
              <div key={`${item.id}-${item.createdAt}`}>{item.content}</div>
            ))}
          </div>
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
  const answerImages = question.images.filter((image) => image.field === 'answerHtml' || image.field === 'explanationHtml');
  const answerDetailHtml = question.explanationHtml || (!question.explanation ? question.answerHtml ?? '' : '');

  return (
    <article className="questionPanel">
      <div className="questionMeta">
        <span>#{question.questionNumber}</span>
        <span>{question.type}</span>
        <span>{question.chapter}</span>
        <span>{question.difficulty}</span>
      </div>
      <HtmlContentWithImages
        className="questionText"
        html={question.questionHtml || question.question}
        images={question.images.filter((image) => image.field === 'questionHtml')}
      />
      <AnswerControl question={question} selectedAnswers={selectedAnswers} disabled={answered} onChange={onSelectedAnswersChange} />
      <div className="tagLine">
        <span>{question.knowledgePoint}</span>
        {question.tags.map((tag) => <em key={tag}>{tag}</em>)}
      </div>
      {answered && (
        <div className="answerBox">
          <strong>参考答案：{question.referenceAnswer}</strong>
          {question.explanation && <p>{question.explanation}</p>}
          <HtmlContentWithImages html={answerDetailHtml} images={answerImages} />
        </div>
      )}
    </article>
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
            <ImageGallery images={option.images} />
          </label>
        );
      })}
    </div>
  );
}

function QuestionBankPanel({
  categories,
  onStartPractice,
  onError
}: {
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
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
    query.set('limit', '80');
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
        <input placeholder="搜索题干、解析、知识点" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        <select value={chapter} onChange={(event) => setChapter(event.target.value)}>
          <option value="">全部章节</option>
          {(categories?.chapters ?? []).map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">全部题型</option>
          {(categories?.questionTypes ?? []).map((item) => <option key={item.type} value={item.type}>{item.type}</option>)}
        </select>
        <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
          <option value="">全部难度</option>
          {(categories?.difficulties ?? []).map((item) => <option key={item.difficulty} value={item.difficulty}>{item.difficulty}</option>)}
        </select>
        <select value={tag} onChange={(event) => setTag(event.target.value)}>
          <option value="">全部标签</option>
          <option value="高频">高频</option>
          <option value="重点">重点</option>
          <option value="易错">易错</option>
        </select>
        <button className="primary" onClick={searchQuestions}><Search size={18} /> 搜索</button>
      </div>
      <div className="managerGrid">
        <div className="questionList">
          {questions.map((question) => (
            <button key={question.id} className={selectedQuestion?.id === question.id ? 'questionListItem active' : 'questionListItem'} onClick={() => selectQuestion(question)}>
              <strong>#{question.questionNumber} {question.type}</strong>
              <span>{question.question}</span>
            </button>
          ))}
        </div>
        <div className="editorPanel">
          {!selectedQuestion && <EmptyPanel title="题目编辑" text="请选择题目" />}
          {selectedQuestion && (
            <>
              <label>题干<textarea value={editDraft.question ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, question: event.target.value }))} /></label>
              <label>题干 HTML<textarea value={editDraft.questionHtml ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, questionHtml: event.target.value }))} /></label>
              <label>正确答案<input value={editDraft.referenceAnswer ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, referenceAnswer: event.target.value }))} /></label>
              <label>答案 HTML<textarea value={editDraft.answerHtml ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, answerHtml: event.target.value }))} /></label>
              <label>答案解析<textarea value={editDraft.explanation ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, explanation: event.target.value }))} /></label>
              <label>解析 HTML<textarea value={editDraft.explanationHtml ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, explanationHtml: event.target.value }))} /></label>
              <QuestionImageEditor
                images={editDraft.images ?? []}
                onChange={(images) => setEditDraft((current) => ({ ...current, images }))}
              />
              <div className="editorRow">
                <label>章节<input value={editDraft.chapter ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, chapter: event.target.value }))} /></label>
                <label>知识点<input value={editDraft.knowledgePoint ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, knowledgePoint: event.target.value }))} /></label>
              </div>
              <div className="editorRow">
                <label>难度<input value={editDraft.difficulty ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, difficulty: event.target.value }))} /></label>
                <label>来源<input value={editDraft.source ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, source: event.target.value }))} /></label>
              </div>
              <label>标签<input value={editDraft.tagsText ?? ''} onChange={(event) => setEditDraft((current) => ({ ...current, tagsText: event.target.value }))} /></label>
              <div className="questionActions">
                <button className="primary" onClick={saveQuestion}><CheckCircle2 size={18} /> 保存题目</button>
                <button onClick={() => onStartPractice('knowledge', selectedQuestion.knowledgePoint, { knowledgePoint: selectedQuestion.knowledgePoint })}>
                  <Filter size={18} /> 练这个知识点
                </button>
              </div>
            </>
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
        <button type="button" onClick={addImage} title="添加图片"><Plus size={17} /></button>
      </div>
      {images.map((image, imageIndex) => (
        <div className="imageEditRow" key={`${image.field}:${image.relativePath}:${imageIndex}`}>
          <select value={image.field} onChange={(event) => updateImage(imageIndex, { field: event.target.value })}>
            {QUESTION_IMAGE_FIELDS.map((field) => <option key={field} value={field}>{field}</option>)}
          </select>
          <input value={image.url} placeholder="url" onChange={(event) => updateImage(imageIndex, { url: event.target.value })} />
          <input value={image.relativePath} placeholder="relativePath" onChange={(event) => updateImage(imageIndex, { relativePath: event.target.value })} />
          <input value={image.localPath} placeholder="localPath" onChange={(event) => updateImage(imageIndex, { localPath: event.target.value })} />
          {IMAGE_RELATIVE_PATH_PATTERN.test(image.relativePath) && <img src={publicPathForRelativePath(image.relativePath)} alt="" />}
          <button type="button" onClick={() => removeImage(imageIndex)} title="删除图片"><Trash2 size={17} /></button>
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
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [task, setTask] = useState<TodayStudyTask | null>(null);
  const [examDate, setExamDate] = useState('2026-07-09');
  const [dailyGoal, setDailyGoal] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_GOAL);
  const [reminderTime, setReminderTime] = useState<string>(STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);

  async function loadPlan() {
    const [planResponse, taskResponse] = await Promise.all([
      apiRequest<{ plan: StudyPlan | null }>('/api/study-plan'),
      apiRequest<{ task: TodayStudyTask }>('/api/study-plan/today'),
    ]);
    setPlan(planResponse.plan);
    setTask(taskResponse.task);
    if (planResponse.plan) {
      setExamDate(planResponse.plan.examDate);
      setDailyGoal(planResponse.plan.dailyGoal);
      setReminderTime(planResponse.plan.reminderTime ?? '20:30');
    }
  }

  async function savePlan() {
    try {
      const response = await apiRequest<{ plan: StudyPlan }>('/api/study-plan', {
        method: 'PUT',
        body: JSON.stringify({ examDate, dailyGoal, reminderTime }),
      });
      setPlan(response.plan);
      await loadPlan();
    } catch (error) {
      onError(error instanceof Error ? error.message : '保存计划失败');
    }
  }

  useEffect(() => {
    void loadPlan();
  }, []);

  return (
    <section>
      <PageHeader title="学习计划" subtitle={task?.summary} />
      <div className="metricGrid">
        <Metric label="每日目标" value={task?.dailyQuestionGoal ?? dailyGoal} />
        <Metric label="距离考试" value={`${task?.remainingDays ?? 0}天`} />
        <Metric label="今日待复习" value={task?.todayDueCount ?? 0} />
        <Metric label="未做题" value={task?.unattemptedCount ?? 0} />
      </div>
      <div className="planEditor">
        <label>考试日期<input type="date" value={examDate} onChange={(event) => setExamDate(event.target.value)} /></label>
        <label>每日刷题目标<input type="number" value={dailyGoal} onChange={(event) => setDailyGoal(Number(event.target.value))} /></label>
        <label>提醒时间<input value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
        <button className="primary" onClick={savePlan}><CalendarDays size={18} /> 保存计划</button>
      </div>
      <div className="actionBand">
        <button onClick={() => onStartPractice('unattempted', '每日未做题任务', { limit: dailyGoal })}><Target size={18} /> 今日任务</button>
        <button onClick={() => onStartPractice('reviewDue', '今日待复习')}><CalendarDays size={18} /> 待复习题</button>
        <button onClick={() => onStartPractice('repeat', '反复练习')}><RefreshCcw size={18} /> 反复练习</button>
        <button onClick={() => onStartPractice('highFrequency', '考前冲刺高频题')}><Flag size={18} /> 冲刺计划</button>
      </div>
      <div className="weakList">
        {(task?.phases ?? []).map((phase) => <div key={phase} className="weakItem"><span>{phase}</span></div>)}
      </div>
    </section>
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
  return (
    <div className="segmented">
      {options.map((option) => (
        <button key={option} className={value === option ? 'active' : ''} onClick={() => onChange(option)}>
          {labels?.[option] ?? option}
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
