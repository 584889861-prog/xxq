import type { StudyQuestion } from '../db/repository.js';
import {
  computeStructuredQuestionInputHash,
  getActiveStructuredQuestionExplanationIndex,
  type StructuredQuestionExplanationIndex,
} from '../content/structured-question-explanation.js';
import { logger as defaultLogger } from '../infra/logger.js';

const STRUCTURED_EXPLANATION_HASH_MISMATCH_MESSAGE = 'structured question explanation input hash mismatch';
const STRUCTURED_EXPLANATION_OPTION_COVERAGE_MISMATCH_MESSAGE = 'structured question explanation option coverage mismatch';

interface QuestionSerializerLogger {
  error(
    context: { questionBankExamId: number; questionNumber: number },
    message: string,
  ): void;
}

interface QuestionSerializerDependencies {
  structuredQuestionExplanationIndex?: StructuredQuestionExplanationIndex;
  logger?: QuestionSerializerLogger;
}

export function serializeQuestion(
  question: StudyQuestion,
  includeAnswer: boolean,
  dependencies: QuestionSerializerDependencies = {},
) {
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

  const answeredQuestion = {
    ...baseQuestion,
    referenceAnswer: question.referenceAnswer,
    answerText: question.answerText,
    answerHtml: question.answerHtml,
    explanation: question.explanation,
    explanationHtml: question.explanationHtml,
  };
  const structuredQuestionExplanationIndex = dependencies.structuredQuestionExplanationIndex
    ?? getActiveStructuredQuestionExplanationIndex();
  const structuredExplanation = structuredQuestionExplanationIndex?.get(
    question.questionBankExamId,
    question.questionNumber,
  );
  if (!structuredExplanation) {
    return answeredQuestion;
  }
  const questionOptionKeys = question.options.map((option) => option.key);
  const analyzedOptionKeys = structuredExplanation.explanation.optionAnalysis.map(
    (optionAnalysis) => optionAnalysis.optionKey,
  );
  if (questionOptionKeys.length !== analyzedOptionKeys.length
    || questionOptionKeys.some((optionKey) => !analyzedOptionKeys.includes(optionKey))) {
    const serializerLogger = dependencies.logger ?? defaultLogger;
    serializerLogger.error({
      questionBankExamId: question.questionBankExamId,
      questionNumber: question.questionNumber,
    }, STRUCTURED_EXPLANATION_OPTION_COVERAGE_MISMATCH_MESSAGE);
    return answeredQuestion;
  }
  const currentInputContentHash = computeStructuredQuestionInputHash(
    question,
    structuredExplanation.answerDecision.sourceAnswer,
  );
  if (structuredQuestionExplanationIndex?.matchesInputContentHash?.(
    question.questionBankExamId,
    question.questionNumber,
    currentInputContentHash,
  ) !== true) {
    const serializerLogger = dependencies.logger ?? defaultLogger;
    serializerLogger.error({
      questionBankExamId: question.questionBankExamId,
      questionNumber: question.questionNumber,
    }, STRUCTURED_EXPLANATION_HASH_MISMATCH_MESSAGE);
    return answeredQuestion;
  }
  return {
    ...answeredQuestion,
    structuredExplanation,
  };
}
