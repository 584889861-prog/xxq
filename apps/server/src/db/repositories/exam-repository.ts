import type { ExamAnswerInput, ExamReport, ExamSession, QuestionBankScope, StudyQuestion } from '../repository.js';

export interface ExamRepository {
  createExam(input: {
    userId: number;
    questionBankExamId: number;
    questionCount: number;
    durationMinutes: number;
    questionTypes?: string[];
    questionTypePoints?: Record<string, number>;
  }): Promise<ExamSession>;
  getExamQuestions(userId: number, examId: number, scope: QuestionBankScope): Promise<StudyQuestion[]>;
  submitExam(input: {
    userId: number;
    examId: number;
    questionBankExamId: number;
    answers: ExamAnswerInput[];
  }): Promise<ExamReport>;
}
