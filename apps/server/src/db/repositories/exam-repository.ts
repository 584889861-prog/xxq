import type { ExamAnswerInput, ExamReport, ExamSession, StudyQuestion } from '../repository.js';

export interface ExamRepository {
  createExam(input: {
    userId: number;
    questionCount: number;
    durationMinutes: number;
    questionTypes?: string[];
    questionTypePoints?: Record<string, number>;
  }): Promise<ExamSession>;
  getExamQuestions(userId: number, examId: number): Promise<StudyQuestion[]>;
  submitExam(input: {
    userId: number;
    examId: number;
    answers: ExamAnswerInput[];
  }): Promise<ExamReport>;
}
