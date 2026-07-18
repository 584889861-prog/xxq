import {
  computeInputContentHash,
  computeReviewedContentHash,
} from './hash.mjs';
import {
  validateQuestionContent,
  validateWorkflowDocumentSchema,
} from './validate.mjs';

const REQUIRED_QUALITY_GATE_IDS = Object.freeze([
  'inputHashMatches',
  'questionNumberMatches',
  'agentIdentitySeparated',
  'optionCoverageComplete',
  'terminologyComplete',
  'evidenceTraceable',
  'evidenceSupportsClaims',
  'visualConceptBound',
  'visualAssetIntegrity',
  'visualSemanticsAccurate',
  'answerRepresentationsConsistent',
  'correctionAuditComplete',
  'noUnsafeContent',
]);
const BLOCKING_FINDING_SEVERITIES = new Set(['critical', 'important']);
const ADJUDICATION_REVIEW_STATUSES = new Set([
  'correction-required',
  'needs-adjudication',
  'ambiguous',
]);
const ACCEPTED_VALIDATION_CONTEXT_FIELDS = new Set(['projectRoot', 'sourceCatalog']);
const ACCEPTED_FINALIZATION_OPTION_FIELDS = new Set([
  'questionInput',
  'analysisDocument',
  'independentAnswerDocument',
  'reviewDocument',
  'adjudicationDocument',
]);
const MAXIMUM_QUESTION_TEXT_LENGTH = 20_000;
const MAXIMUM_QUESTION_TYPE_LENGTH = 32;
const MINIMUM_OPTION_COUNT = 2;
const MAXIMUM_OPTION_COUNT = 10;

function createFinalizationError(code, message, details = {}) {
  const error = new Error(`${code}: ${message}`);
  error.code = code;
  Object.assign(error, details);
  return error;
}

function clone(value) {
  return structuredClone(value);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyText(value, maximumLength) {
  return typeof value === 'string'
    && value.trim().length > 0
    && value.length <= maximumLength
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

function assertTrustedQuestionInput(questionInput) {
  const inputStructureIsValid = isRecord(questionInput)
    && questionInput.schemaVersion === 1
    && Number.isInteger(questionInput.questionNumber)
    && questionInput.questionNumber >= 1
    && questionInput.questionNumber <= 500
    && isNonEmptyText(questionInput.type, MAXIMUM_QUESTION_TYPE_LENGTH)
    && isNonEmptyText(questionInput.question, MAXIMUM_QUESTION_TEXT_LENGTH)
    && Array.isArray(questionInput.options)
    && questionInput.options.length >= MINIMUM_OPTION_COUNT
    && questionInput.options.length <= MAXIMUM_OPTION_COUNT
    && isNonEmptyText(questionInput.sourceAnswer, 16)
    && questionInput.options.every((option) => (
      isRecord(option)
        && typeof option.key === 'string'
        && /^[A-Z]$/u.test(option.key)
        && isNonEmptyText(option.text, MAXIMUM_QUESTION_TEXT_LENGTH)
    ));
  if (!inputStructureIsValid) {
    throw createFinalizationError(
      'INVALID_QUESTION_INPUT',
      'trusted question input does not satisfy the prepared input contract',
    );
  }
  let computedInputContentHash;
  try {
    computedInputContentHash = computeInputContentHash(questionInput);
  } catch (error) {
    throw createFinalizationError(
      'INVALID_QUESTION_INPUT',
      'trusted question input cannot be deterministically hashed',
      { cause: error },
    );
  }
  if (questionInput.inputContentHash !== computedInputContentHash) {
    throw createFinalizationError(
      'INPUT_HASH_MISMATCH',
      'trusted question input hash does not match its question, options, and source answer',
      { computedInputContentHash },
    );
  }
  return computedInputContentHash;
}

function normalizeValidationContext(validationContext) {
  if (validationContext === undefined) return {};
  if (!isRecord(validationContext)
    || Object.keys(validationContext).some((fieldName) => (
      !ACCEPTED_VALIDATION_CONTEXT_FIELDS.has(fieldName)
    ))
    || (validationContext.projectRoot !== undefined
      && (typeof validationContext.projectRoot !== 'string'
        || validationContext.projectRoot.length === 0))
    || (validationContext.sourceCatalog !== undefined
      && (!isRecord(validationContext.sourceCatalog)
        || validationContext.sourceCatalog.schemaVersion !== 1
        || !Array.isArray(validationContext.sourceCatalog.sources)
        || validationContext.sourceCatalog.sources.some((source) => (
          !isRecord(source) || typeof source.sourceId !== 'string'
        ))))) {
    throw createFinalizationError(
      'INVALID_VALIDATION_CONTEXT',
      'validation context may only supply a project root and source catalog',
    );
  }
  return validationContext;
}

function assertFinalizationOptions(finalizationOptions) {
  if (!isRecord(finalizationOptions)) {
    throw createFinalizationError(
      'INVALID_FINALIZATION_OPTIONS',
      'finalization options must be an object',
    );
  }
  const unknownOption = Object.keys(finalizationOptions)
    .filter((fieldName) => !ACCEPTED_FINALIZATION_OPTION_FIELDS.has(fieldName))
    .sort()[0];
  if (unknownOption !== undefined) {
    throw createFinalizationError(
      'UNKNOWN_FINALIZATION_OPTION',
      `finalization option ${unknownOption} is not accepted`,
      { unknownOption },
    );
  }
}

function assertWorkflowDocument(schemaName, document) {
  const issues = validateWorkflowDocumentSchema({ schemaName, document });
  if (issues.length > 0) {
    throw createFinalizationError(
      'INVALID_WORKFLOW_DOCUMENT',
      `${schemaName} document does not satisfy the workflow schema`,
      { issues, schemaName },
    );
  }
}

function assertSharedQuestionIdentity(documents) {
  const [firstDocument, ...remainingDocuments] = documents;
  if (remainingDocuments.some((document) => (
    document.questionNumber !== firstDocument.questionNumber
      || document.inputContentHash !== firstDocument.inputContentHash
  ))) {
    throw createFinalizationError(
      'WORKFLOW_IDENTITY_MISMATCH',
      'workflow documents do not identify the same immutable question input',
    );
  }
}

function assertReviewHashes(analysisDocument, independentAnswerDocument, reviewDocument) {
  const analysisContentHash = computeReviewedContentHash(analysisDocument);
  if (reviewDocument.reviewedContentHash !== analysisContentHash) {
    throw createFinalizationError(
      'STALE_ANALYSIS_REVIEW',
      'review does not cover the current author analysis',
    );
  }
  const independentAnswerContentHash = computeReviewedContentHash(independentAnswerDocument);
  if (reviewDocument.independentAnswerDocumentHash !== independentAnswerContentHash) {
    throw createFinalizationError(
      'STALE_INDEPENDENT_REVIEW',
      'review does not cover the sealed independent answer',
    );
  }
  return { analysisContentHash, independentAnswerContentHash };
}

function assertReviewIdentityAndAnswers(analysisDocument, independentAnswerDocument, reviewDocument) {
  const authorAgent = analysisDocument.authorAgent;
  const reviewerAgent = independentAnswerDocument.reviewerAgent;
  const authorAnswer = analysisDocument.answerDecision.proposedAnswer;
  const reviewerAnswer = independentAnswerDocument.independentAnswer;
  if (reviewDocument.authorAgent !== authorAgent
    || reviewDocument.reviewerAgent !== reviewerAgent
    || authorAgent === reviewerAgent) {
    throw createFinalizationError(
      'WORKFLOW_AGENT_IDENTITY_MISMATCH',
      'author and reviewer identities are missing, inconsistent, or not separated',
    );
  }
  if (reviewDocument.authorProposedAnswer !== authorAnswer
    || reviewDocument.independentAnswer !== reviewerAnswer) {
    throw createFinalizationError(
      'REVIEW_ANSWER_MISMATCH',
      'review answer projection differs from the sealed author or reviewer answer',
    );
  }
  const expectedAnswerComparison = authorAnswer === null || reviewerAnswer === null
    ? 'ambiguous'
    : authorAnswer === reviewerAnswer ? 'agrees' : 'disagrees';
  if (reviewDocument.answerComparison !== expectedAnswerComparison) {
    throw createFinalizationError(
      'REVIEW_ANSWER_MISMATCH',
      'review answer comparison is inconsistent',
    );
  }
  if (reviewDocument.verdict.status === 'approved'
    && (authorAnswer === null
      || reviewerAnswer !== authorAnswer
      || reviewDocument.verdict.gradingAnswer !== authorAnswer)) {
    throw createFinalizationError(
      'INVALID_APPROVED_GRADING_ANSWER',
      'an approved review must grade the agreed non-null author and reviewer answer',
    );
  }
}

function assertPublicationReviewGates(reviewDocument) {
  if (reviewDocument.findings.some((finding) => BLOCKING_FINDING_SEVERITIES.has(finding.severity))) {
    throw createFinalizationError(
      'UNRESOLVED_REVIEW_FINDING',
      'critical or important review findings remain unresolved',
    );
  }
  const failedQualityGateIds = REQUIRED_QUALITY_GATE_IDS.filter((qualityGateId) => (
    reviewDocument.qualityGates[qualityGateId]?.passed !== true
  ));
  if (failedQualityGateIds.length > 0) {
    throw createFinalizationError(
      'UNRESOLVED_QUALITY_GATE',
      'required review quality gates remain unresolved',
      { failedQualityGateIds },
    );
  }
}

function adjudicationIsRequired(analysisDocument, independentAnswerDocument, reviewDocument) {
  const originalAnswer = analysisDocument.answerDecision.originalAnswer;
  const authorAnswer = analysisDocument.answerDecision.proposedAnswer;
  const reviewerAnswer = independentAnswerDocument.independentAnswer;
  return authorAnswer === null
    || reviewerAnswer === null
    || authorAnswer !== originalAnswer
    || reviewerAnswer !== authorAnswer
    || ADJUDICATION_REVIEW_STATUSES.has(reviewDocument.verdict.status);
}

function assertAdjudication({
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument,
}) {
  assertWorkflowDocument('adjudication', adjudicationDocument);
  assertSharedQuestionIdentity([
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
    adjudicationDocument,
  ]);
  const authorAgent = analysisDocument.authorAgent;
  const reviewerAgent = independentAnswerDocument.reviewerAgent;
  if (adjudicationDocument.authorAgent !== authorAgent
    || adjudicationDocument.reviewerAgent !== reviewerAgent
    || new Set([
      authorAgent,
      reviewerAgent,
      adjudicationDocument.adjudicatorAgent,
    ]).size !== 3) {
    throw createFinalizationError(
      'ADJUDICATION_AGENT_IDENTITY_MISMATCH',
      'author, reviewer, and adjudicator identities must be distinct and consistent',
    );
  }
  if (adjudicationDocument.analysisContentHash !== computeReviewedContentHash(analysisDocument)
    || adjudicationDocument.reviewContentHash !== computeReviewedContentHash(reviewDocument)) {
    throw createFinalizationError(
      'STALE_ADJUDICATION',
      'adjudication does not cover the current analysis and review',
    );
  }
  assertCompetingAnswerProvenance(
    analysisDocument,
    independentAnswerDocument,
    adjudicationDocument,
  );
  assertAdjudicationDecision(analysisDocument, adjudicationDocument);
}

function assertCompetingAnswerProvenance(
  analysisDocument,
  independentAnswerDocument,
  adjudicationDocument,
) {
  const expectedAnswersByRole = new Map([
    ['source', analysisDocument.answerDecision.originalAnswer],
    ['author', analysisDocument.answerDecision.proposedAnswer],
    ['reviewer', independentAnswerDocument.independentAnswer],
  ]);
  const observedRoles = new Set();
  for (const competingAnswer of adjudicationDocument.competingAnswers) {
    if (observedRoles.has(competingAnswer.role)
      || competingAnswer.answer !== expectedAnswersByRole.get(competingAnswer.role)) {
      throw createFinalizationError(
        'ADJUDICATION_ANSWER_PROVENANCE_MISMATCH',
        'adjudication competing answers differ from sealed workflow answers',
      );
    }
    observedRoles.add(competingAnswer.role);
  }
  if ([...expectedAnswersByRole.keys()].some((role) => !observedRoles.has(role))) {
    throw createFinalizationError(
      'ADJUDICATION_ANSWER_PROVENANCE_MISMATCH',
      'adjudication does not preserve every competing answer role',
    );
  }
}

function assertAdjudicationDecision(analysisDocument, adjudicationDocument) {
  const decision = adjudicationDocument.decision;
  const originalAnswer = analysisDocument.answerDecision.originalAnswer;
  if (decision.originalAnswer !== originalAnswer) {
    throw createFinalizationError(
      'INVALID_ADJUDICATION_DECISION',
      'adjudication changed the immutable original answer',
    );
  }
  const decisionIsAmbiguous = decision.status === 'ambiguous';
  if (decisionIsAmbiguous
    ? decision.finalAnswer !== null || decision.gradingAnswer !== null
    : decision.finalAnswer === null || decision.finalAnswer !== decision.gradingAnswer) {
    throw createFinalizationError(
      'INVALID_ADJUDICATION_DECISION',
      'adjudication status and grading answer are inconsistent',
    );
  }
  const adjudicationGates = adjudicationDocument.adjudicationGates;
  const commonGatesPass = adjudicationGates.agentIdentitySeparated === true
    && adjudicationGates.correctionAuditComplete === true;
  const decisionGatesPass = decisionIsAmbiguous
    ? adjudicationGates.questionHasUniqueAnswer === false
    : adjudicationGates.evidenceSufficient === true
      && adjudicationGates.questionHasUniqueAnswer === true;
  if (!commonGatesPass || !decisionGatesPass) {
    throw createFinalizationError(
      'INVALID_ADJUDICATION_GATES',
      'adjudication gates do not support the final decision',
    );
  }
  assertCorrectionAudit(
    decision.correction,
    originalAnswer,
    decision.finalAnswer,
    analysisDocument.evidence,
  );
}

function assertCorrectionAudit(correction, originalAnswer, finalAnswer, evidence) {
  const expectedCorrectionRequired = finalAnswer !== null && finalAnswer !== originalAnswer;
  const evidenceIds = new Set(evidence.map((evidenceItem) => evidenceItem.evidenceId));
  const commonFieldsMatch = correction.originalAnswer === originalAnswer
    && correction.newAnswer === finalAnswer
    && correction.required === expectedCorrectionRequired;
  const detailsMatch = expectedCorrectionRequired
    ? typeof correction.reason === 'string'
      && correction.reason.trim().length > 0
      && correction.evidenceIds.length > 0
      && correction.evidenceIds.every((evidenceId) => evidenceIds.has(evidenceId))
    : correction.reason === null && correction.evidenceIds.length === 0;
  if (!commonFieldsMatch || !detailsMatch) {
    throw createFinalizationError(
      'INVALID_CORRECTION_AUDIT',
      'correction audit does not preserve the original, final answer, reason, and evidence',
    );
  }
}

function resolveFinalDecision(analysisDocument, adjudicationDocument) {
  if (adjudicationDocument) {
    return {
      adjudicatorAgent: adjudicationDocument.adjudicatorAgent,
      status: adjudicationDocument.decision.status,
      finalAnswer: adjudicationDocument.decision.finalAnswer,
      correction: adjudicationDocument.decision.correction,
      resolvedAt: adjudicationDocument.resolvedAt,
    };
  }
  return {
    adjudicatorAgent: null,
    status: 'approved',
    finalAnswer: analysisDocument.answerDecision.proposedAnswer,
    correction: analysisDocument.answerDecision.correction,
    resolvedAt: null,
  };
}

function finalizeReviewedQuestionContentInternal({
  questionInput,
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument = null,
}, normalizedValidationContext) {
  const computedInputContentHash = assertTrustedQuestionInput(questionInput);
  assertWorkflowDocument('analysis', analysisDocument);
  assertWorkflowDocument('reviewer-independent-answer', independentAnswerDocument);
  assertWorkflowDocument('review', reviewDocument);
  assertSharedQuestionIdentity([
    {
      questionNumber: questionInput.questionNumber,
      inputContentHash: computedInputContentHash,
    },
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
  ]);
  const { analysisContentHash, independentAnswerContentHash } = assertReviewHashes(
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
  );
  assertReviewIdentityAndAnswers(analysisDocument, independentAnswerDocument, reviewDocument);
  assertPublicationReviewGates(reviewDocument);

  const requiresAdjudication = adjudicationIsRequired(
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
  );
  if (requiresAdjudication && !adjudicationDocument) {
    throw createFinalizationError(
      'MISSING_ADJUDICATION',
      'answer differences, corrections, or ambiguity require a third-party adjudication',
    );
  }
  if (!requiresAdjudication && adjudicationDocument) {
    throw createFinalizationError(
      'UNEXPECTED_ADJUDICATION',
      'an agreed approved review cannot be overridden by a non-required adjudication',
    );
  }
  if (!requiresAdjudication && reviewDocument.verdict.status !== 'approved') {
    throw createFinalizationError(
      'INVALID_REVIEW_VERDICT',
      'a non-adjudicated question must have an approved review',
    );
  }
  if (adjudicationDocument) {
    assertAdjudication({
      analysisDocument,
      independentAnswerDocument,
      reviewDocument,
      adjudicationDocument,
    });
  }

  const finalDecision = resolveFinalDecision(analysisDocument, adjudicationDocument);
  assertCorrectionAudit(
    finalDecision.correction,
    analysisDocument.answerDecision.originalAnswer,
    finalDecision.finalAnswer,
    analysisDocument.evidence,
  );
  const effectiveResolvedAt = finalDecision.resolvedAt ?? reviewDocument.reviewedAt;
  const contentDocument = {
    schemaVersion: 1,
    questionNumber: analysisDocument.questionNumber,
    inputContentHash: analysisDocument.inputContentHash,
    authorAgent: analysisDocument.authorAgent,
    reviewerAgent: independentAnswerDocument.reviewerAgent,
    adjudicatorAgent: finalDecision.adjudicatorAgent,
    status: finalDecision.status,
    originalAnswer: analysisDocument.answerDecision.originalAnswer,
    authorAnswer: analysisDocument.answerDecision.proposedAnswer,
    reviewerAnswer: independentAnswerDocument.independentAnswer,
    finalAnswer: finalDecision.finalAnswer,
    gradingAnswer: finalDecision.finalAnswer,
    correction: clone(finalDecision.correction),
    ...(analysisDocument.answerDecision.selectionCaveat
      ? { selectionCaveat: analysisDocument.answerDecision.selectionCaveat }
      : {}),
    classification: clone(analysisDocument.classification),
    explanation: clone(analysisDocument.explanation),
    evidence: clone(analysisDocument.evidence),
    visualExplanation: clone(analysisDocument.visualExplanation),
    qualityGates: clone(reviewDocument.qualityGates),
    provenance: {
      analysisContentHash,
      independentAnswerContentHash,
      reviewContentHash: computeReviewedContentHash(reviewDocument),
      reviewedContentHash: reviewDocument.reviewedContentHash,
      adjudicationContentHash: adjudicationDocument
        ? computeReviewedContentHash(adjudicationDocument)
        : null,
    },
    resolvedAt: effectiveResolvedAt,
  };
  const contentIssues = validateWorkflowDocumentSchema({
    schemaName: 'content',
    document: contentDocument,
  });
  if (contentIssues.length > 0) {
    throw createFinalizationError(
      'INVALID_FINAL_CONTENT',
      'resolved content does not satisfy the content schema',
      { issues: contentIssues },
    );
  }
  const semanticIssues = validateQuestionContent({
    stage: 'content',
    projectRoot: normalizedValidationContext.projectRoot,
    questionInput,
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
    adjudicationDocument,
    contentDocument,
    sourceCatalog: normalizedValidationContext.sourceCatalog,
    requireAssets: true,
  });
  if (semanticIssues.length > 0) {
    throw createFinalizationError(
      'INVALID_FINAL_CONTENT',
      'resolved content does not satisfy complete publication semantics',
      { issues: semanticIssues },
    );
  }
  return contentDocument;
}

export function finalizeReviewedQuestionContentWithDependencies(
  finalizationOptions = {},
  validationContext,
) {
  assertFinalizationOptions(finalizationOptions);
  const normalizedValidationContext = normalizeValidationContext(validationContext);
  return finalizeReviewedQuestionContentInternal(
    finalizationOptions,
    normalizedValidationContext,
  );
}
