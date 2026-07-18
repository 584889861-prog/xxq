import { randomUUID } from 'node:crypto';
import {
  lstat,
  link,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeInputContentHash,
  computeSha256,
} from './ai-trainer-content/hash.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOTAL_QUESTION_COUNT = 500;
const MAXIMUM_INPUT_FILE_SIZE_BYTES = 256 * 1024;
const MAXIMUM_RATIONALE_LENGTH = 2_000;
const MAXIMUM_UNCERTAINTY_REASON_COUNT = 12;
const MAXIMUM_UNCERTAINTY_REASON_LENGTH = 2_000;
const PREPARED_WORK_ROOT = path.join('tmp', 'ai-trainer-content-work');
const FORMAL_QUESTION_ROOT = path.join('data', 'ai-trainer-content', 'questions');
const DRAFT_FILE_NAME = 'reviewer-independent-answer.draft.json';
const OUTPUT_FILE_NAME = 'reviewer-independent-answer.json';
const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const REVIEWER_IDENTITY_PATTERN = /^reviewer:[a-z0-9][a-z0-9._/-]*$/u;
const ANSWER_PATTERN = /^[A-Z]+$/u;
const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u;
const HTML_PATTERN = /<[^>]+>/u;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const DRAFT_PROPERTY_NAMES = [
  'blindReviewDeclaration',
  'confidence',
  'createdAt',
  'independentAnswer',
  'questionNumber',
  'rationale',
  'reviewStage',
  'reviewerAgent',
  'schemaVersion',
  'uncertaintyReasons',
];
const DECLARATION_PROPERTY_NAMES = [
  'allowedInputs',
  'authorAnalysisRead',
  'authorIdentityKnown',
];
const ALLOWED_INPUT_NAMES = ['options', 'question', 'questionType'];

function createSealingError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactProperties(value, expectedPropertyNames) {
  if (!isRecord(value)) return false;
  const actualPropertyNames = Object.keys(value).sort();
  return actualPropertyNames.length === expectedPropertyNames.length
    && actualPropertyNames.every((propertyName, propertyIndex) => (
      propertyName === expectedPropertyNames[propertyIndex]
    ));
}

function isPlainText(value, maximumLength) {
  return typeof value === 'string'
    && value.trim().length > 0
    && value.length <= maximumLength
    && !HTML_PATTERN.test(value)
    && !CONTROL_CHARACTER_PATTERN.test(value);
}

function assertQuestionNumber(questionNumber) {
  if (!Number.isInteger(questionNumber)
    || questionNumber < 1
    || questionNumber > TOTAL_QUESTION_COUNT) {
    throw createSealingError(
      'INVALID_BLIND_ANSWER_QUESTION_NUMBER',
      'Question number must be an integer from 1 through 500.',
    );
  }
}

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

async function readSafeJsonFile(filePath, {
  missingCode,
  invalidCode,
  unsafeCode,
  description,
}) {
  let fileStats;
  try {
    fileStats = await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw createSealingError(missingCode, `${description} is missing.`);
    }
    throw error;
  }
  if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
    throw createSealingError(unsafeCode, `${description} must be a regular file.`);
  }
  if (fileStats.size > MAXIMUM_INPUT_FILE_SIZE_BYTES) {
    throw createSealingError(invalidCode, `${description} exceeds the permitted size.`);
  }
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    throw createSealingError(invalidCode, `${description} is invalid JSON.`);
  }
}

function validatePreparedInput(inputDocument, questionNumber) {
  if (!isRecord(inputDocument)
    || inputDocument.schemaVersion !== 1
    || inputDocument.questionNumber !== questionNumber
    || !isPlainText(inputDocument.question, 20_000)
    || !Array.isArray(inputDocument.options)
    || inputDocument.options.length < 2
    || inputDocument.options.length > 10
    || typeof inputDocument.sourceAnswer !== 'string'
    || !SHA256_PATTERN.test(inputDocument.inputContentHash)) {
    throw createSealingError('INVALID_BLIND_ANSWER_INPUT', 'Prepared input is invalid.');
  }

  const optionKeys = [];
  const normalizedOptions = [];
  for (const option of inputDocument.options) {
    if (!isRecord(option)
      || typeof option.key !== 'string'
      || !/^[A-Z]$/u.test(option.key)
      || optionKeys.includes(option.key)
      || !isPlainText(option.text, 20_000)) {
      throw createSealingError('INVALID_BLIND_ANSWER_INPUT', 'Prepared input is invalid.');
    }
    optionKeys.push(option.key);
    normalizedOptions.push({ key: option.key, text: option.text });
  }
  const sourceAnswerIsValid = inputDocument.sourceAnswer.length <= 10
    && ANSWER_PATTERN.test(inputDocument.sourceAnswer)
    && [...inputDocument.sourceAnswer].every((answerKey) => optionKeys.includes(answerKey))
    && new Set(inputDocument.sourceAnswer).size === inputDocument.sourceAnswer.length
    && optionKeys.filter((optionKey) => inputDocument.sourceAnswer.includes(optionKey)).join('')
      === inputDocument.sourceAnswer;
  if (!sourceAnswerIsValid) {
    throw createSealingError('INVALID_BLIND_ANSWER_INPUT', 'Prepared input answer is invalid.');
  }
  const computedInputContentHash = computeInputContentHash({
    question: inputDocument.question,
    options: normalizedOptions,
    sourceAnswer: inputDocument.sourceAnswer,
  });
  if (computedInputContentHash !== inputDocument.inputContentHash) {
    throw createSealingError('INVALID_BLIND_ANSWER_INPUT_HASH', 'Prepared input commitment is invalid.');
  }
  return optionKeys;
}

function validateBlindDraft(draftDocument, questionNumber, optionKeys) {
  if (!hasExactProperties(draftDocument, DRAFT_PROPERTY_NAMES)) {
    throw createSealingError('INVALID_BLIND_ANSWER_DRAFT', 'Blind answer draft has invalid fields.');
  }
  if (draftDocument.questionNumber !== questionNumber) {
    throw createSealingError(
      'BLIND_ANSWER_QUESTION_MISMATCH',
      'Blind answer draft does not match the requested question.',
    );
  }

  const independentAnswerIsValid = draftDocument.independentAnswer === null
    || (typeof draftDocument.independentAnswer === 'string'
      && draftDocument.independentAnswer.length <= 10
      && ANSWER_PATTERN.test(draftDocument.independentAnswer)
      && [...draftDocument.independentAnswer].every((answerKey) => optionKeys.includes(answerKey))
      && new Set(draftDocument.independentAnswer).size === draftDocument.independentAnswer.length
      && optionKeys.filter((optionKey) => draftDocument.independentAnswer.includes(optionKey)).join('')
        === draftDocument.independentAnswer);
  const declarationIsValid = hasExactProperties(
    draftDocument.blindReviewDeclaration,
    DECLARATION_PROPERTY_NAMES,
  )
    && draftDocument.blindReviewDeclaration.authorAnalysisRead === false
    && draftDocument.blindReviewDeclaration.authorIdentityKnown === false
    && Array.isArray(draftDocument.blindReviewDeclaration.allowedInputs)
    && [...draftDocument.blindReviewDeclaration.allowedInputs].sort().join('|')
      === ALLOWED_INPUT_NAMES.join('|');
  const uncertaintyReasonsAreValid = Array.isArray(draftDocument.uncertaintyReasons)
    && draftDocument.uncertaintyReasons.length <= MAXIMUM_UNCERTAINTY_REASON_COUNT
    && draftDocument.uncertaintyReasons.every((reason) => (
      isPlainText(reason, MAXIMUM_UNCERTAINTY_REASON_LENGTH)
    ));
  if (draftDocument.schemaVersion !== 1
    || !isPlainText(draftDocument.reviewerAgent, 160)
    || !REVIEWER_IDENTITY_PATTERN.test(draftDocument.reviewerAgent)
    || draftDocument.reviewStage !== 'blind-independent-answer'
    || !independentAnswerIsValid
    || !['high', 'medium', 'low'].includes(draftDocument.confidence)
    || !isPlainText(draftDocument.rationale, MAXIMUM_RATIONALE_LENGTH)
    || !uncertaintyReasonsAreValid
    || !declarationIsValid
    || typeof draftDocument.createdAt !== 'string'
    || !DATE_TIME_PATTERN.test(draftDocument.createdAt)
    || Number.isNaN(Date.parse(draftDocument.createdAt))) {
    throw createSealingError('INVALID_BLIND_ANSWER_DRAFT', 'Blind answer draft is invalid.');
  }
}

async function assertSafeOutputDirectory(outputDirectory) {
  await mkdir(outputDirectory, { recursive: true });
  const directoryStats = await lstat(outputDirectory);
  if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
    throw createSealingError(
      'UNSAFE_BLIND_ANSWER_OUTPUT_DIRECTORY',
      'Blind answer output directory must be a regular directory.',
    );
  }
}

async function determineOutputAction(outputFilePath, questionNumber, replace) {
  try {
    const outputStats = await lstat(outputFilePath);
    if (!outputStats.isFile() || outputStats.isSymbolicLink()) {
      throw createSealingError(
        'UNSAFE_BLIND_ANSWER_OUTPUT_FILE',
        'Blind answer output must be a regular file.',
      );
    }
    if (!replace) {
      throw createSealingError('BLIND_ANSWER_EXISTS', 'Blind answer already exists.');
    }
    let existingDocument;
    try {
      existingDocument = JSON.parse(await readFile(outputFilePath, 'utf8'));
    } catch {
      throw createSealingError(
        'UNSAFE_BLIND_ANSWER_REPLACEMENT',
        'Existing blind answer cannot be safely replaced.',
      );
    }
    if (!isRecord(existingDocument) || existingDocument.questionNumber !== questionNumber) {
      throw createSealingError(
        'UNSAFE_BLIND_ANSWER_REPLACEMENT',
        'Existing blind answer does not match the requested question.',
      );
    }
    return 'replaced';
  } catch (error) {
    if (error?.code === 'ENOENT') return 'created';
    throw error;
  }
}

async function writeJsonAtomically(outputFilePath, document, action) {
  const temporaryFilePath = path.join(
    path.dirname(outputFilePath),
    `.${path.basename(outputFilePath)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  );
  try {
    await writeFile(
      temporaryFilePath,
      `${JSON.stringify(document, null, 2)}\n`,
      { encoding: 'utf8', flag: 'wx' },
    );
    if (action === 'created') {
      try {
        await link(temporaryFilePath, outputFilePath);
      } catch (error) {
        if (error?.code === 'EEXIST') {
          throw createSealingError('BLIND_ANSWER_EXISTS', 'Blind answer already exists.');
        }
        throw error;
      }
    } else {
      await rename(temporaryFilePath, outputFilePath);
    }
  } finally {
    await rm(temporaryFilePath, { force: true });
  }
}

export async function sealAiTrainerBlindAnswer({
  projectRoot = DEFAULT_PROJECT_ROOT,
  questionNumber,
  replace = false,
} = {}) {
  assertQuestionNumber(questionNumber);
  if (typeof replace !== 'boolean') {
    throw createSealingError('INVALID_REPLACE_OPTION', 'Replace must be a boolean.');
  }
  const resolvedProjectRoot = path.resolve(projectRoot);
  const questionDirectoryName = formatQuestionDirectoryName(questionNumber);
  const preparedQuestionRoot = path.join(
    resolvedProjectRoot,
    PREPARED_WORK_ROOT,
    questionDirectoryName,
  );
  const formalQuestionRoot = path.join(
    resolvedProjectRoot,
    FORMAL_QUESTION_ROOT,
    questionDirectoryName,
  );
  const inputDocument = await readSafeJsonFile(path.join(preparedQuestionRoot, 'input.json'), {
    missingCode: 'BLIND_ANSWER_INPUT_NOT_FOUND',
    invalidCode: 'INVALID_BLIND_ANSWER_INPUT',
    unsafeCode: 'UNSAFE_BLIND_ANSWER_INPUT_FILE',
    description: 'Prepared input',
  });
  const optionKeys = validatePreparedInput(inputDocument, questionNumber);
  const draftDocument = await readSafeJsonFile(path.join(preparedQuestionRoot, DRAFT_FILE_NAME), {
    missingCode: 'BLIND_ANSWER_DRAFT_NOT_FOUND',
    invalidCode: 'INVALID_BLIND_ANSWER_DRAFT',
    unsafeCode: 'UNSAFE_BLIND_ANSWER_DRAFT_FILE',
    description: 'Blind answer draft',
  });
  validateBlindDraft(draftDocument, questionNumber, optionKeys);

  await assertSafeOutputDirectory(formalQuestionRoot);
  const outputFilePath = path.join(formalQuestionRoot, OUTPUT_FILE_NAME);
  const action = await determineOutputAction(outputFilePath, questionNumber, replace);
  const sealedDocument = {
    schemaVersion: draftDocument.schemaVersion,
    questionNumber: draftDocument.questionNumber,
    inputContentHash: inputDocument.inputContentHash,
    reviewerAgent: draftDocument.reviewerAgent,
    reviewStage: draftDocument.reviewStage,
    independentAnswer: draftDocument.independentAnswer,
    confidence: draftDocument.confidence,
    rationale: draftDocument.rationale,
    uncertaintyReasons: draftDocument.uncertaintyReasons,
    blindReviewDeclaration: draftDocument.blindReviewDeclaration,
    createdAt: draftDocument.createdAt,
  };
  await writeJsonAtomically(outputFilePath, sealedDocument, action);
  return {
    questionNumber,
    action,
    independentAnswer: sealedDocument.independentAnswer,
    independentAnswerContentHash: computeSha256(sealedDocument),
  };
}

function parseQuestionNumber(argumentValue) {
  if (typeof argumentValue !== 'string' || !/^\d+$/u.test(argumentValue)) {
    throw createSealingError(
      'INVALID_BLIND_ANSWER_QUESTION_NUMBER',
      'Question number must be an integer from 1 through 500.',
    );
  }
  const questionNumber = Number(argumentValue);
  assertQuestionNumber(questionNumber);
  return questionNumber;
}

async function runCli() {
  const commandArguments = process.argv.slice(2);
  if (commandArguments.length < 2
    || commandArguments.length > 3
    || commandArguments[0] !== '--question-number'
    || (commandArguments.length === 3 && commandArguments[2] !== '--replace')) {
    throw createSealingError(
      'INVALID_ARGUMENT',
      'Use --question-number with one question number and optional --replace.',
    );
  }
  const result = await sealAiTrainerBlindAnswer({
    questionNumber: parseQuestionNumber(commandArguments[1]),
    replace: commandArguments[2] === '--replace',
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'BLIND_ANSWER_SEAL_FAILED'}: ${error?.message ?? 'Blind answer seal failed.'}\n`);
    process.exitCode = 1;
  });
}
