import type {
  AnswerRecordResult,
  CreatePracticeInput,
  PracticeSession,
  QuestionBankScope,
  StudyQuestion,
} from '../repository.js';

export interface PracticeRepository {
  createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession>;
  getPracticeSession(userId: number, sessionId: number, scope: QuestionBankScope): Promise<PracticeSession | null>;
  getPracticeQuestions(userId: number, sessionId: number, scope: QuestionBankScope): Promise<StudyQuestion[]>;
  recordPracticeAnswer(input: {
    userId: number;
    sessionId: number;
    questionId: number;
    answers: string[];
    elapsedSeconds: number;
  } & QuestionBankScope): Promise<AnswerRecordResult>;
  resetPracticeProgress(userId: number, scope: QuestionBankScope): Promise<void>;
}
