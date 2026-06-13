import type { PracticeMode, PracticeRunMode, QuestionScope } from '@xqq-study/shared';
import type { JudgementResult, Question, QuestionClassification, QuestionImage } from '../core/types.js';
import type { ExamRepository } from './repositories/exam-repository.js';
import type { InteractionRepository } from './repositories/interaction-repository.js';
import type { PracticeRepository } from './repositories/practice-repository.js';
import type { QuestionRepository } from './repositories/question-repository.js';
import type { StatsRepository } from './repositories/stats-repository.js';
import type { StudyPlanRepository } from './repositories/study-plan-repository.js';
import type { UserRepository } from './repositories/user-repository.js';

export type { PracticeMode, PracticeRunMode, QuestionScope } from '@xqq-study/shared';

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
  rank: number;
  totalAttempts: number;
  percentile: number;
}

export type WeakTrainingRecommendationKind = 'chapter' | 'type' | 'knowledgePoint' | 'wrongReview';

export interface WeakTrainingRecommendation {
  key: string;
  kind: WeakTrainingRecommendationKind;
  title: string;
  target: string;
  correctRate: number;
  wrongCount: number;
  answeredCount: number;
  recommendedCount: number;
  reason: string;
  actionMode: PracticeMode;
  actionExtra: Record<string, string | number | boolean>;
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
  dailyAnswerTrend: Array<{
    date: string;
    answered: number;
    correct: number;
    correctRate: number;
  }>;
  chapterAccuracy: Array<{
    chapter: string;
    answered: number;
    correctRate: number;
  }>;
  knowledgePointMastery: Array<{
    knowledgePoint: string;
    totalCount: number;
    answeredQuestionCount: number;
    answeredCount: number;
    correctRate: number;
    masteryRate: number;
    masteredCount: number;
    weakCount: number;
  }>;
  weakKnowledgePoints: Array<{
    knowledgePoint: string;
    wrongCount: number;
    answered: number;
  }>;
  weakTrainingRecommendations: WeakTrainingRecommendation[];
  examTrend: Array<{
    examId: number;
    score: number;
    elapsedSeconds: number;
    rank: number;
    percentile: number;
    submittedAt: string;
  }>;
  examRankingSummary: {
    totalAttempts: number;
    latestRank: number;
    latestPercentile: number;
    bestScore: number;
    averageScore: number;
  };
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
  scope?: QuestionScope;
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

export type StudyBaseLevel = 'zero' | 'basic' | 'review';

export type StudyPlanIntensity = 'light' | 'standard' | 'sprint';

export interface UpsertStudyPlanInput {
  examName?: string;
  questionBankId?: number;
  examDate: string;
  dailyGoal?: number;
  targetScore?: number;
  reminderTime?: string | null;
  totalQuestions?: number;
  dailyMinutesWeekday?: number;
  dailyMinutesWeekend?: number;
  baseLevel?: StudyBaseLevel;
  planIntensity?: StudyPlanIntensity;
  secondRound?: boolean;
  mockExamEnabled?: boolean;
}

export interface GeneratedStudyPlanPhase {
  key: string;
  title: string;
  dayRange: string;
  focus: string;
}

export interface GeneratedStudyPlanPreview {
  remainingDays: number;
  totalQuestions: number;
  dailyNewQuestions: number;
  dailyReviewQuestions: number;
  dailyWrongQuestions: number;
  mockExamEveryDays: number;
  estimatedMinutes: number;
  strategyLabel: string;
  phaseSummary: GeneratedStudyPlanPhase[];
}

export interface StudyPlan {
  examName: string;
  questionBankId: number;
  examDate: string;
  dailyGoal: number;
  targetScore: number;
  reminderTime: string | null;
  totalQuestions: number;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
  generatedPlan: GeneratedStudyPlanPreview;
  updatedAt: string;
}

export interface TodayStudyTask {
  examName: string;
  targetScore: number;
  dailyQuestionGoal: number;
  remainingDays: number;
  isSprintMode: boolean;
  todayDueCount: number;
  todayAnsweredCount: number;
  yesterdayAnsweredCount: number;
  unattemptedCount: number;
  wrongCount: number;
  highFrequencyCount: number;
  highFrequencyWrongCount: number;
  cramPackCount: number;
  examCount: number;
  todayExamCount: number;
  dailyTasks: DailyTaskItem[];
  sprintPlan: StudySprintPlan;
  forgettingReminderPlan: ForgettingReminderPlan;
  catchUpPlan: StudyCatchUpPlan;
  loopSteps: StudyLoopStep[];
  phases: string[];
  summary: string;
}

export type DailyTaskType = 'NEW_QUESTION' | 'REVIEW' | 'WRONG_RETRY' | 'MOCK_EXAM' | 'WEAK_POINT' | 'FAVORITE';

export type DailyTaskPriority = 'high' | 'medium' | 'low';

export type DailyTaskStatus = 'pending' | 'in_progress' | 'completed' | 'expired' | 'skipped';

export interface DailyTaskItem {
  id: string;
  taskDate: string;
  taskType: DailyTaskType;
  title: string;
  description: string;
  totalCount: number;
  completedCount: number;
  estimatedMinutes: number;
  priority: DailyTaskPriority;
  status: DailyTaskStatus;
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionExtra?: Record<string, string | number | boolean>;
}

export interface ForgettingReminderPlan {
  summary: string;
  urgentCount: number;
  items: ForgettingReminderItem[];
}

export interface ForgettingReminderItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionRunMode?: PracticeRunMode;
}

export interface StudySprintPlan {
  isActive: boolean;
  remainingDays: number;
  adjustedNewQuestionGoal: number;
  wrongQuestionGoal: number;
  highFrequencyQuestionGoal: number;
  reviewQuestionGoal: number;
  cramPackGoal: number;
  mockExamGoal: number;
  compressedLowValueCount: number;
  summary: string;
  items: StudySprintPlanItem[];
}

export interface StudySprintPlanItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionRunMode?: PracticeRunMode;
}

export interface StudyCatchUpPlan {
  missedQuestionCount: number;
  sourceDate: string;
  spreadDays: number;
  extraPerDay: number;
  adjustedNewQuestionGoal: number;
  deferredLowPriorityCount: number;
  priorityReviewCount: number;
  retainedHighFrequencyWrongCount: number;
  weekendCatchUpCount: number;
  summary: string;
  items: StudyCatchUpItem[];
}

export interface StudyCatchUpItem {
  key: string;
  title: string;
  description: string;
  count: number;
  priority: 'high' | 'medium' | 'low';
  actionMode?: PracticeMode;
}

export type StudyLoopStepStatus = 'done' | 'active' | 'upcoming';

export interface StudyLoopStep {
  key: string;
  title: string;
  description: string;
  status: StudyLoopStepStatus;
  metric: string;
  actionLabel: string;
  actionMode?: PracticeMode;
  actionTarget?: 'plan' | 'exam';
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
