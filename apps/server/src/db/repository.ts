import type { JudgementResult, Question, QuestionClassification, QuestionImage } from '../core/types.js';
import type { ExamRepository } from './repositories/exam-repository.js';
import type { InteractionRepository } from './repositories/interaction-repository.js';
import type { PracticeRepository } from './repositories/practice-repository.js';
import type { QuestionRepository } from './repositories/question-repository.js';
import type { StatsRepository } from './repositories/stats-repository.js';
import type { StudyPlanRepository } from './repositories/study-plan-repository.js';
import type { UserRepository } from './repositories/user-repository.js';

export type PracticeMode =
  | 'sequential'
  | 'random'
  | 'chapter'
  | 'knowledge'
  | 'wrong'
  | 'favorite'
  | 'unattempted'
  | 'highFrequency'
  | 'highFrequencyWrong'
  | 'reviewDue'
  | 'cramPack'
  | 'repeat';

export type MasteryState = '掌握' | '模糊' | '不会';

export interface AppUser {
  id: number;
  username: string;
}

export interface QuestionState {
  questionId: number;
  isFavorite: boolean;
  isImportant: boolean;
  mastery: MasteryState | null;
  reviewLevel: number;
  nextReviewAt: string | null;
  /**
   * Current unresolved wrong-answer streak. A correct answer resets it to 0.
   */
  wrongCount: number;
  correctCount: number;
  answeredCount: number;
  lastAnsweredAt: string | null;
}

export interface StudyQuestion extends Question {
  id: number;
  chapter: string;
  knowledgePoint: string;
  difficulty: string;
  source: string;
  tags: string[];
  state: QuestionState;
}

export interface PracticeSession {
  id: number;
  mode: PracticeMode;
  questionIds: number[];
  createdAt: string;
}

export interface AnswerRecordResult {
  result: JudgementResult;
  question: StudyQuestion;
  state: QuestionState;
}

export interface ExamSession {
  id: number;
  questionIds: number[];
  durationMinutes: number;
  startedAt: string;
  submittedAt: string | null;
}

export interface ExamAnswerInput {
  questionId: number;
  answers: string[];
  elapsedSeconds: number;
}

export interface ExamReport {
  examId: number;
  totalQuestions: number;
  correctCount: number;
  score: number;
  elapsedSeconds: number;
  wrongQuestionIds: number[];
}

export interface StudyStats {
  totalAnswered: number;
  answeredQuestionCount: number;
  correctAnswerCount: number;
  historicalWrongAnswerCount: number;
  unresolvedWrongCount: number;
  correctRate: number;
  /**
   * Backward-compatible alias of unresolvedWrongCount.
   */
  wrongCount: number;
  favoriteCount: number;
  todayAnswered: number;
  averageElapsedSeconds: number;
  chapterAccuracy: Array<{
    chapter: string;
    answered: number;
    correctRate: number;
  }>;
  weakKnowledgePoints: Array<{
    knowledgePoint: string;
    wrongCount: number;
    answered: number;
  }>;
  examTrend: Array<{
    examId: number;
    score: number;
    submittedAt: string;
  }>;
  highFrequencyWrongCount: number;
  streakDays: number;
  progressPercent: number;
}

export interface CreatePracticeInput {
  userId: number;
  mode: PracticeMode;
  limit?: number;
  chapter?: string;
  knowledgePoint?: string;
  type?: string;
  difficulty?: string;
  tag?: string;
  keyword?: string;
  skipMastered?: boolean;
}

export interface SearchQuestionsInput {
  userId: number;
  keyword?: string;
  chapter?: string;
  knowledgePoint?: string;
  type?: string;
  difficulty?: string;
  source?: string;
  tag?: string;
  scope?: 'wrong' | 'favorite' | 'unattempted' | 'highFrequency' | 'highFrequencyWrong' | 'reviewDue' | 'cramPack';
  limit?: number;
  offset?: number;
}

export interface UpdateQuestionInput {
  questionId: number;
  question?: string;
  questionHtml?: string;
  options?: Array<{
    key: string;
    text: string;
    html?: string;
    isReference?: boolean;
  }>;
  images?: Array<Pick<QuestionImage, 'field' | 'url' | 'relativePath'> & Partial<Pick<QuestionImage, 'publicPath'>>>;
  referenceAnswer?: string;
  answerText?: string;
  answerHtml?: string;
  explanation?: string;
  explanationHtml?: string;
  answerConstraint?: string | null;
  chapter?: string;
  knowledgePoint?: string;
  difficulty?: string;
  source?: string;
  tags?: string[];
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

export interface StudyRepository extends
  UserRepository,
  QuestionRepository,
  PracticeRepository,
  ExamRepository,
  StatsRepository,
  StudyPlanRepository,
  InteractionRepository {}

export interface RepositorySeedQuestion {
  question: Question;
  classification: QuestionClassification;
}
