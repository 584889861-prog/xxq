import type { JudgementResult, Question, QuestionClassification, QuestionImage } from '../core/types.js';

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
  correctRate: number;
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

export interface StudyRepository {
  verifyLogin(username: string, password: string): Promise<AppUser | null>;
  getUserById(userId: number): Promise<AppUser | null>;
  getCategories(userId: number): Promise<{
    chapters: Array<{ name: string; questionCount: number; answered: number; correctRate: number }>;
    questionTypes: Array<{ type: string; questionCount: number }>;
    difficulties: Array<{ difficulty: string; questionCount: number }>;
  }>;
  searchQuestions(input: SearchQuestionsInput): Promise<StudyQuestion[]>;
  getQuestion(userId: number, questionId: number): Promise<StudyQuestion | null>;
  updateQuestion(input: UpdateQuestionInput): Promise<StudyQuestion>;
  createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession>;
  getPracticeSession(userId: number, sessionId: number): Promise<PracticeSession | null>;
  getPracticeQuestions(userId: number, sessionId: number): Promise<StudyQuestion[]>;
  recordPracticeAnswer(input: {
    userId: number;
    sessionId: number;
    questionId: number;
    answers: string[];
    elapsedSeconds: number;
  }): Promise<AnswerRecordResult>;
  updateQuestionState(input: {
    userId: number;
    questionId: number;
    isFavorite?: boolean;
    isImportant?: boolean;
    mastery?: MasteryState | null;
    reviewLevel?: number;
    nextReviewAt?: string | null;
  }): Promise<QuestionState>;
  createExam(input: {
    userId: number;
    questionCount: number;
    durationMinutes: number;
  }): Promise<ExamSession>;
  getExamQuestions(userId: number, examId: number): Promise<StudyQuestion[]>;
  submitExam(input: {
    userId: number;
    examId: number;
    answers: ExamAnswerInput[];
  }): Promise<ExamReport>;
  getStats(userId: number): Promise<StudyStats>;
  upsertStudyPlan(userId: number, input: { examDate: string; dailyGoal: number; targetScore?: number; reminderTime?: string | null }): Promise<StudyPlan>;
  getStudyPlan(userId: number): Promise<StudyPlan | null>;
  getTodayStudyTask(userId: number): Promise<TodayStudyTask>;
  addQuestionNote(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  addQuestionFeedback(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  addQuestionComment(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  getQuestionInteractions(userId: number, questionId: number): Promise<QuestionInteractions>;
}

export interface RepositorySeedQuestion {
  question: Question;
  classification: QuestionClassification;
}
