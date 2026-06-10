export interface User {
  id: number;
  username: string;
}

export interface QuestionOption {
  key: string;
  text: string;
  html: string;
  isReference: boolean;
  /**
   * 选项专属图片列表,由后端保证正确填充
   * 不应依赖前端 fallback 逻辑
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
  wrongCount: number;
  correctCount: number;
  answeredCount: number;
  lastAnsweredAt: string | null;
}

export interface StudyQuestion {
  id: number;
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
}

export interface PracticeSession {
  id: number;
  mode: string;
  questionIds: number[];
  createdAt: string;
}

export interface ExamSession {
  id: number;
  questionIds: number[];
  durationMinutes: number;
  startedAt: string;
  submittedAt: string | null;
}

export interface ExamReport {
  examId: number;
  totalQuestions: number;
  correctCount: number;
  score: number;
  elapsedSeconds: number;
  wrongQuestionIds: number[];
}

export interface CategoryResponse {
  chapters: Array<{ name: string; questionCount: number; answered: number; correctRate: number }>;
  questionTypes: Array<{ type: string; questionCount: number }>;
  difficulties: Array<{ difficulty: string; questionCount: number }>;
}

export interface StatsOverview {
  totalAnswered: number;
  correctRate: number;
  wrongCount: number;
  favoriteCount: number;
  todayAnswered: number;
  averageElapsedSeconds: number;
  chapterAccuracy: Array<{ chapter: string; answered: number; correctRate: number }>;
  weakKnowledgePoints: Array<{ knowledgePoint: string; wrongCount: number; answered: number }>;
  examTrend: Array<{ examId: number; score: number; submittedAt: string }>;
  highFrequencyWrongCount: number;
  streakDays: number;
  progressPercent: number;
}

export interface StudyPlan {
  examDate: string;
  dailyGoal: number;
  targetScore: number;
  reminderTime: string | null;
  updatedAt: string;
}

export interface TodayStudyTask {
  dailyQuestionGoal: number;
  remainingDays: number;
  todayDueCount: number;
  unattemptedCount: number;
  phases: string[];
  summary: string;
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

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ message: '请求失败' }));
    throw new Error(errorBody.message ?? '请求失败');
  }

  return response.json() as Promise<T>;
}
