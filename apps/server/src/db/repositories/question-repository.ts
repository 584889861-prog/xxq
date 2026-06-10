import type {
  QuestionState,
  SearchQuestionsInput,
  StudyQuestion,
  UpdateQuestionInput,
} from '../repository.js';

export interface QuestionRepository {
  getCategories(userId: number): Promise<{
    chapters: Array<{ name: string; questionCount: number; answered: number; correctRate: number }>;
    questionTypes: Array<{ type: string; questionCount: number }>;
    difficulties: Array<{ difficulty: string; questionCount: number }>;
  }>;
  searchQuestions(input: SearchQuestionsInput): Promise<StudyQuestion[]>;
  getQuestion(userId: number, questionId: number): Promise<StudyQuestion | null>;
  updateQuestion(input: UpdateQuestionInput): Promise<StudyQuestion>;
  updateQuestionState(input: {
    userId: number;
    questionId: number;
    isFavorite?: boolean;
    isImportant?: boolean;
    mastery?: QuestionState['mastery'];
    reviewLevel?: number;
    nextReviewAt?: string | null;
  }): Promise<QuestionState>;
}
