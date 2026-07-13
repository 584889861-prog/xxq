import type { LearningCenterResponse, PracticeMode, PracticeRunMode, QuestionScope } from '@xqq-study/shared';
import type { JudgementResult, Question, QuestionClassification, QuestionImage } from '../core/types.js';
import type { ExamRepository } from './repositories/exam-repository.js';
import type { InteractionRepository } from './repositories/interaction-repository.js';
import type { PracticeRepository } from './repositories/practice-repository.js';
import type { QuestionRepository } from './repositories/question-repository.js';
import type { StatsRepository } from './repositories/stats-repository.js';
import type { StudyPlanRepository } from './repositories/study-plan-repository.js';
import type { UserRepository } from './repositories/user-repository.js';

export type { PracticeMode, PracticeRunMode, QuestionScope } from '@xqq-study/shared';

export interface QuestionBankScope {
  questionBankExamId: number;
}

export type MasteryState = '掌握' | '模糊' | '不会';

export interface AppUser {
  id: number;
  username: string;
}

export type UserProfilePracticeMode = Extract<PracticeMode, 'sequential' | 'random' | 'unattempted' | 'cramPack' | 'repeat'>;

export interface UserProfileSettings {
  displayName: string;
  bio: string;
  defaultPracticeMode: UserProfilePracticeMode;
  defaultPracticeRunMode: PracticeRunMode;
  defaultBatchSize: number;
  skipMasteredByDefault: boolean;
  autoAdvanceOnCorrect: boolean;
  revealAnswerOnWrong: boolean;
  dailyStudyMinutes: number;
  reviewTaskIntensity: ReviewTaskIntensity;
  reviewStudyMode: ReviewStudyMode;
  defaultExamQuestionCount: number;
  defaultExamDurationMinutes: number;
  enableDailyReminder: boolean;
  updatedAt: string;
}

export type UpsertUserProfileSettingsInput = Omit<UserProfileSettings, 'updatedAt'>;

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

export type WrongBookCategory = 'all' | 'today' | 'repeated' | 'dueReview' | 'mastered' | 'highFrequency';

export type WrongStatus = 'new_wrong' | 'repeated_wrong' | 'due_review' | 'basic_mastered' | 'mastered' | 'high_risk';

export type WrongReasonType =
  | 'UNKNOWN_KNOWLEDGE'
  | 'MEMORY_CONFUSION'
  | 'CARELESS'
  | 'MISREAD_QUESTION'
  | 'MULTI_SELECT_MISSING'
  | 'CONCEPT_MISUNDERSTOOD'
  | 'TIME_PRESSURE';

export type WrongReasonSource = 'USER_MARKED' | 'SYSTEM_INFERRED' | 'AI_ANALYZED';

export interface WrongBookSummaryCategory {
  key: WrongBookCategory;
  title: string;
  count: number;
  description: string;
  actionMode?: PracticeMode;
}

export interface WrongBookSummary {
  totalWrongCount: number;
  todayWrongCount: number;
  repeatedWrongCount: number;
  dueReviewCount: number;
  masteredCount: number;
  highFrequencyWrongCount: number;
  categories: WrongBookSummaryCategory[];
}

export interface WrongQuestionCard {
  questionId: number;
  questionNumber: number;
  stemSummary: string;
  questionType: string;
  chapterName: string;
  knowledgePointName: string;
  wrongCount: number;
  continuousWrongCount: number;
  continuousCorrectCount: number;
  masteryLevel: number;
  wrongStatus: WrongStatus;
  reviewPriority: number;
  nextReviewAt: string | null;
  lastWrongAt: string | null;
  lastCorrectAt: string | null;
  tags: string[];
}

export interface WrongAttemptHistory {
  attemptId: number;
  submittedAnswer: string[];
  correctAnswer: string[];
  isCorrect: boolean;
  durationSeconds: number;
  source: string;
  createdAt: string;
}

export interface WrongReasonRecord {
  id: number;
  questionId: number;
  attemptId: number | null;
  reasonType: WrongReasonType;
  reasonSource: WrongReasonSource;
  createdAt: string;
}

export interface WrongBookQuestionDetail extends WrongQuestionCard {
  question: StudyQuestion;
  attemptHistory: WrongAttemptHistory[];
  reasonRecords: WrongReasonRecord[];
  recommendation: string;
}

export interface ListWrongBookQuestionsInput extends QuestionBankScope {
  userId: number;
  category?: WrongBookCategory;
  limit?: number;
  offset?: number;
}

export interface MarkWrongReasonInput extends QuestionBankScope {
  userId: number;
  questionId: number;
  attemptId?: number | null;
  reasonType: WrongReasonType;
}

export interface StudyQuestion extends Question {
  id: number;
  questionBankExamId: number;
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
  questionTypes: string[];
  questionTypePoints: Record<string, number>;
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

export type PracticeActionExtraValue = string | number | boolean | number[];

export type PracticeActionExtra = Record<string, PracticeActionExtraValue>;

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

export interface CreatePracticeInput extends QuestionBankScope {
  userId: number;
  mode: PracticeMode;
  limit?: number;
  questionId?: number;
  questionNumber?: number;
  questionIds?: number[];
  chapter?: string;
  knowledgePoint?: string;
  type?: string;
  difficulty?: string;
  tag?: string;
  keyword?: string;
  skipMastered?: boolean;
}

export interface SearchQuestionsInput extends QuestionBankScope {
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
  goalProgress: StudyGoalProgress;
  currentStage: StudyGoalStageProgress;
  scorePrediction: StudyGoalScorePrediction;
  achievementAdvice: StudyGoalAdviceItem[];
  adjustmentSuggestion: StudyPlanAdjustmentSuggestion;
  todayTaskProgressPercent: number;
  todayEstimatedMinutes: number;
  priorityTaskIds: string[];
  recommendedTodayAction: TodayTaskAction;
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

export interface StudyGoalProgress {
  totalQuestions: number;
  answeredQuestionCount: number;
  firstRoundCompletionRate: number;
  masteredQuestionCount: number;
  masteredRate: number;
  historicalWrongQuestionCount: number;
  wrongMasteryRate: number;
  reviewCompletionRate: number;
  mockExamCount: number;
  unresolvedWrongCount: number;
}

export interface StudyGoalStageProgress {
  key: 'first_round' | 'wrong_review' | 'mock_exam' | 'sprint' | 'final_light';
  title: string;
  description: string;
  objectives: string[];
  progressText: string;
  progressPercent: number;
  estimatedDaysToComplete: number;
}

export interface StudyGoalScorePrediction {
  lowerScore: number;
  upperScore: number;
  targetScore: number;
  gapText: string;
  confidenceLabel: string;
  factors: string[];
}

export interface StudyGoalAdviceItem {
  key: string;
  title: string;
  description: string;
  actionMode?: PracticeMode;
  actionTarget?: 'exam' | 'plan';
  actionExtra?: Record<string, string | number | boolean>;
}

export interface StudyPlanAdjustmentSuggestion {
  isActive: boolean;
  key: string;
  title: string;
  summary: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
  changes: Array<{
    label: string;
    before: string;
    after: string;
  }>;
  actions: Array<{
    key: string;
    label: string;
    actionType: 'keep' | 'light' | 'reset' | 'sprint';
  }>;
}

export interface TodayTaskAction {
  title: string;
  actionMode?: PracticeMode;
  actionTarget?: 'exam';
  actionExtra?: Record<string, string | number | boolean>;
  actionRunMode?: PracticeRunMode;
}

export type ReviewTaskIntensity = 'quick' | 'standard' | 'complete';

export type ReviewStudyMode = 'answer' | 'memorize' | 'mixed';

export type ReviewTaskPackKey = 'highRisk' | 'overdue' | 'dueToday' | 'masteredCheck';

export type ReviewQuestionStatus = 'high_risk' | 'overdue' | 'due_today' | 'mastered_check';

export interface GetTodayReviewPlanInput extends QuestionBankScope {
  userId: number;
  intensity?: ReviewTaskIntensity;
  mode?: ReviewStudyMode;
}

export interface TodayReviewQuestionItem {
  questionId: number;
  questionNumber: number;
  stemSummary: string;
  questionType: string;
  chapterName: string;
  knowledgePointName: string;
  tags: string[];
  mastery: MasteryState | null;
  reviewLevel: number;
  wrongCount: number;
  totalWrongCount: number;
  reviewStatus: ReviewQuestionStatus;
  priority: number;
  reason: string;
  nextReviewAt: string | null;
  lastAnsweredAt: string | null;
  lastWrongAt: string | null;
  suggestedRunMode: PracticeRunMode;
}

export interface TodayReviewTaskPack {
  key: ReviewTaskPackKey;
  title: string;
  description: string;
  totalCount: number;
  selectedCount: number;
  estimatedMinutes: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
  actionMode: PracticeMode;
  actionRunMode: PracticeRunMode;
  actionExtra: PracticeActionExtra;
  questions: TodayReviewQuestionItem[];
}

export interface TodayReviewPlan {
  examName: string;
  targetScore: number;
  remainingDays: number;
  intensity: ReviewTaskIntensity;
  mode: ReviewStudyMode;
  totalReviewCount: number;
  selectedReviewCount: number;
  quickReviewCount: number;
  completeReviewCount: number;
  estimatedMinutes: number;
  compressionNotice: string | null;
  summary: string;
  suggestedMode: ReviewStudyMode;
  recommendedActionMode: PracticeMode;
  recommendedActionRunMode: PracticeRunMode;
  recommendedActionExtra: PracticeActionExtra;
  packs: TodayReviewTaskPack[];
  topQuestions: TodayReviewQuestionItem[];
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
  InteractionRepository {
  getWrongBookSummary(userId: number, scope: QuestionBankScope): Promise<WrongBookSummary>;
  listWrongBookQuestions(input: ListWrongBookQuestionsInput): Promise<WrongQuestionCard[]>;
  getWrongBookQuestionDetail(userId: number, questionId: number, scope: QuestionBankScope): Promise<WrongBookQuestionDetail | null>;
  markWrongReason(input: MarkWrongReasonInput): Promise<WrongReasonRecord>;
  getTodayReviewPlan(input: GetTodayReviewPlanInput): Promise<TodayReviewPlan>;
  getLearningCenter(userId: number, scope: QuestionBankScope): Promise<LearningCenterResponse>;
}

export interface RepositorySeedQuestion {
  question: Question;
  classification: QuestionClassification;
  questionBankExamId?: number;
  questionId?: number;
}
