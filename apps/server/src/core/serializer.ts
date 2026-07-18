import type { StudyQuestion } from '../db/repository.js';
import {
  computeStructuredQuestionInputHash,
  getActiveStructuredQuestionExplanationIndex,
  type StructuredQuestionExplanationIndex,
} from '../content/structured-question-explanation.js';
import { logger as defaultLogger } from '../infra/logger.js';

const STRUCTURED_EXPLANATION_HASH_MISMATCH_MESSAGE = 'structured question explanation input hash mismatch';
const STRUCTURED_EXPLANATION_OPTION_COVERAGE_MISMATCH_MESSAGE = 'structured question explanation option coverage mismatch';
const STRUCTURED_EXPLANATION_REFERENCE_OPTION_MISMATCH_MESSAGE = 'structured question explanation reference option mismatch';
const QUESTION_IMAGE_FIELD = 'questionHtml';
const OPTION_IMAGE_FIELD_PREFIX = 'option:';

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
  const serializedOptions = includeAnswer
    ? question.options
    : createUnansweredQuestionOptions(question);
  const serializedImages = includeAnswer
    ? question.images
    : filterUnansweredQuestionImages(question);
  const baseQuestion = {
    id: question.id,
    questionBankExamId: question.questionBankExamId,
    questionNumber: question.questionNumber,
    type: question.type,
    question: question.question,
    questionHtml: question.questionHtml,
    options: serializedOptions,
    answerConstraint: question.answerConstraint,
    images: serializedImages,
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
    || new Set(questionOptionKeys).size !== questionOptionKeys.length
    || questionOptionKeys.some((optionKey) => !analyzedOptionKeys.includes(optionKey))
    || analyzedOptionKeys.some((optionKey) => !questionOptionKeys.includes(optionKey))) {
    logStructuredExplanationMismatch(
      question,
      dependencies,
      STRUCTURED_EXPLANATION_OPTION_COVERAGE_MISMATCH_MESSAGE,
    );
    return answeredQuestion;
  }

  const auditedSourceInputContentHash = computeStructuredQuestionInputHash(
    question,
    structuredExplanation.answerDecision.sourceAnswer,
  );
  if (structuredQuestionExplanationIndex?.matchesInputContentHash?.(
    question.questionBankExamId,
    question.questionNumber,
    auditedSourceInputContentHash,
  ) !== true) {
    logStructuredExplanationMismatch(
      question,
      dependencies,
      STRUCTURED_EXPLANATION_HASH_MISMATCH_MESSAGE,
    );
    return answeredQuestion;
  }

  const gradingAnswer = structuredExplanation.answerDecision.gradingAnswer;
  if (gradingAnswer === null) {
    const hasNeutralizedReferenceAnswer = question.referenceAnswer.trim().length === 0;
    const hasNeutralizedReferenceOptions = question.options.every((option) => !option.isReference);
    if (!hasNeutralizedReferenceAnswer || !hasNeutralizedReferenceOptions) {
      logStructuredExplanationMismatch(
        question,
        dependencies,
        STRUCTURED_EXPLANATION_REFERENCE_OPTION_MISMATCH_MESSAGE,
      );
      return answeredQuestion;
    }
    return {
      ...answeredQuestion,
      structuredExplanation,
    };
  }

  if (computeStructuredQuestionInputHash(question) !== computeStructuredQuestionInputHash(question, gradingAnswer)) {
    logStructuredExplanationMismatch(
      question,
      dependencies,
      STRUCTURED_EXPLANATION_HASH_MISMATCH_MESSAGE,
    );
    return answeredQuestion;
  }

  const gradingOptionKeys = new Set(gradingAnswer);
  if (question.options.some((option) => (
    option.isReference !== gradingOptionKeys.has(option.key)
  ))) {
    logStructuredExplanationMismatch(
      question,
      dependencies,
      STRUCTURED_EXPLANATION_REFERENCE_OPTION_MISMATCH_MESSAGE,
    );
    return answeredQuestion;
  }
  return {
    ...answeredQuestion,
    structuredExplanation,
  };
}

function createUnansweredQuestionOptions(question: StudyQuestion): Array<Omit<StudyQuestion['options'][number], 'isReference'>> {
  return question.options.map((option) => {
    const { isReference: _isReference, ...unansweredOption } = option;
    const optionImageField = `${OPTION_IMAGE_FIELD_PREFIX}${option.key}`;
    return {
      ...unansweredOption,
      images: option.images.filter((image) => image.field === optionImageField),
    };
  });
}

function filterUnansweredQuestionImages(question: StudyQuestion): StudyQuestion['images'] {
  const allowedImageFields = new Set([
    QUESTION_IMAGE_FIELD,
    ...question.options.map((option) => `${OPTION_IMAGE_FIELD_PREFIX}${option.key}`),
  ]);
  return question.images.filter((image) => allowedImageFields.has(image.field));
}

function logStructuredExplanationMismatch(
  question: StudyQuestion,
  dependencies: QuestionSerializerDependencies,
  message: string,
): void {
  const serializerLogger = dependencies.logger ?? defaultLogger;
  serializerLogger.error({
    questionBankExamId: question.questionBankExamId,
    questionNumber: question.questionNumber,
  }, message);
}
