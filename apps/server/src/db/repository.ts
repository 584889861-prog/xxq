import type { JudgementResult, Question, QuestionClassification } from '../core/types.js';

export type PracticeMode = 'sequential' | 'random' | 'chapter' | 'wrong' | 'favorite';

export type MasteryState = '掌握' | '模糊' | '不会';

export interface AppUser {
  id: number;
  username: string;
}

export interface QuestionState {
  questionId: number;
  isFavorite: boolean;
  mastery: MasteryState | null;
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
}

export interface CreatePracticeInput {
  userId: number;
  mode: PracticeMode;
  limit?: number;
  chapter?: string;
  type?: string;
  difficulty?: string;
}

export interface StudyRepository {
  verifyLogin(username: string, password: string): Promise<AppUser | null>;
  getUserById(userId: number): Promise<AppUser | null>;
  getCategories(userId: number): Promise<{
    chapters: Array<{ name: string; questionCount: number; answered: number; correctRate: number }>;
    questionTypes: Array<{ type: string; questionCount: number }>;
    difficulties: Array<{ difficulty: string; questionCount: number }>;
  }>;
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
    mastery?: MasteryState | null;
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
}

export interface RepositorySeedQuestion {
  question: Question;
  classification: QuestionClassification;
}
