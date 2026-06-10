import type { QuestionInteraction, QuestionInteractions } from '../repository.js';

export interface InteractionRepository {
  addQuestionNote(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  addQuestionFeedback(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  addQuestionComment(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction>;
  getQuestionInteractions(userId: number, questionId: number): Promise<QuestionInteractions>;
}
