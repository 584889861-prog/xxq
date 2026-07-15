import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeInputContentHash } from './ai-trainer-content/hash.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOTAL_QUESTION_COUNT = 500;
const MINIMUM_OPTION_COUNT = 2;
const MAXIMUM_OPTION_COUNT = 10;
const MAXIMUM_TEXT_LENGTH = 20_000;
const MAXIMUM_CLASSIFICATION_TEXT_LENGTH = 320;
const MINIMUM_CLASSIFICATION_TAG_COUNT = 1;
const MAXIMUM_CLASSIFICATION_TAG_COUNT = 12;
const CANONICAL_DIFFICULTY_BY_SOURCE_VALUE = new Map([
  ['容易', '容易'],
  ['简单', '容易'],
  ['中等', '中等'],
  ['困难', '困难'],
]);
const RAW_BANK_RELATIVE_PATH = path.join('data', 'raw', 'ai_trainer_preliminary_500_questions.json');
const CLASSIFICATION_RELATIVE_PATH = path.join('data', 'classified', 'ai-trainer-question-classification.json');
const WORK_ROOT_RELATIVE_PATH = path.join('tmp', 'ai-trainer-content-work');

function createPreparationError(code, message) {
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

function isCanonicalAnswer(answerCandidate, orderedOptionKeys) {
  if (!isNonEmptyText(answerCandidate, 16)) return false;
  const answerKeys = [...answerCandidate];
  const uniqueAnswerKeys = new Set(answerKeys);
  const canonicalAnswer = orderedOptionKeys
    .filter((optionKey) => uniqueAnswerKeys.has(optionKey))
    .join('');
  return uniqueAnswerKeys.size === answerKeys.length
    && answerKeys.every((answerKey) => orderedOptionKeys.includes(answerKey))
    && canonicalAnswer === answerCandidate;
}

async function readJsonDocument(filePath, errorCode, description) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    throw createPreparationError(errorCode, `${description} is missing or invalid JSON.`);
  }
}

function validateRawQuestionBank(rawQuestionBank) {
  if (!isRecord(rawQuestionBank)
    || !isRecord(rawQuestionBank.meta)
    || rawQuestionBank.meta.total !== TOTAL_QUESTION_COUNT
    || !Array.isArray(rawQuestionBank.questions)
    || rawQuestionBank.questions.length !== TOTAL_QUESTION_COUNT) {
    throw createPreparationError('INVALID_RAW_QUESTION_BANK', 'The complete raw question bank is invalid.');
  }

  const questionsByNumber = new Map();
  for (const questionCandidate of rawQuestionBank.questions) {
    if (!isRecord(questionCandidate)
      || !Number.isInteger(questionCandidate.questionNumber)
      || questionCandidate.questionNumber < 1
      || questionCandidate.questionNumber > TOTAL_QUESTION_COUNT
      || questionsByNumber.has(questionCandidate.questionNumber)
      || !isNonEmptyText(questionCandidate.type, 32)
      || !isNonEmptyText(questionCandidate.question)
      || !Array.isArray(questionCandidate.options)
      || questionCandidate.options.length < MINIMUM_OPTION_COUNT
      || questionCandidate.options.length > MAXIMUM_OPTION_COUNT) {
      throw createPreparationError('INVALID_RAW_QUESTION_BANK', 'The complete raw question bank is invalid.');
    }

    const normalizedOptions = [];
    const optionKeys = new Set();
    for (const optionCandidate of questionCandidate.options) {
      if (!isRecord(optionCandidate)
        || !isNonEmptyText(optionCandidate.key, 8)
        || !/^[A-Z]$/u.test(optionCandidate.key)
        || optionKeys.has(optionCandidate.key)
        || !isNonEmptyText(optionCandidate.text)) {
        throw createPreparationError('INVALID_RAW_QUESTION_BANK', 'The complete raw question bank is invalid.');
      }
      optionKeys.add(optionCandidate.key);
      normalizedOptions.push({ key: optionCandidate.key, text: optionCandidate.text });
    }
    const orderedOptionKeys = normalizedOptions.map(({ key }) => key);
    const hasSourceAnswer = Object.hasOwn(questionCandidate, 'sourceAnswer');
    const hasCompiledQuestionMarker = Object.hasOwn(questionCandidate, 'compiledContentHash')
      || Object.hasOwn(questionCandidate, 'sourceInputContentHash');
    const historicalSourceAnswer = hasSourceAnswer
      ? questionCandidate.sourceAnswer
      : questionCandidate.referenceAnswer;
    const referenceAnswerIsValid = hasSourceAnswer
      ? questionCandidate.referenceAnswer === null
        || isCanonicalAnswer(questionCandidate.referenceAnswer, orderedOptionKeys)
      : isCanonicalAnswer(questionCandidate.referenceAnswer, orderedOptionKeys);
    if ((hasCompiledQuestionMarker && !hasSourceAnswer)
      || !isCanonicalAnswer(historicalSourceAnswer, orderedOptionKeys)
      || !referenceAnswerIsValid) {
      throw createPreparationError('INVALID_RAW_QUESTION_BANK', 'The complete raw question bank is invalid.');
    }
    questionsByNumber.set(questionCandidate.questionNumber, {
      question: questionCandidate,
      normalizedOptions,
      sourceAnswer: historicalSourceAnswer,
    });
  }
  for (let questionNumber = 1; questionNumber <= TOTAL_QUESTION_COUNT; questionNumber += 1) {
    if (!questionsByNumber.has(questionNumber)) {
      throw createPreparationError('INVALID_RAW_QUESTION_BANK', 'The complete raw question bank is invalid.');
    }
  }
  return questionsByNumber;
}

function validateClassificationItems(classificationItems) {
  if (!Array.isArray(classificationItems) || classificationItems.length !== TOTAL_QUESTION_COUNT) {
    throw createPreparationError('INVALID_CLASSIFICATION_ITEM', 'The complete classification index is invalid.');
  }
  const classificationsByNumber = new Map();
  for (const classificationCandidate of classificationItems) {
    const canonicalDifficulty = isRecord(classificationCandidate)
      ? CANONICAL_DIFFICULTY_BY_SOURCE_VALUE.get(classificationCandidate.difficulty)
      : undefined;
    if (!isRecord(classificationCandidate)
      || !Number.isInteger(classificationCandidate.questionNumber)
      || classificationCandidate.questionNumber < 1
      || classificationCandidate.questionNumber > TOTAL_QUESTION_COUNT
      || classificationsByNumber.has(classificationCandidate.questionNumber)
      || !isNonEmptyText(classificationCandidate.chapter, MAXIMUM_CLASSIFICATION_TEXT_LENGTH)
      || !isNonEmptyText(classificationCandidate.knowledgePoint, MAXIMUM_CLASSIFICATION_TEXT_LENGTH)
      || canonicalDifficulty === undefined
      || !Array.isArray(classificationCandidate.tags)
      || classificationCandidate.tags.length < MINIMUM_CLASSIFICATION_TAG_COUNT
      || classificationCandidate.tags.length > MAXIMUM_CLASSIFICATION_TAG_COUNT
      || new Set(classificationCandidate.tags).size !== classificationCandidate.tags.length
      || classificationCandidate.tags.some((tag) => (
        !isNonEmptyText(tag, MAXIMUM_CLASSIFICATION_TEXT_LENGTH)
      ))
      || (classificationCandidate.secondaryChapter !== null
        && !isNonEmptyText(
          classificationCandidate.secondaryChapter,
          MAXIMUM_CLASSIFICATION_TEXT_LENGTH,
        ))) {
      throw createPreparationError('INVALID_CLASSIFICATION_ITEM', 'The complete classification index is invalid.');
    }
    classificationsByNumber.set(classificationCandidate.questionNumber, {
      ...classificationCandidate,
      difficulty: canonicalDifficulty,
    });
  }
  for (let questionNumber = 1; questionNumber <= TOTAL_QUESTION_COUNT; questionNumber += 1) {
    if (!classificationsByNumber.has(questionNumber)) {
      throw createPreparationError('INVALID_CLASSIFICATION_ITEM', 'The complete classification index is invalid.');
    }
  }
  return classificationsByNumber;
}

function normalizeQuestionSelection(questionNumbers) {
  if (questionNumbers === undefined) {
    return Array.from({ length: TOTAL_QUESTION_COUNT }, (_, questionIndex) => questionIndex + 1);
  }
  if (!Array.isArray(questionNumbers)
    || questionNumbers.length === 0
    || questionNumbers.some((questionNumber) => (
      !Number.isInteger(questionNumber)
      || questionNumber < 1
      || questionNumber > TOTAL_QUESTION_COUNT
    ))) {
    throw createPreparationError('INVALID_QUESTION_SELECTION', 'Question selection must contain numbers from 1 through 500.');
  }
  return [...new Set(questionNumbers)].sort((leftQuestionNumber, rightQuestionNumber) => (
    leftQuestionNumber - rightQuestionNumber
  ));
}

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

async function assertSafeDirectory(directoryPath) {
  try {
    const directoryStats = await lstat(directoryPath);
    if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
      throw createPreparationError('UNSAFE_WORK_DIRECTORY', 'A work directory is not a regular directory.');
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    await mkdir(directoryPath, { recursive: true });
    const directoryStats = await lstat(directoryPath);
    if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
      throw createPreparationError('UNSAFE_WORK_DIRECTORY', 'A work directory is not a regular directory.');
    }
  }
}

async function assertSafeOutputFile(filePath) {
  try {
    const fileStats = await lstat(filePath);
    if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
      throw createPreparationError('UNSAFE_WORK_FILE', 'A work file is not a regular file.');
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return;
    throw error;
  }
}

async function writeJsonAtomically(filePath, document) {
  await assertSafeOutputFile(filePath);
  const serializedDocument = `${JSON.stringify(document, null, 2)}\n`;
  try {
    if (await readFile(filePath, 'utf8') === serializedDocument) return;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const temporaryFilePath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  try {
    await writeFile(temporaryFilePath, serializedDocument, { encoding: 'utf8', flag: 'wx' });
    await rename(temporaryFilePath, filePath);
  } finally {
    await rm(temporaryFilePath, { force: true });
  }
}

export async function prepareAiTrainerContentWork({
  projectRoot = DEFAULT_PROJECT_ROOT,
  questionNumbers,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const rawQuestionBank = await readJsonDocument(
    path.join(resolvedProjectRoot, RAW_BANK_RELATIVE_PATH),
    'INVALID_RAW_QUESTION_BANK',
    'Raw question bank',
  );
  const classificationItems = await readJsonDocument(
    path.join(resolvedProjectRoot, CLASSIFICATION_RELATIVE_PATH),
    'INVALID_CLASSIFICATION_ITEM',
    'Classification index',
  );
  const questionsByNumber = validateRawQuestionBank(rawQuestionBank);
  const classificationsByNumber = validateClassificationItems(classificationItems);
  const selectedQuestionNumbers = normalizeQuestionSelection(questionNumbers);
  const workRoot = path.join(resolvedProjectRoot, WORK_ROOT_RELATIVE_PATH);

  await assertSafeDirectory(path.dirname(workRoot));
  await assertSafeDirectory(workRoot);
  const pendingInputDocuments = [];
  for (const questionNumber of selectedQuestionNumbers) {
    const questionEntry = questionsByNumber.get(questionNumber);
    const classification = classificationsByNumber.get(questionNumber);
    const questionWorkRoot = path.join(workRoot, formatQuestionDirectoryName(questionNumber));
    await assertSafeDirectory(questionWorkRoot);
    const inputDocument = {
      schemaVersion: 1,
      questionNumber,
      type: questionEntry.question.type,
      question: questionEntry.question.question,
      options: questionEntry.normalizedOptions,
      sourceAnswer: questionEntry.sourceAnswer,
      classification,
      inputContentHash: computeInputContentHash({
        question: questionEntry.question.question,
        options: questionEntry.normalizedOptions,
        sourceAnswer: questionEntry.sourceAnswer,
      }),
    };
    pendingInputDocuments.push({
      filePath: path.join(questionWorkRoot, 'input.json'),
      inputDocument,
    });
  }
  for (const { filePath } of pendingInputDocuments) {
    await assertSafeOutputFile(filePath);
  }
  for (const { filePath, inputDocument } of pendingInputDocuments) {
    await writeJsonAtomically(filePath, inputDocument);
  }

  return {
    preparedCount: selectedQuestionNumbers.length,
    questionNumbers: selectedQuestionNumbers,
  };
}

function parseQuestionNumbersArgument(argumentValue) {
  if (!isNonEmptyText(argumentValue, 5000)) {
    throw createPreparationError('INVALID_QUESTION_SELECTION', 'Question selection is empty.');
  }
  return argumentValue.split(',').map((questionNumberText) => Number(questionNumberText.trim()));
}

async function runCli() {
  const commandArguments = process.argv.slice(2);
  let questionNumbers;
  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--question-numbers') {
      questionNumbers = parseQuestionNumbersArgument(commandArguments[argumentIndex + 1]);
      argumentIndex += 1;
      continue;
    }
    throw createPreparationError('INVALID_ARGUMENT', 'Unknown command argument.');
  }
  const result = await prepareAiTrainerContentWork({ questionNumbers });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'PREPARATION_FAILED'}: ${error?.message ?? 'Preparation failed.'}\n`);
    process.exitCode = 1;
  });
}
