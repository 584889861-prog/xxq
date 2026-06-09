export const QUESTION_TYPES = ['判断', '单选', '多选', '填空', '拖拽', '连线'] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export type DifficultyLevel = '简单' | '中等' | '困难';

export interface RawQuestionOption {
  key: string;
  text: string;
  html?: string;
  className?: string;
  isReference?: boolean;
  isUserSelectedWrong?: boolean;
}

export interface RawQuestionImage {
  field: string;
  url: string;
  localPath?: string;
  relativePath: string;
}

export interface RawQuestion {
  questionNumber: number;
  type: QuestionType;
  question: string;
  questionHtml?: string;
  options: RawQuestionOption[];
  referenceAnswer: string;
  answerText?: string;
  answerHtml?: string;
  explanation?: string;
  explanationHtml?: string;
  pageHref?: string;
  images?: RawQuestionImage[];
}

export interface RawQuestionBankFile {
  meta: {
    sourceUrl: string;
    examId: number;
    title: string;
    total: number;
    typeCounts: Record<QuestionType, number>;
  };
  questions: RawQuestion[];
}

export interface QuestionOption {
  key: string;
  text: string;
  html: string;
  isReference: boolean;
}

export interface QuestionImage {
  field: string;
  url: string;
  relativePath: string;
  publicPath: string;
}

export interface Question {
  questionNumber: number;
  type: QuestionType;
  question: string;
  questionHtml: string;
  options: QuestionOption[];
  referenceAnswer: string;
  answerText: string;
  answerHtml: string;
  explanation: string;
  explanationHtml: string;
  answerConstraint: string | null;
  images: QuestionImage[];
}

export interface QuestionBank {
  sourceUrl: string;
  examId: number;
  title: string;
  questions: Question[];
  typeCounts: Record<QuestionType, number>;
}

export interface NormalizedAnswer {
  type: QuestionType;
  raw: string;
  values: string[];
}

export interface JudgementResult {
  isCorrect: boolean;
  submittedValues: string[];
  referenceValues: string[];
}

export interface QuestionClassification {
  questionNumber: number;
  chapter: string;
  knowledgePoint: string;
  tags: string[];
  difficulty: DifficultyLevel;
  matchedTerms?: string[];
  sourceField?: string;
  secondaryChapter?: string | null;
  confidence?: number;
}
