import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOTAL_QUESTION_COUNT = 500;
const MINIMUM_OPTION_COUNT = 2;
const MAXIMUM_OPTION_COUNT = 10;
const MAXIMUM_TEXT_LENGTH = 20_000;
const MAXIMUM_INPUT_FILE_SIZE_BYTES = 256 * 1024;
const PREPARED_WORK_ROOT = path.join('tmp', 'ai-trainer-content-work');

function createBlindInputError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyText(value, maximumLength = MAXIMUM_TEXT_LENGTH) {
  return typeof value === 'string'
    && value.trim().length > 0
    && value.length <= maximumLength
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

function assertQuestionNumber(questionNumber) {
  if (!Number.isInteger(questionNumber)
    || questionNumber < 1
    || questionNumber > TOTAL_QUESTION_COUNT) {
    throw createBlindInputError(
      'INVALID_BLIND_INPUT_QUESTION_NUMBER',
      'Question number must be an integer from 1 through 500.',
    );
  }
}

function normalizeBlindOptions(options) {
  if (!Array.isArray(options)
    || options.length < MINIMUM_OPTION_COUNT
    || options.length > MAXIMUM_OPTION_COUNT) {
    throw createBlindInputError(
      'INVALID_BLIND_INPUT_SOURCE',
      'Prepared input options are invalid.',
    );
  }

  const optionKeys = new Set();
  return options.map((option) => {
    if (!isRecord(option)
      || !isNonEmptyText(option.key, 8)
      || !/^[A-Z]$/u.test(option.key)
      || optionKeys.has(option.key)
      || !isNonEmptyText(option.text)) {
      throw createBlindInputError(
        'INVALID_BLIND_INPUT_SOURCE',
        'Prepared input options are invalid.',
      );
    }
    optionKeys.add(option.key);
    return { key: option.key, text: option.text };
  });
}

export function projectAiTrainerBlindInput(inputDocument, expectedQuestionNumber) {
  assertQuestionNumber(expectedQuestionNumber);
  if (!isRecord(inputDocument)
    || inputDocument.schemaVersion !== 1
    || !Number.isInteger(inputDocument.questionNumber)
    || !isNonEmptyText(inputDocument.type, 32)
    || !isNonEmptyText(inputDocument.question)) {
    throw createBlindInputError(
      'INVALID_BLIND_INPUT_SOURCE',
      'Prepared input is invalid.',
    );
  }
  if (inputDocument.questionNumber !== expectedQuestionNumber) {
    throw createBlindInputError(
      'BLIND_INPUT_QUESTION_MISMATCH',
      'Prepared input does not match the requested question.',
    );
  }

  return {
    schemaVersion: 1,
    questionNumber: inputDocument.questionNumber,
    type: inputDocument.type,
    question: inputDocument.question,
    options: normalizeBlindOptions(inputDocument.options),
  };
}

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

async function readPreparedInputDocument(inputFilePath) {
  let inputFileStats;
  try {
    inputFileStats = await lstat(inputFilePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw createBlindInputError(
        'BLIND_INPUT_NOT_FOUND',
        'Prepared input is missing. Run ai-trainer:prepare for this question first.',
      );
    }
    throw error;
  }
  if (!inputFileStats.isFile() || inputFileStats.isSymbolicLink()) {
    throw createBlindInputError(
      'UNSAFE_BLIND_INPUT_FILE',
      'Prepared input must be a regular file.',
    );
  }
  if (inputFileStats.size > MAXIMUM_INPUT_FILE_SIZE_BYTES) {
    throw createBlindInputError(
      'BLIND_INPUT_FILE_TOO_LARGE',
      'Prepared input exceeds the permitted size.',
    );
  }

  try {
    return JSON.parse(await readFile(inputFilePath, 'utf8'));
  } catch {
    throw createBlindInputError(
      'INVALID_BLIND_INPUT_SOURCE',
      'Prepared input is invalid JSON.',
    );
  }
}

export async function loadAiTrainerBlindInput({
  projectRoot = DEFAULT_PROJECT_ROOT,
  questionNumber,
} = {}) {
  assertQuestionNumber(questionNumber);
  const resolvedProjectRoot = path.resolve(projectRoot);
  const inputFilePath = path.join(
    resolvedProjectRoot,
    PREPARED_WORK_ROOT,
    formatQuestionDirectoryName(questionNumber),
    'input.json',
  );
  const inputDocument = await readPreparedInputDocument(inputFilePath);
  return projectAiTrainerBlindInput(inputDocument, questionNumber);
}

function parseQuestionNumber(argumentValue) {
  if (typeof argumentValue !== 'string' || !/^\d+$/u.test(argumentValue)) {
    throw createBlindInputError(
      'INVALID_BLIND_INPUT_QUESTION_NUMBER',
      'Question number must be an integer from 1 through 500.',
    );
  }
  const questionNumber = Number(argumentValue);
  assertQuestionNumber(questionNumber);
  return questionNumber;
}

async function runCli() {
  const commandArguments = process.argv.slice(2);
  if (commandArguments.length !== 2 || commandArguments[0] !== '--question-number') {
    throw createBlindInputError(
      'INVALID_ARGUMENT',
      'Use --question-number with exactly one question number.',
    );
  }
  const questionNumber = parseQuestionNumber(commandArguments[1]);
  const blindInput = await loadAiTrainerBlindInput({ questionNumber });
  process.stdout.write(`${JSON.stringify(blindInput, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'BLIND_INPUT_FAILED'}: ${error?.message ?? 'Blind input failed.'}\n`);
    process.exitCode = 1;
  });
}
