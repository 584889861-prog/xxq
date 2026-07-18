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
const MAXIMUM_PERCENT_DECODE_ROUNDS = 10;
const LEGACY_FILE_NAME_PATTERN = /^q([0-9]{3})\.json$/u;
const LEGACY_REDACTION_TEXT = '[已移除不安全旧内容]';
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/gu;
const MARKUP_PATTERN = /<[^>]*>/gu;
const HTML_ENTITY_PATTERN = /&(?:#[0-9]+|#x[a-f0-9]+|[a-z][a-z0-9]+);/giu;
const FILE_URL_PATTERN = /\bfile:(?:\/\/|\\\\)[^\s<>"'，。；：、)）\]}】]+/giu;
const UNC_ABSOLUTE_PATH_PATTERN = /(?<!\\)\\\\[^\\\s<>"']+\\[^\s<>"'，。；：、)）\]}】]+/gu;
const WINDOWS_ABSOLUTE_PATH_PATTERN = /(?<![A-Za-z0-9+.-])[A-Za-z]:[\\/][^\s<>"'，。；：、)）\]}】]+/gu;
const POSIX_ABSOLUTE_PATH_PATTERN = /(^|[\s"'([{（【=:：])\/(?!\/)[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*\/?(?=$|[\s"',;，。；：、)）\]}】])/gu;
const PATH_TRAVERSAL_PATTERN = /\.\.[\\/][^\s<>"'，。；：、)）\]}】]*/gu;
const PERCENT_ENCODED_TOKEN_PATTERN = /[^\s<>"']*%[0-9a-f]{2}[^\s<>"']*/giu;
const PERCENT_ENCODED_SEQUENCE_PATTERN = /%[0-9a-f]{2}/iu;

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

function replaceWithAudit(value, pattern, auditCode, sanitizationNotes, fieldName, replacer) {
  let replacedUnsafeContent = false;
  const sanitizedValue = value.replace(pattern, (...replacementArguments) => {
    replacedUnsafeContent = true;
    if (replacer) return replacer(...replacementArguments);
    return LEGACY_REDACTION_TEXT;
  });
  if (replacedUnsafeContent) {
    sanitizationNotes.add(fieldName + ':' + auditCode);
  }
  return sanitizedValue;
}

function decodeRepeatedly(value) {
  let decodedValue = value;
  for (let decodeAttempt = 0; decodeAttempt < MAXIMUM_PERCENT_DECODE_ROUNDS; decodeAttempt += 1) {
    if (!PERCENT_ENCODED_SEQUENCE_PATTERN.test(decodedValue)) {
      return { decodedValue, fullyDecoded: true };
    }
    try {
      const nextDecodedValue = decodeURIComponent(decodedValue);
      if (nextDecodedValue === decodedValue) {
        return {
          decodedValue,
          fullyDecoded: !PERCENT_ENCODED_SEQUENCE_PATTERN.test(decodedValue),
        };
      }
      decodedValue = nextDecodedValue;
    } catch {
      return { decodedValue, fullyDecoded: false };
    }
  }
  return {
    decodedValue,
    fullyDecoded: !PERCENT_ENCODED_SEQUENCE_PATTERN.test(decodedValue),
  };
}

function classifyUnsafeDecodedToken(decodedToken) {
  if (/\.\.[\\/]/u.test(decodedToken)) return 'PATH_TRAVERSAL_REDACTED';
  if (/\bfile:(?:\/\/|\\\\)/iu.test(decodedToken)) return 'FILE_URL_REDACTED';
  if (/<[^>]*>/u.test(decodedToken)) return 'MARKUP_REDACTED';
  if (/&(?:#[0-9]+|#x[a-f0-9]+|[a-z][a-z0-9]+);/iu.test(decodedToken)) {
    return 'HTML_ENTITY_REDACTED';
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(decodedToken)) {
    return 'CONTROL_CHARACTER_REDACTED';
  }
  if (/(?<![A-Za-z0-9+.-])[A-Za-z]:[\\/]/u.test(decodedToken)
    || /(?<!\\)\\\\[^\\\s]+\\[^\s]+/u.test(decodedToken)
    || /(?:^|[\s"'([{（【=:：])\/(?!\/)[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*/u.test(decodedToken)) {
    return 'ABSOLUTE_PATH_REDACTED';
  }
  return null;
}

function sanitizePercentEncodedTokens(value, sanitizationNotes, fieldName) {
  return value.replace(PERCENT_ENCODED_TOKEN_PATTERN, (encodedToken) => {
    const decodeResult = decodeRepeatedly(encodedToken);
    const auditCode = classifyUnsafeDecodedToken(decodeResult.decodedValue)
      ?? (decodeResult.fullyDecoded ? null : 'PERCENT_ENCODING_REDACTED');
    if (auditCode === null) return encodedToken;
    sanitizationNotes.add(fieldName + ':' + auditCode);
    return LEGACY_REDACTION_TEXT;
  });
}

function sanitizeLegacyText(value, fieldName, sanitizationNotes) {
  if (typeof value !== 'string'
    || value.trim().length === 0
    || value.length > MAXIMUM_TEXT_LENGTH) {
    throw createLegacyImportError(
      'INVALID_LEGACY_REVIEW',
      fieldName + ' must be safe plain text.',
    );
  }

  let sanitizedValue = sanitizePercentEncodedTokens(value.trim(), sanitizationNotes, fieldName);
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    CONTROL_CHARACTER_PATTERN,
    'CONTROL_CHARACTER_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    MARKUP_PATTERN,
    'MARKUP_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    HTML_ENTITY_PATTERN,
    'HTML_ENTITY_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    FILE_URL_PATTERN,
    'FILE_URL_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    UNC_ABSOLUTE_PATH_PATTERN,
    'ABSOLUTE_PATH_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    WINDOWS_ABSOLUTE_PATH_PATTERN,
    'ABSOLUTE_PATH_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    PATH_TRAVERSAL_PATTERN,
    'PATH_TRAVERSAL_REDACTED',
    sanitizationNotes,
    fieldName,
  );
  sanitizedValue = replaceWithAudit(
    sanitizedValue,
    POSIX_ABSOLUTE_PATH_PATTERN,
    'ABSOLUTE_PATH_REDACTED',
    sanitizationNotes,
    fieldName,
    (matchedPath, pathPrefix) => pathPrefix + LEGACY_REDACTION_TEXT,
  );

  if (classifyUnsafeDecodedToken(sanitizedValue) !== null) {
    throw createLegacyImportError(
      'INVALID_LEGACY_REVIEW',
      fieldName + ' must be safe plain text.',
    );
  }
  return sanitizedValue.trim();
}

function normalizeOptionalText(value, fieldName, sanitizationNotes) {
  if (value === undefined || value === null || value === '') return null;
  return sanitizeLegacyText(value, fieldName, sanitizationNotes);
}

function normalizeTextList(value, fieldName, sanitizationNotes) {
  if (value === undefined || value === null || value === '') return [];
  const candidateItems = Array.isArray(value) ? value : [value];
  if (candidateItems.length > MAXIMUM_LIST_ITEM_COUNT) {
    throw createLegacyImportError(
      'INVALID_LEGACY_REVIEW',
      fieldName + ' must contain safe plain text.',
    );
  }
  return [...new Set(candidateItems.map((candidateItem, itemIndex) => sanitizeLegacyText(
    candidateItem,
    fieldName + '[' + itemIndex + ']',
    sanitizationNotes,
  )))];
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
  const sanitizationNotes = new Set();
  const revisedExplanation = normalizeOptionalText(
    legacyReview.revisedExplanation
      ?? legacyReview.explanation
      ?? legacyReview.analysis,
    'revisedExplanation',
    sanitizationNotes,
  );
  if (revisedExplanation === null) {
    throw createLegacyImportError('INVALID_LEGACY_REVIEW', 'Legacy review does not contain a usable explanation.');
  }
  const legacyReferenceAnswer = normalizeOptionalText(
    legacyReview.referenceAnswer ?? legacyReview.proposedAnswer ?? legacyReview.answer,
    'referenceAnswer',
    sanitizationNotes,
  );
  const ambiguityNotes = normalizeTextList(
    legacyReview.ambiguityNotes ?? legacyReview.ambiguities ?? legacyReview.warnings,
    'ambiguityNotes',
    sanitizationNotes,
  );
  const suggestedTags = normalizeTextList(
    legacyReview.suggestedTags ?? legacyReview.tags,
    'suggestedTags',
    sanitizationNotes,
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
    sanitizationNotes: [...sanitizationNotes],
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
