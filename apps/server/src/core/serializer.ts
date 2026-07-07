import type { StudyQuestion } from '../db/repository.js';

export function serializeQuestion(question: StudyQuestion, includeAnswer: boolean) {
  const baseQuestion = {
    id: question.id,
    questionBankExamId: question.questionBankExamId,
    questionNumber: question.questionNumber,
    type: question.type,
    question: question.question,
    questionHtml: question.questionHtml,
    options: question.options,
    answerConstraint: question.answerConstraint,
    images: question.images,
    chapter: question.chapter,
    knowledgePoint: question.knowledgePoint,
    difficulty: question.difficulty,
    tags: question.tags,
    source: question.source,
    state: question.state,
  };

  if (!includeAnswer) {
    return baseQuestion;
  }

  return {
    ...baseQuestion,
    referenceAnswer: question.referenceAnswer,
    answerText: question.answerText,
    answerHtml: question.answerHtml,
    explanation: question.explanation,
    explanationHtml: question.explanationHtml,
  };
}
