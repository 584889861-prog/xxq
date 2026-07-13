const MINIMUM_QUESTION_NUMBER = 1;
const MAXIMUM_QUESTION_NUMBER = 500;
const SAFE_ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,80}$/u;
const SAFE_ERROR_MESSAGES = Object.freeze({
  INVALID_ARGUMENT: 'Command arguments are invalid.',
  INVALID_QUESTION_NUMBER: 'Question number must be from 1 through 500.',
  INVALID_PROJECT_ROOT: 'Project root is invalid or unavailable.',
  MISSING_QUESTION_INPUT: 'Prepared question input is unavailable.',
  MISSING_ANALYSIS_DOCUMENT: 'Author analysis is unavailable.',
  MISSING_INDEPENDENT_ANSWER: 'Independent reviewer answer is unavailable.',
  MISSING_REVIEW_DOCUMENT: 'Review document is unavailable.',
  INVALID_QUESTION_INPUT_JSON: 'Prepared question input is not valid JSON.',
  INVALID_ANALYSIS_DOCUMENT_JSON: 'Author analysis is not valid JSON.',
  INVALID_INDEPENDENT_ANSWER_JSON: 'Independent reviewer answer is not valid JSON.',
  INVALID_REVIEW_DOCUMENT_JSON: 'Review document is not valid JSON.',
  INVALID_ADJUDICATION_DOCUMENT_JSON: 'Adjudication document is not valid JSON.',
  UNSAFE_FINALIZATION_PATH: 'A finalization path failed the repository safety check.',
  CONTENT_MISSING: 'Final question content is unavailable.',
  CONTENT_DRIFT: 'Final question content differs from the reviewed deterministic result.',
  CONTENT_REPLACEMENT_ANCHOR_MISMATCH: 'Existing content belongs to another immutable question input.',
  CONTENT_WRITE_FAILED: 'Final question content could not be published atomically.',
  CONTENT_WRITE_VERIFICATION_FAILED: 'Published question content failed exact verification.',
  CONTENT_TRANSACTION_RECOVERY_FAILED: 'An interrupted finalization transaction could not be recovered safely.',
  CONTENT_TRANSACTION_CLEANUP_FAILED: 'Committed transaction cleanup remains for the next locked recovery.',
  FINALIZATION_LOCKED: 'Another process is finalizing this question.',
  FINALIZATION_LOCK_FAILED: 'Question finalization lock is unavailable.',
  FINALIZATION_LOCK_COMPROMISED: 'Question finalization lock heartbeat was compromised.',
  FINALIZATION_LOCK_RELEASE_FAILED: 'Question finalization lock could not be released.',
  INVALID_QUESTION_INPUT: 'Prepared question input failed validation.',
  INPUT_HASH_MISMATCH: 'Prepared question input hash is stale.',
  INVALID_WORKFLOW_DOCUMENT: 'A workflow document failed schema validation.',
  WORKFLOW_IDENTITY_MISMATCH: 'Workflow documents do not share the same immutable question input.',
  STALE_ANALYSIS_REVIEW: 'Review does not cover the current author analysis.',
  STALE_INDEPENDENT_REVIEW: 'Review does not cover the current independent answer.',
  WORKFLOW_AGENT_IDENTITY_MISMATCH: 'Workflow agent identities are inconsistent.',
  REVIEW_ANSWER_MISMATCH: 'Review answer projections are inconsistent.',
  INVALID_APPROVED_GRADING_ANSWER: 'Approved grading answer is inconsistent.',
  UNRESOLVED_REVIEW_FINDING: 'Blocking review findings remain unresolved.',
  UNRESOLVED_QUALITY_GATE: 'Required review quality gates remain unresolved.',
  MISSING_ADJUDICATION: 'This question requires third-party adjudication.',
  UNEXPECTED_ADJUDICATION: 'This question does not permit adjudication.',
  INVALID_REVIEW_VERDICT: 'Review verdict is inconsistent.',
  ADJUDICATION_AGENT_IDENTITY_MISMATCH: 'Adjudication agent identities are inconsistent.',
  STALE_ADJUDICATION: 'Adjudication does not cover the current review.',
  ADJUDICATION_ANSWER_PROVENANCE_MISMATCH: 'Adjudication answer provenance is inconsistent.',
  INVALID_ADJUDICATION_DECISION: 'Adjudication decision is inconsistent.',
  INVALID_ADJUDICATION_GATES: 'Adjudication gates do not support the decision.',
  INVALID_CORRECTION_AUDIT: 'Answer correction audit is incomplete.',
  INVALID_FINAL_CONTENT: 'Resolved content failed publication validation.',
});

function createArgumentError(message) {
  const error = new Error(`INVALID_ARGUMENT: ${message}`);
  error.code = 'INVALID_ARGUMENT';
  return error;
}

function parseQuestionNumber(argumentValue) {
  if (typeof argumentValue !== 'string' || !/^[0-9]+$/u.test(argumentValue)) {
    const error = new Error('INVALID_QUESTION_NUMBER: question number must be an integer');
    error.code = 'INVALID_QUESTION_NUMBER';
    throw error;
  }
  const questionNumber = Number(argumentValue);
  if (!Number.isSafeInteger(questionNumber)
    || questionNumber < MINIMUM_QUESTION_NUMBER
    || questionNumber > MAXIMUM_QUESTION_NUMBER) {
    const error = new Error('INVALID_QUESTION_NUMBER: question number is outside the supported range');
    error.code = 'INVALID_QUESTION_NUMBER';
    throw error;
  }
  return questionNumber;
}

export function parseFinalizeQuestionCommandArguments(commandArguments) {
  if (!Array.isArray(commandArguments)
    || commandArguments.some((argument) => typeof argument !== 'string')) {
    throw createArgumentError('command arguments must be strings');
  }
  let questionNumber;
  let check = false;
  let replace = false;
  let questionNumberWasProvided = false;

  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--question-number') {
      if (questionNumberWasProvided) {
        throw createArgumentError('--question-number may only be provided once');
      }
      const argumentValue = commandArguments[argumentIndex + 1];
      if (argumentValue === undefined || argumentValue.startsWith('--')) {
        throw createArgumentError('--question-number requires a value');
      }
      questionNumber = parseQuestionNumber(argumentValue);
      questionNumberWasProvided = true;
      argumentIndex += 1;
      continue;
    }
    if (argument === '--check') {
      if (check) throw createArgumentError('--check may only be provided once');
      check = true;
      continue;
    }
    if (argument === '--replace') {
      if (replace) throw createArgumentError('--replace may only be provided once');
      replace = true;
      continue;
    }
    throw createArgumentError('unknown command argument');
  }
  if (!questionNumberWasProvided) {
    throw createArgumentError('--question-number is required');
  }
  if (check && replace) {
    throw createArgumentError('--check and --replace are mutually exclusive');
  }
  return { questionNumber, check, replace };
}

export function formatSafeFinalizeQuestionCliError(error) {
  const errorCode = typeof error?.code === 'string' && SAFE_ERROR_CODE_PATTERN.test(error.code)
    ? error.code
    : 'AI_TRAINER_FINALIZATION_FAILED';
  const safeErrorMessage = SAFE_ERROR_MESSAGES[errorCode]
    ?? 'Question content finalization failed.';
  return `${errorCode}: ${safeErrorMessage}`;
}
