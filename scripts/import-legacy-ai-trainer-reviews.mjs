import {
  lstat,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeSha256 } from './ai-trainer-content/hash.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const WORK_ROOT_RELATIVE_PATH = path.join('tmp', 'ai-trainer-content-work');
const MINIMUM_QUESTION_NUMBER = 1;
const MAXIMUM_QUESTION_NUMBER = 500;
const MAXIMUM_LEGACY_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const MAXIMUM_TEXT_LENGTH = 20_000;
const MAXIMUM_LIST_ITEM_COUNT = 128;
const LEGACY_FILE_NAME_PATTERN = /^q([0-9]{3})\.json$/u;

function createLegacyImportError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function normalizeQuestionNumbers(questionNumbers) {
  if (questionNumbers === undefined) return null;
  if (!Array.isArray(questionNumbers)
    || questionNumbers.length === 0
    || questionNumbers.some((questionNumber) => (
      !Number.isInteger(questionNumber)
      || questionNumber < MINIMUM_QUESTION_NUMBER
      || questionNumber > MAXIMUM_QUESTION_NUMBER
    ))) {
    throw createLegacyImportError('INVALID_QUESTION_SELECTION', 'Question selection must contain numbers from 1 through 500.');
  }
  return [...new Set(questionNumbers)].sort((leftQuestionNumber, rightQuestionNumber) => (
    leftQuestionNumber - rightQuestionNumber
  ));
}

function isSafeLegacyText(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && value.length <= MAXIMUM_TEXT_LENGTH
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    && !/<\/?(?:script|style|iframe|object|embed|img|a|p|div|span|br|html|body)\b[^>]*>/iu.test(value)
    && !/(?:^|[\s"'])(?:[A-Za-z]:[\\/]|\\\\[^\\\s]+\\[^\\\s]+)/u.test(value);
}

function normalizeOptionalText(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (!isSafeLegacyText(value)) {
    throw createLegacyImportError('INVALID_LEGACY_REVIEW', `${fieldName} must be safe plain text.`);
  }
  return value.trim();
}

function normalizeTextList(value, fieldName) {
  if (value === undefined || value === null || value === '') return [];
  const candidateItems = Array.isArray(value) ? value : [value];
  if (candidateItems.length > MAXIMUM_LIST_ITEM_COUNT
    || candidateItems.some((candidateItem) => !isSafeLegacyText(candidateItem))) {
    throw createLegacyImportError('INVALID_LEGACY_REVIEW', `${fieldName} must contain safe plain text.`);
  }
  return [...new Set(candidateItems.map((candidateItem) => candidateItem.trim()))];
}

function normalizeLegacyDraft(legacyReview, questionNumber, sourceFile) {
  if (!isRecord(legacyReview)
    || !Number.isInteger(legacyReview.questionNumber)
    || legacyReview.questionNumber !== questionNumber) {
    throw createLegacyImportError(
      'LEGACY_QUESTION_NUMBER_MISMATCH',
      'Legacy review question number does not match its qNNN filename.',
    );
  }
  const revisedExplanation = normalizeOptionalText(
    legacyReview.revisedExplanation
      ?? legacyReview.explanation
      ?? legacyReview.analysis,
    'revisedExplanation',
  );
  if (revisedExplanation === null) {
    throw createLegacyImportError('INVALID_LEGACY_REVIEW', 'Legacy review does not contain a usable explanation.');
  }
  const legacyReferenceAnswer = normalizeOptionalText(
    legacyReview.referenceAnswer ?? legacyReview.proposedAnswer ?? legacyReview.answer,
    'referenceAnswer',
  );
  const ambiguityNotes = normalizeTextList(
    legacyReview.ambiguityNotes ?? legacyReview.ambiguities ?? legacyReview.warnings,
    'ambiguityNotes',
  );
  const suggestedTags = normalizeTextList(
    legacyReview.suggestedTags ?? legacyReview.tags,
    'suggestedTags',
  );
  const confidence = typeof legacyReview.confidence === 'number'
    && Number.isFinite(legacyReview.confidence)
    && legacyReview.confidence >= 0
    && legacyReview.confidence <= 1
    ? legacyReview.confidence
    : null;

  return {
    schemaVersion: 1,
    questionNumber,
    status: 'unverified',
    sourceFile,
    legacyContentHash: computeSha256(legacyReview),
    legacyReferenceAnswer,
    revisedExplanation,
    ambiguityNotes,
    suggestedTags,
    confidence,
    useBoundary: '仅作为未核验写作线索；不得直接生成 analysis、review、adjudication、content 或计分答案。',
  };
}

function isPathInside(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);
  return relativePath !== '' && !relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath);
}

async function assertRegularDirectory(directoryPath, errorCode) {
  try {
    const directoryStats = await lstat(directoryPath);
    if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
      throw createLegacyImportError(errorCode, 'A required directory is not a regular directory.');
    }
  } catch (error) {
    if (error?.code === errorCode) throw error;
    throw createLegacyImportError(errorCode, 'A required directory is missing or unsafe.');
  }
}

async function readLegacyReviewFile(legacyReviewRoot, canonicalLegacyRoot, questionNumber) {
  const sourceFile = `${formatQuestionDirectoryName(questionNumber)}.json`;
  const legacyReviewPath = path.join(legacyReviewRoot, sourceFile);
  let fileStats;
  try {
    fileStats = await lstat(legacyReviewPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw createLegacyImportError('UNSAFE_LEGACY_REVIEW_FILE', 'Legacy review file cannot be inspected safely.');
  }
  if (!fileStats.isFile()
    || fileStats.isSymbolicLink()
    || fileStats.size <= 0
    || fileStats.size > MAXIMUM_LEGACY_FILE_SIZE_BYTES) {
    throw createLegacyImportError('UNSAFE_LEGACY_REVIEW_FILE', 'Legacy review must be a bounded regular qNNN JSON file.');
  }
  let canonicalLegacyReviewPath;
  try {
    canonicalLegacyReviewPath = await realpath(legacyReviewPath);
  } catch {
    throw createLegacyImportError('UNSAFE_LEGACY_REVIEW_FILE', 'Legacy review file cannot be resolved safely.');
  }
  if (!isPathInside(canonicalLegacyRoot, canonicalLegacyReviewPath)) {
    throw createLegacyImportError('UNSAFE_LEGACY_REVIEW_FILE', 'Legacy review file escapes the explicit root.');
  }
  let legacyReview;
  try {
    legacyReview = JSON.parse(await readFile(legacyReviewPath, 'utf8'));
  } catch {
    throw createLegacyImportError('INVALID_LEGACY_REVIEW', 'Legacy review is invalid JSON.');
  }
  return normalizeLegacyDraft(legacyReview, questionNumber, sourceFile);
}

async function discoverLegacyQuestionNumbers(legacyReviewRoot) {
  const directoryEntries = await readdir(legacyReviewRoot, { withFileTypes: true });
  const discoveredQuestionNumbers = [];
  for (const directoryEntry of directoryEntries) {
    const fileNameMatch = LEGACY_FILE_NAME_PATTERN.exec(directoryEntry.name);
    if (!fileNameMatch) continue;
    if (!directoryEntry.isFile() || directoryEntry.isSymbolicLink()) {
      throw createLegacyImportError('UNSAFE_LEGACY_REVIEW_FILE', 'A qNNN entry is not a regular JSON file.');
    }
    const questionNumber = Number(fileNameMatch[1]);
    if (questionNumber >= MINIMUM_QUESTION_NUMBER && questionNumber <= MAXIMUM_QUESTION_NUMBER) {
      discoveredQuestionNumbers.push(questionNumber);
    }
  }
  return [...new Set(discoveredQuestionNumbers)].sort((leftQuestionNumber, rightQuestionNumber) => (
    leftQuestionNumber - rightQuestionNumber
  ));
}

async function assertPreparedInput(workRoot, questionNumber) {
  const questionWorkRoot = path.join(workRoot, formatQuestionDirectoryName(questionNumber));
  await assertRegularDirectory(questionWorkRoot, 'PREPARED_INPUT_REQUIRED');
  const inputPath = path.join(questionWorkRoot, 'input.json');
  try {
    const inputStats = await lstat(inputPath);
    if (!inputStats.isFile() || inputStats.isSymbolicLink()) throw new Error('unsafe');
    const inputDocument = JSON.parse(await readFile(inputPath, 'utf8'));
    if (!isRecord(inputDocument) || inputDocument.questionNumber !== questionNumber) throw new Error('mismatch');
  } catch {
    throw createLegacyImportError('PREPARED_INPUT_REQUIRED', 'A matching prepared input is required before importing a legacy draft.');
  }
  return questionWorkRoot;
}

async function assertSafeOutputFile(filePath) {
  try {
    const fileStats = await lstat(filePath);
    if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
      throw createLegacyImportError('UNSAFE_WORK_FILE', 'A work file is not a regular file.');
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return;
    throw error;
  }
}

async function writeJsonAtomically(filePath, document) {
  await assertSafeOutputFile(filePath);
  const serializedDocument = `${JSON.stringify(document, null, 2)}\n`;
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

export async function importLegacyAiTrainerReviews({
  projectRoot = DEFAULT_PROJECT_ROOT,
  legacyReviewRoot,
  questionNumbers,
} = {}) {
  if (typeof legacyReviewRoot !== 'string' || legacyReviewRoot.trim().length === 0) {
    throw createLegacyImportError('LEGACY_REVIEW_ROOT_REQUIRED', 'An explicit legacy review root is required.');
  }
  const resolvedLegacyReviewRoot = path.resolve(legacyReviewRoot);
  await assertRegularDirectory(resolvedLegacyReviewRoot, 'UNSAFE_LEGACY_REVIEW_ROOT');
  const canonicalLegacyRoot = await realpath(resolvedLegacyReviewRoot);
  const normalizedQuestionNumbers = normalizeQuestionNumbers(questionNumbers)
    ?? await discoverLegacyQuestionNumbers(resolvedLegacyReviewRoot);
  const pendingDrafts = [];
  for (const questionNumber of normalizedQuestionNumbers) {
    const draft = await readLegacyReviewFile(
      resolvedLegacyReviewRoot,
      canonicalLegacyRoot,
      questionNumber,
    );
    if (draft) pendingDrafts.push({ questionNumber, draft });
  }

  const workRoot = path.join(path.resolve(projectRoot), WORK_ROOT_RELATIVE_PATH);
  await assertRegularDirectory(workRoot, 'PREPARED_INPUT_REQUIRED');
  const preparedWorkRoots = new Map();
  for (const { questionNumber } of pendingDrafts) {
    preparedWorkRoots.set(questionNumber, await assertPreparedInput(workRoot, questionNumber));
  }
  for (const { questionNumber } of pendingDrafts) {
    await assertSafeOutputFile(path.join(preparedWorkRoots.get(questionNumber), 'legacy-draft.json'));
  }
  for (const { questionNumber, draft } of pendingDrafts) {
    await writeJsonAtomically(
      path.join(preparedWorkRoots.get(questionNumber), 'legacy-draft.json'),
      draft,
    );
  }

  const importedQuestionNumbers = pendingDrafts.map(({ questionNumber }) => questionNumber);
  return {
    importedCount: importedQuestionNumbers.length,
    questionNumbers: importedQuestionNumbers,
  };
}

function parseQuestionNumbersArgument(argumentValue) {
  if (typeof argumentValue !== 'string' || argumentValue.trim().length === 0) {
    throw createLegacyImportError('INVALID_QUESTION_SELECTION', 'Question selection is empty.');
  }
  return argumentValue.split(',').map((questionNumberText) => Number(questionNumberText.trim()));
}

async function runCli() {
  const commandArguments = process.argv.slice(2);
  let legacyReviewRoot;
  let questionNumbers;
  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--legacy-review-root') {
      legacyReviewRoot = commandArguments[argumentIndex + 1];
      argumentIndex += 1;
      continue;
    }
    if (argument === '--question-numbers') {
      questionNumbers = parseQuestionNumbersArgument(commandArguments[argumentIndex + 1]);
      argumentIndex += 1;
      continue;
    }
    throw createLegacyImportError('INVALID_ARGUMENT', 'Unknown command argument.');
  }
  const result = await importLegacyAiTrainerReviews({ legacyReviewRoot, questionNumbers });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'LEGACY_IMPORT_FAILED'}: ${error?.message ?? 'Legacy import failed.'}\n`);
    process.exitCode = 1;
  });
}
