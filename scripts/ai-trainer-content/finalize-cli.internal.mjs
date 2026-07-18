import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import path from 'node:path';

const MINIMUM_QUESTION_NUMBER = 1;
const MAXIMUM_QUESTION_NUMBER = 500;
const QUESTION_NUMBER_WIDTH = 3;
const JSON_INDENTATION_SPACES = 2;
const LOCK_DIRECTORY_RELATIVE_PATH = 'tmp/ai-trainer-finalization-locks';
const TRANSACTION_JOURNAL_FILE_NAME = 'content.json.finalization-journal.json';
const TRANSACTION_COMMIT_FILE_NAME = 'content.json.finalization-commit.json';
const TRANSACTION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const CONTENT_HASH_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const TRANSACTION_ARTIFACT_FILE_PATTERN = /^content\.json\.([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(tmp|backup|journal\.tmp|commit\.tmp)$/u;
const ACCEPTED_FINALIZATION_FIELDS = new Set(['questionNumber', 'check', 'replace']);
const REQUIRED_FILE_OPERATION_NAMES = Object.freeze([
  'backupExisting',
  'publishTemporary',
  'removeCommittedBackup',
  'removePublishedContent',
  'removeTemporary',
  'restoreBackup',
]);

function createFinalizeQuestionError(code, message) {
  const error = new Error(`${code}: ${message}`);
  error.code = code;
  return error;
}

function attachSecondaryError(primaryError, secondaryError) {
  const existingSecondaryErrors = Array.isArray(primaryError.secondaryErrors)
    ? primaryError.secondaryErrors
    : [];
  primaryError.secondaryError = secondaryError;
  primaryError.secondaryErrors = [...existingSecondaryErrors, secondaryError];
  primaryError.rollbackErrors = primaryError.secondaryErrors;
  if (primaryError.cause === undefined) {
    primaryError.cause = secondaryError;
  } else if (primaryError.cause !== secondaryError) {
    primaryError.cause = new AggregateError(
      [primaryError.cause, secondaryError],
      'Multiple secondary failures occurred while finalizing question content',
    );
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertFinalizationOptions(finalizationOptions) {
  if (!isRecord(finalizationOptions)) {
    throw createFinalizeQuestionError('INVALID_ARGUMENT', 'finalization options are invalid');
  }
  const unknownField = Object.keys(finalizationOptions)
    .filter((fieldName) => !ACCEPTED_FINALIZATION_FIELDS.has(fieldName))
    .sort()[0];
  const {
    questionNumber,
    check = false,
    replace = false,
  } = finalizationOptions;
  if (unknownField !== undefined
    || !Number.isInteger(questionNumber)
    || questionNumber < MINIMUM_QUESTION_NUMBER
    || questionNumber > MAXIMUM_QUESTION_NUMBER
    || typeof check !== 'boolean'
    || typeof replace !== 'boolean'
    || (check && replace)) {
    throw createFinalizeQuestionError('INVALID_ARGUMENT', 'finalization options are invalid');
  }
  return { questionNumber, check, replace };
}

function assertFinalizationDependencies({
  projectRoot,
  finalizeReviewedQuestionContent,
  questionLockProvider,
  fileOperations,
  hooks,
}) {
  const hooksAreValid = isRecord(hooks)
    && [
      'afterLockAcquired',
      'afterRecovery',
      'afterRecoveryMutation',
      'afterBackupCreated',
      'afterPublish',
      'afterCommitTemporaryWritten',
    ].every((hookName) => (
      hooks[hookName] === undefined || typeof hooks[hookName] === 'function'
    ));
  if (typeof projectRoot !== 'string'
    || projectRoot.length === 0
    || typeof finalizeReviewedQuestionContent !== 'function'
    || !questionLockProvider
    || typeof questionLockProvider.acquire !== 'function'
    || !isRecord(fileOperations)
    || REQUIRED_FILE_OPERATION_NAMES.some((operationName) => (
      typeof fileOperations[operationName] !== 'function'
    ))
    || !hooksAreValid) {
    throw createFinalizeQuestionError(
      'INVALID_FINALIZATION_DEPENDENCIES',
      'finalization dependencies are invalid',
    );
  }
}

function formatQuestionDirectory(questionNumber) {
  return `q${String(questionNumber).padStart(QUESTION_NUMBER_WIDTH, '0')}`;
}

function isPathInsideRoot(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);
  return relativePath === ''
    || (!relativePath.startsWith(`..${path.sep}`)
      && relativePath !== '..'
      && !path.isAbsolute(relativePath));
}

async function resolveSafeProjectRoot(projectRoot) {
  if (typeof projectRoot !== 'string' || projectRoot.length === 0 || !path.isAbsolute(projectRoot)) {
    throw createFinalizeQuestionError('INVALID_PROJECT_ROOT', 'project root is invalid');
  }
  let projectRootStatistics;
  try {
    projectRootStatistics = await lstat(projectRoot);
  } catch {
    throw createFinalizeQuestionError('INVALID_PROJECT_ROOT', 'project root is unavailable');
  }
  if (!projectRootStatistics.isDirectory() || projectRootStatistics.isSymbolicLink()) {
    throw createFinalizeQuestionError('INVALID_PROJECT_ROOT', 'project root is unsafe');
  }
  try {
    return await realpath(projectRoot);
  } catch {
    throw createFinalizeQuestionError('INVALID_PROJECT_ROOT', 'project root is unavailable');
  }
}

async function inspectSafeDirectory(
  directoryPath,
  resolvedProjectRoot,
  errorCode = 'UNSAFE_FINALIZATION_PATH',
) {
  let directoryStatistics;
  try {
    directoryStatistics = await lstat(directoryPath);
  } catch {
    throw createFinalizeQuestionError(errorCode, 'required directory is unavailable');
  }
  if (!directoryStatistics.isDirectory() || directoryStatistics.isSymbolicLink()) {
    throw createFinalizeQuestionError(errorCode, 'directory chain contains an unsafe node');
  }
  let resolvedDirectoryPath;
  try {
    resolvedDirectoryPath = await realpath(directoryPath);
  } catch {
    throw createFinalizeQuestionError(errorCode, 'directory cannot be resolved safely');
  }
  if (!isPathInsideRoot(resolvedProjectRoot, resolvedDirectoryPath)) {
    throw createFinalizeQuestionError(errorCode, 'directory escapes the project root');
  }
}

async function assertSafeDirectoryChain(
  resolvedProjectRoot,
  relativeDirectoryPath,
  errorCode = 'UNSAFE_FINALIZATION_PATH',
) {
  let currentDirectoryPath = resolvedProjectRoot;
  for (const directorySegment of relativeDirectoryPath.split('/').filter(Boolean)) {
    currentDirectoryPath = path.join(currentDirectoryPath, directorySegment);
    await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot, errorCode);
  }
}

async function ensureSafeDirectoryChain(
  resolvedProjectRoot,
  relativeDirectoryPath,
  errorCode,
) {
  let currentDirectoryPath = resolvedProjectRoot;
  for (const directorySegment of relativeDirectoryPath.split('/').filter(Boolean)) {
    currentDirectoryPath = path.join(currentDirectoryPath, directorySegment);
    try {
      await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot, errorCode);
      continue;
    } catch (error) {
      try {
        await lstat(currentDirectoryPath);
        throw error;
      } catch (inspectionError) {
        if (inspectionError?.code !== 'ENOENT') throw error;
      }
    }
    try {
      await mkdir(currentDirectoryPath, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== 'EEXIST') {
        throw createFinalizeQuestionError(errorCode, 'safe directory could not be created');
      }
    }
    await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot, errorCode);
  }
}

async function inspectExistingLockNode(lockNodePath, resolvedProjectRoot) {
  let lockNodeStatistics;
  try {
    lockNodeStatistics = await lstat(lockNodePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw createFinalizeQuestionError(
      'FINALIZATION_LOCK_FAILED',
      'finalization lock node cannot be inspected safely',
    );
  }
  if (!lockNodeStatistics.isDirectory() || lockNodeStatistics.isSymbolicLink()) {
    throw createFinalizeQuestionError(
      'FINALIZATION_LOCK_FAILED',
      'finalization lock node is unsafe',
    );
  }
  let resolvedLockNodePath;
  try {
    resolvedLockNodePath = await realpath(lockNodePath);
  } catch {
    throw createFinalizeQuestionError(
      'FINALIZATION_LOCK_FAILED',
      'finalization lock node cannot be resolved safely',
    );
  }
  if (!isPathInsideRoot(resolvedProjectRoot, resolvedLockNodePath)) {
    throw createFinalizeQuestionError(
      'FINALIZATION_LOCK_FAILED',
      'finalization lock node escapes the project root',
    );
  }
  return true;
}

async function acquireQuestionFinalizationLock(
  resolvedProjectRoot,
  questionDirectory,
  questionLockProvider,
) {
  await ensureSafeDirectoryChain(
    resolvedProjectRoot,
    LOCK_DIRECTORY_RELATIVE_PATH,
    'FINALIZATION_LOCK_FAILED',
  );
  await assertSafeDirectoryChain(
    resolvedProjectRoot,
    LOCK_DIRECTORY_RELATIVE_PATH,
    'FINALIZATION_LOCK_FAILED',
  );
  const lockTargetPath = path.join(
    resolvedProjectRoot,
    ...LOCK_DIRECTORY_RELATIVE_PATH.split('/'),
    questionDirectory,
  );
  const mainLockNodePath = `${lockTargetPath}.lock`;
  const guardLockNodePath = `${lockTargetPath}.acquisition.lock`;
  await inspectExistingLockNode(mainLockNodePath, resolvedProjectRoot);
  await inspectExistingLockNode(guardLockNodePath, resolvedProjectRoot);

  const questionLock = await questionLockProvider.acquire({ lockTargetPath });
  try {
    await assertSafeDirectoryChain(
      resolvedProjectRoot,
      LOCK_DIRECTORY_RELATIVE_PATH,
      'FINALIZATION_LOCK_FAILED',
    );
    const mainLockExists = await inspectExistingLockNode(
      mainLockNodePath,
      resolvedProjectRoot,
    );
    if (!mainLockExists) {
      throw createFinalizeQuestionError(
        'FINALIZATION_LOCK_COMPROMISED',
        'acquired finalization lock node disappeared',
      );
    }
    questionLock.assertHealthy();
    return questionLock;
  } catch (primaryError) {
    try {
      await questionLock.release();
    } catch (secondaryError) {
      attachSecondaryError(primaryError, secondaryError);
    }
    throw primaryError;
  }
}

async function readSafeRegularFile({
  resolvedProjectRoot,
  relativePath,
  missingErrorCode,
  optional = false,
}) {
  const parentRelativePath = path.posix.dirname(relativePath);
  await assertSafeDirectoryChain(resolvedProjectRoot, parentRelativePath);
  const unresolvedFilePath = path.join(resolvedProjectRoot, ...relativePath.split('/'));
  let fileStatistics;
  try {
    fileStatistics = await lstat(unresolvedFilePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      if (optional) return null;
      throw createFinalizeQuestionError(missingErrorCode, 'required document is unavailable');
    }
    throw createFinalizeQuestionError(
      'UNSAFE_FINALIZATION_PATH',
      'document path cannot be inspected safely',
    );
  }
  if (!fileStatistics.isFile() || fileStatistics.isSymbolicLink()) {
    throw createFinalizeQuestionError(
      'UNSAFE_FINALIZATION_PATH',
      'document must be a regular non-symbolic-link file',
    );
  }
  let resolvedFilePath;
  try {
    resolvedFilePath = await realpath(unresolvedFilePath);
  } catch {
    throw createFinalizeQuestionError(
      'UNSAFE_FINALIZATION_PATH',
      'document path cannot be resolved safely',
    );
  }
  if (!isPathInsideRoot(resolvedProjectRoot, resolvedFilePath)) {
    throw createFinalizeQuestionError(
      'UNSAFE_FINALIZATION_PATH',
      'document path escapes the project root',
    );
  }
  try {
    return await readFile(resolvedFilePath, 'utf8');
  } catch {
    throw createFinalizeQuestionError(
      'UNSAFE_FINALIZATION_PATH',
      'document cannot be read safely',
    );
  }
}

async function readJsonDocument(options) {
  const documentBytes = await readSafeRegularFile(options);
  if (documentBytes === null) return null;
  try {
    return JSON.parse(documentBytes);
  } catch {
    throw createFinalizeQuestionError(options.invalidJsonErrorCode, 'document is not valid JSON');
  }
}

async function readWorkflowDocuments(resolvedProjectRoot, questionDirectory) {
  const preparedQuestionRoot = `tmp/ai-trainer-content-work/${questionDirectory}`;
  const formalQuestionRoot = `data/ai-trainer-content/questions/${questionDirectory}`;
  const [questionInput, analysisDocument, independentAnswerDocument, reviewDocument] = await Promise.all([
    readJsonDocument({
      resolvedProjectRoot,
      relativePath: `${preparedQuestionRoot}/input.json`,
      missingErrorCode: 'MISSING_QUESTION_INPUT',
      invalidJsonErrorCode: 'INVALID_QUESTION_INPUT_JSON',
    }),
    readJsonDocument({
      resolvedProjectRoot,
      relativePath: `${formalQuestionRoot}/analysis.json`,
      missingErrorCode: 'MISSING_ANALYSIS_DOCUMENT',
      invalidJsonErrorCode: 'INVALID_ANALYSIS_DOCUMENT_JSON',
    }),
    readJsonDocument({
      resolvedProjectRoot,
      relativePath: `${formalQuestionRoot}/reviewer-independent-answer.json`,
      missingErrorCode: 'MISSING_INDEPENDENT_ANSWER',
      invalidJsonErrorCode: 'INVALID_INDEPENDENT_ANSWER_JSON',
    }),
    readJsonDocument({
      resolvedProjectRoot,
      relativePath: `${formalQuestionRoot}/review.json`,
      missingErrorCode: 'MISSING_REVIEW_DOCUMENT',
      invalidJsonErrorCode: 'INVALID_REVIEW_DOCUMENT_JSON',
    }),
  ]);
  const adjudicationDocument = await readJsonDocument({
    resolvedProjectRoot,
    relativePath: `${formalQuestionRoot}/adjudication.json`,
    missingErrorCode: 'MISSING_ADJUDICATION_DOCUMENT',
    invalidJsonErrorCode: 'INVALID_ADJUDICATION_DOCUMENT_JSON',
    optional: true,
  });
  return {
    questionInput,
    analysisDocument,
    independentAnswerDocument,
    reviewDocument,
    adjudicationDocument,
  };
}

function serializeContentDocument(contentDocument) {
  return `${JSON.stringify(contentDocument, null, JSON_INDENTATION_SPACES)}\n`;
}

function createResult(questionNumber, action, contentDocument) {
  return {
    questionNumber,
    action,
    status: contentDocument.status,
    finalAnswer: contentDocument.finalAnswer,
  };
}

async function readExistingContent(resolvedProjectRoot, formalQuestionRoot) {
  return readSafeRegularFile({
    resolvedProjectRoot,
    relativePath: `${formalQuestionRoot}/content.json`,
    missingErrorCode: 'CONTENT_MISSING',
    optional: true,
  });
}

function assertReplacementAnchor(existingContentBytes, expectedContentDocument) {
  let existingContentDocument;
  try {
    existingContentDocument = JSON.parse(existingContentBytes);
  } catch {
    throw createFinalizeQuestionError(
      'CONTENT_REPLACEMENT_ANCHOR_MISMATCH',
      'existing content does not expose a valid immutable input anchor',
    );
  }
  if (existingContentDocument?.questionNumber !== expectedContentDocument.questionNumber
    || existingContentDocument?.inputContentHash !== expectedContentDocument.inputContentHash) {
    throw createFinalizeQuestionError(
      'CONTENT_REPLACEMENT_ANCHOR_MISMATCH',
      'existing content belongs to another immutable question input',
    );
  }
}

export const NATIVE_FINALIZATION_FILE_OPERATIONS = Object.freeze({
  backupExisting: (sourcePath, backupPath) => link(sourcePath, backupPath),
  publishTemporary: (temporaryPath, outputPath) => rename(temporaryPath, outputPath),
  removeCommittedBackup: (backupPath) => rm(backupPath),
  removePublishedContent: (outputPath) => rm(outputPath, { force: true }),
  removeTemporary: (temporaryPath) => rm(temporaryPath, { force: true }),
  restoreBackup: (backupPath, outputPath) => rename(backupPath, outputPath),
});

function computeContentBytesHash(contentBytes) {
  return `sha256:${createHash('sha256').update(contentBytes, 'utf8').digest('hex')}`;
}

function appendResultWarning(result, warningCode) {
  const existingWarnings = Array.isArray(result.warnings) ? result.warnings : [];
  if (!existingWarnings.includes(warningCode)) {
    result.warnings = [...existingWarnings, warningCode];
  }
}

function createRecoveryLeaseGuard(questionLock, afterRecoveryMutation) {
  return Object.freeze({
    assertHealthy() {
      questionLock.assertHealthy();
    },
    async read(readOperation) {
      questionLock.assertHealthy();
      const result = await readOperation();
      questionLock.assertHealthy();
      return result;
    },
    async mutate(mutationName, mutationOperation) {
      questionLock.assertHealthy();
      const result = await mutationOperation();
      if (afterRecoveryMutation) await afterRecoveryMutation(mutationName);
      questionLock.assertHealthy();
      return result;
    },
  });
}

function isRecoveryControlError(error) {
  return error?.code === 'CONTENT_TRANSACTION_RECOVERY_FAILED'
    || error?.code === 'FINALIZATION_LOCK_COMPROMISED';
}

async function writeSynchronizedFile({ filePath, contentBytes, fileOperations }) {
  let temporaryFileHandle;
  try {
    temporaryFileHandle = await open(filePath, 'wx', 0o600);
    await temporaryFileHandle.writeFile(contentBytes, 'utf8');
    await temporaryFileHandle.sync();
    await temporaryFileHandle.close();
    return filePath;
  } catch (cause) {
    if (temporaryFileHandle !== undefined) {
      await temporaryFileHandle.close().catch(() => {});
    }
    const primaryError = createFinalizeQuestionError(
      'CONTENT_WRITE_FAILED',
      'temporary content could not be written safely',
    );
    primaryError.cause = cause;
    try {
      await fileOperations.removeTemporary(filePath);
    } catch (cleanupError) {
      attachSecondaryError(primaryError, cleanupError);
    }
    throw primaryError;
  }
}

function createTransactionRecord({
  transactionId,
  questionNumber,
  inputContentHash,
  operation,
  originalContentBytes,
  expectedContentBytes,
}) {
  return {
    schemaVersion: 1,
    status: 'pending',
    transactionId,
    questionNumber,
    inputContentHash,
    operation,
    originalContentSha256: originalContentBytes === null
      ? null
      : computeContentBytesHash(originalContentBytes),
    candidateContentSha256: computeContentBytesHash(expectedContentBytes),
    temporaryFileName: `content.json.${transactionId}.tmp`,
    backupFileName: operation === 'replace'
      ? `content.json.${transactionId}.backup`
      : null,
    journalTemporaryFileName: `content.json.${transactionId}.journal.tmp`,
    commitTemporaryFileName: `content.json.${transactionId}.commit.tmp`,
  };
}

function serializeTransactionRecord(transactionRecord) {
  return `${JSON.stringify(transactionRecord, null, JSON_INDENTATION_SPACES)}\n`;
}

function assertTransactionRecord(transactionRecord, {
  expectedStatus,
  questionNumber,
}) {
  const transactionId = transactionRecord?.transactionId;
  const operation = transactionRecord?.operation;
  const transactionIsValid = isRecord(transactionRecord)
    && transactionRecord.schemaVersion === 1
    && transactionRecord.status === expectedStatus
    && typeof transactionId === 'string'
    && TRANSACTION_ID_PATTERN.test(transactionId)
    && transactionRecord.questionNumber === questionNumber
    && CONTENT_HASH_PATTERN.test(transactionRecord.inputContentHash ?? '')
    && ['create', 'replace'].includes(operation)
    && (operation === 'create'
      ? transactionRecord.originalContentSha256 === null
      : CONTENT_HASH_PATTERN.test(transactionRecord.originalContentSha256 ?? ''))
    && CONTENT_HASH_PATTERN.test(transactionRecord.candidateContentSha256 ?? '')
    && transactionRecord.temporaryFileName === `content.json.${transactionId}.tmp`
    && transactionRecord.backupFileName === (operation === 'replace'
      ? `content.json.${transactionId}.backup`
      : null)
    && transactionRecord.journalTemporaryFileName
      === `content.json.${transactionId}.journal.tmp`
    && transactionRecord.commitTemporaryFileName
      === `content.json.${transactionId}.commit.tmp`;
  if (!transactionIsValid) {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'finalization transaction metadata is invalid',
    );
  }
  return transactionRecord;
}

function transactionCoreMatches(leftRecord, rightRecord) {
  const { status: leftStatus, ...leftCore } = leftRecord;
  const { status: rightStatus, ...rightCore } = rightRecord;
  return leftStatus !== rightStatus
    && JSON.stringify(leftCore) === JSON.stringify(rightCore);
}

async function readOptionalSafeArtifact({
  resolvedProjectRoot,
  formalQuestionPath,
  fileName,
}) {
  const artifactPath = path.join(formalQuestionPath, fileName);
  let artifactStatistics;
  try {
    artifactStatistics = await lstat(artifactPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact cannot be inspected safely',
    );
  }
  if (!artifactStatistics.isFile() || artifactStatistics.isSymbolicLink()) {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact must be a regular non-symbolic-link file',
    );
  }
  let resolvedArtifactPath;
  try {
    resolvedArtifactPath = await realpath(artifactPath);
  } catch {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact cannot be resolved safely',
    );
  }
  if (!isPathInsideRoot(resolvedProjectRoot, resolvedArtifactPath)) {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact escapes the project root',
    );
  }
  try {
    return await readFile(resolvedArtifactPath, 'utf8');
  } catch {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact cannot be read safely',
    );
  }
}

async function readOptionalTransactionRecord({
  resolvedProjectRoot,
  formalQuestionPath,
  fileName,
  expectedStatus,
  questionNumber,
}) {
  const recordBytes = await readOptionalSafeArtifact({
    resolvedProjectRoot,
    formalQuestionPath,
    fileName,
  });
  if (recordBytes === null) return null;
  let transactionRecord;
  try {
    transactionRecord = JSON.parse(recordBytes);
  } catch {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction metadata is not valid JSON',
    );
  }
  return assertTransactionRecord(transactionRecord, { expectedStatus, questionNumber });
}

async function removeSafeArtifactIfPresent({
  resolvedProjectRoot,
  formalQuestionPath,
  fileName,
  recoveryLeaseGuard,
}) {
  const existingBytes = await recoveryLeaseGuard.read(() => readOptionalSafeArtifact({
    resolvedProjectRoot,
    formalQuestionPath,
    fileName,
  }));
  if (existingBytes === null) return;
  try {
    await recoveryLeaseGuard.mutate(
      'remove-transaction-artifact',
      () => rm(path.join(formalQuestionPath, fileName), { force: true }),
    );
  } catch (cause) {
    if (isRecoveryControlError(cause)) throw cause;
    const recoveryError = createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifact could not be removed safely',
    );
    recoveryError.cause = cause;
    throw recoveryError;
  }
}

async function listTransactionArtifactNames(formalQuestionPath) {
  let directoryEntries;
  try {
    directoryEntries = await readdir(formalQuestionPath, { withFileTypes: true });
  } catch (cause) {
    const recoveryError = createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'transaction artifacts could not be enumerated safely',
    );
    recoveryError.cause = cause;
    throw recoveryError;
  }
  const artifactNames = [];
  for (const directoryEntry of directoryEntries) {
    if (!TRANSACTION_ARTIFACT_FILE_PATTERN.test(directoryEntry.name)) continue;
    if (!directoryEntry.isFile() || directoryEntry.isSymbolicLink()) {
      throw createFinalizeQuestionError(
        'CONTENT_TRANSACTION_RECOVERY_FAILED',
        'orphan transaction artifact is unsafe',
      );
    }
    artifactNames.push(directoryEntry.name);
  }
  return artifactNames.sort();
}

async function cleanupOrphanTransactionArtifacts({
  resolvedProjectRoot,
  formalQuestionRoot,
  formalQuestionPath,
  fileOperations,
  recoveryLeaseGuard,
  excludedFileNames = new Set(),
}) {
  const orphanArtifactNames = (await recoveryLeaseGuard.read(
    () => listTransactionArtifactNames(formalQuestionPath),
  ))
    .filter((fileName) => !excludedFileNames.has(fileName));
  const orphanBackupNames = orphanArtifactNames.filter((fileName) => fileName.endsWith('.backup'));
  const contentBytes = await recoveryLeaseGuard.read(
    () => readExistingContent(resolvedProjectRoot, formalQuestionRoot),
  );
  recoveryLeaseGuard.assertHealthy();
  if (contentBytes === null && orphanBackupNames.length > 1) {
    throw createFinalizeQuestionError(
      'CONTENT_TRANSACTION_RECOVERY_FAILED',
      'multiple orphan backups make recovery ambiguous',
    );
  }
  if (contentBytes === null && orphanBackupNames.length === 1) {
    const orphanBackupName = orphanBackupNames[0];
    await recoveryLeaseGuard.read(() => readOptionalSafeArtifact({
      resolvedProjectRoot,
      formalQuestionPath,
      fileName: orphanBackupName,
    }));
    try {
      await recoveryLeaseGuard.mutate(
        'restore-orphan-backup',
        () => fileOperations.restoreBackup(
          path.join(formalQuestionPath, orphanBackupName),
          path.join(formalQuestionPath, 'content.json'),
        ),
      );
    } catch (cause) {
      if (isRecoveryControlError(cause)) throw cause;
      const recoveryError = createFinalizeQuestionError(
        'CONTENT_TRANSACTION_RECOVERY_FAILED',
        'orphan transaction backup could not be restored safely',
      );
      recoveryError.cause = cause;
      throw recoveryError;
    }
  }
  for (const orphanArtifactName of orphanArtifactNames) {
    if (contentBytes === null && orphanArtifactName === orphanBackupNames[0]) continue;
    await removeSafeArtifactIfPresent({
      resolvedProjectRoot,
      formalQuestionPath,
      fileName: orphanArtifactName,
      recoveryLeaseGuard,
    });
  }
}

async function cleanupCommittedRecoveryArtifacts({
  resolvedProjectRoot,
  formalQuestionPath,
  transactionRecord,
  recoveryLeaseGuard,
}) {
  for (const fileName of [
    transactionRecord.temporaryFileName,
    transactionRecord.backupFileName,
    transactionRecord.journalTemporaryFileName,
    transactionRecord.commitTemporaryFileName,
    TRANSACTION_JOURNAL_FILE_NAME,
    TRANSACTION_COMMIT_FILE_NAME,
  ].filter(Boolean)) {
    await removeSafeArtifactIfPresent({
      resolvedProjectRoot,
      formalQuestionPath,
      fileName,
      recoveryLeaseGuard,
    });
  }
}

async function recoverQuestionContentTransaction({
  resolvedProjectRoot,
  questionNumber,
  questionDirectory,
  questionLock,
  fileOperations,
  hooks,
}) {
  const recoveryLeaseGuard = createRecoveryLeaseGuard(
    questionLock,
    hooks.afterRecoveryMutation,
  );
  const formalQuestionRoot = `data/ai-trainer-content/questions/${questionDirectory}`;
  await recoveryLeaseGuard.read(
    () => assertSafeDirectoryChain(resolvedProjectRoot, formalQuestionRoot),
  );
  const formalQuestionPath = path.join(
    resolvedProjectRoot,
    ...formalQuestionRoot.split('/'),
  );
  const journalRecord = await recoveryLeaseGuard.read(() => readOptionalTransactionRecord({
    resolvedProjectRoot,
    formalQuestionPath,
    fileName: TRANSACTION_JOURNAL_FILE_NAME,
    expectedStatus: 'pending',
    questionNumber,
  }));
  const commitRecord = await recoveryLeaseGuard.read(() => readOptionalTransactionRecord({
    resolvedProjectRoot,
    formalQuestionPath,
    fileName: TRANSACTION_COMMIT_FILE_NAME,
    expectedStatus: 'committed',
    questionNumber,
  }));

  recoveryLeaseGuard.assertHealthy();
  if (commitRecord) {
    if (journalRecord && !transactionCoreMatches(journalRecord, commitRecord)) {
      throw createFinalizeQuestionError(
        'CONTENT_TRANSACTION_RECOVERY_FAILED',
        'transaction journal and commit marker disagree',
      );
    }
    const committedContentBytes = await recoveryLeaseGuard.read(
      () => readExistingContent(resolvedProjectRoot, formalQuestionRoot),
    );
    if (committedContentBytes === null
      || computeContentBytesHash(committedContentBytes)
        !== commitRecord.candidateContentSha256) {
      throw createFinalizeQuestionError(
        'CONTENT_TRANSACTION_RECOVERY_FAILED',
        'committed transaction content cannot be verified',
      );
    }
    await cleanupCommittedRecoveryArtifacts({
      resolvedProjectRoot,
      formalQuestionPath,
      transactionRecord: commitRecord,
      recoveryLeaseGuard,
    });
    await cleanupOrphanTransactionArtifacts({
      resolvedProjectRoot,
      formalQuestionRoot,
      formalQuestionPath,
      fileOperations,
      recoveryLeaseGuard,
    });
    recoveryLeaseGuard.assertHealthy();
    if (hooks.afterRecovery) await hooks.afterRecovery();
    recoveryLeaseGuard.assertHealthy();
    return;
  }

  if (journalRecord) {
    const contentPath = path.join(formalQuestionPath, 'content.json');
    const backupPath = journalRecord.backupFileName
      ? path.join(formalQuestionPath, journalRecord.backupFileName)
      : null;
    const currentContentBytes = await recoveryLeaseGuard.read(
      () => readExistingContent(resolvedProjectRoot, formalQuestionRoot),
    );
    const currentContentHash = currentContentBytes === null
      ? null
      : computeContentBytesHash(currentContentBytes);
    const backupBytes = journalRecord.backupFileName
      ? await recoveryLeaseGuard.read(() => readOptionalSafeArtifact({
        resolvedProjectRoot,
        formalQuestionPath,
        fileName: journalRecord.backupFileName,
      }))
      : null;
    const backupHash = backupBytes === null ? null : computeContentBytesHash(backupBytes);

    recoveryLeaseGuard.assertHealthy();
    try {
      if (journalRecord.operation === 'create') {
        if (currentContentHash === journalRecord.candidateContentSha256) {
          await recoveryLeaseGuard.mutate(
            'remove-pending-created-content',
            () => fileOperations.removePublishedContent(contentPath),
          );
        } else if (currentContentHash !== null) {
          throw createFinalizeQuestionError(
            'CONTENT_TRANSACTION_RECOVERY_FAILED',
            'pending create content has an unknown hash',
          );
        }
      } else if (currentContentHash === journalRecord.candidateContentSha256) {
        if (backupHash !== journalRecord.originalContentSha256) {
          throw createFinalizeQuestionError(
            'CONTENT_TRANSACTION_RECOVERY_FAILED',
            'pending replacement backup cannot restore original bytes',
          );
        }
        await recoveryLeaseGuard.mutate(
          'restore-pending-replacement-backup',
          () => fileOperations.restoreBackup(backupPath, contentPath),
        );
      } else if (currentContentHash === journalRecord.originalContentSha256) {
        if (backupHash !== null && backupHash !== journalRecord.originalContentSha256) {
          throw createFinalizeQuestionError(
            'CONTENT_TRANSACTION_RECOVERY_FAILED',
            'pending replacement backup hash is inconsistent',
          );
        }
        if (backupHash !== null) {
          await recoveryLeaseGuard.mutate(
            'remove-pending-replacement-backup',
            () => fileOperations.removeCommittedBackup(backupPath),
          );
        }
      } else if (currentContentHash === null
        && backupHash === journalRecord.originalContentSha256) {
        await recoveryLeaseGuard.mutate(
          'restore-missing-pending-replacement-content',
          () => fileOperations.restoreBackup(backupPath, contentPath),
        );
      } else {
        throw createFinalizeQuestionError(
          'CONTENT_TRANSACTION_RECOVERY_FAILED',
          'pending replacement state cannot be recovered safely',
        );
      }
    } catch (error) {
      if (isRecoveryControlError(error)) throw error;
      const recoveryError = createFinalizeQuestionError(
        'CONTENT_TRANSACTION_RECOVERY_FAILED',
        'pending transaction rollback failed',
      );
      recoveryError.cause = error;
      throw recoveryError;
    }

    for (const fileName of [
      journalRecord.temporaryFileName,
      journalRecord.backupFileName,
      journalRecord.journalTemporaryFileName,
      journalRecord.commitTemporaryFileName,
      TRANSACTION_JOURNAL_FILE_NAME,
    ].filter(Boolean)) {
      await removeSafeArtifactIfPresent({
        resolvedProjectRoot,
        formalQuestionPath,
        fileName,
        recoveryLeaseGuard,
      });
    }
  }

  recoveryLeaseGuard.assertHealthy();
  await cleanupOrphanTransactionArtifacts({
    resolvedProjectRoot,
    formalQuestionRoot,
    formalQuestionPath,
    fileOperations,
    recoveryLeaseGuard,
  });
  recoveryLeaseGuard.assertHealthy();
  if (hooks.afterRecovery) await hooks.afterRecovery();
  recoveryLeaseGuard.assertHealthy();
}

async function revalidateFinalizationState({
  resolvedProjectRoot,
  questionDirectory,
  formalQuestionRoot,
  expectedContentBytes,
  finalizeReviewedQuestionContent,
  questionLock,
  mismatchErrorCode,
}) {
  questionLock.assertHealthy();
  const currentWorkflowDocuments = await readWorkflowDocuments(
    resolvedProjectRoot,
    questionDirectory,
  );
  questionLock.assertHealthy();
  const currentContentDocument = finalizeReviewedQuestionContent(currentWorkflowDocuments);
  questionLock.assertHealthy();
  const currentExpectedContentBytes = serializeContentDocument(currentContentDocument);
  const publishedContentBytes = await readExistingContent(
    resolvedProjectRoot,
    formalQuestionRoot,
  );
  questionLock.assertHealthy();
  if (currentExpectedContentBytes !== expectedContentBytes
    || publishedContentBytes !== expectedContentBytes) {
    throw createFinalizeQuestionError(
      mismatchErrorCode,
      'content bytes differ from the locked deterministic result',
    );
  }
  return currentContentDocument;
}

async function rollbackPendingTransaction({
  primaryError,
  contentPath,
  temporaryPath,
  backupPath,
  journalPath,
  journalTemporaryPath,
  commitTemporaryPath,
  replace,
  transactionState,
  fileOperations,
}) {
  let rollbackSucceeded = true;
  if (replace && transactionState.published && transactionState.backedUp) {
    try {
      await fileOperations.restoreBackup(backupPath, contentPath);
      transactionState.published = false;
      transactionState.backedUp = false;
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
      rollbackSucceeded = false;
    }
  } else if (!replace && transactionState.published) {
    try {
      await fileOperations.removePublishedContent(contentPath);
      transactionState.published = false;
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
      rollbackSucceeded = false;
    }
  } else if (replace && transactionState.backedUp) {
    try {
      await fileOperations.removeCommittedBackup(backupPath);
      transactionState.backedUp = false;
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
      rollbackSucceeded = false;
    }
  }
  if (transactionState.temporaryExists) {
    try {
      await fileOperations.removeTemporary(temporaryPath);
      transactionState.temporaryExists = false;
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
      rollbackSucceeded = false;
    }
  }
  for (const metadataTemporaryPath of [journalTemporaryPath, commitTemporaryPath]) {
    if (!metadataTemporaryPath) continue;
    try {
      await fileOperations.removeTemporary(metadataTemporaryPath);
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
      rollbackSucceeded = false;
    }
  }
  if (transactionState.journalExists && rollbackSucceeded) {
    try {
      await rm(journalPath, { force: true });
      transactionState.journalExists = false;
    } catch (rollbackError) {
      attachSecondaryError(primaryError, rollbackError);
    }
  }
}

async function cleanupCommittedTransaction({
  formalQuestionPath,
  transactionRecord,
  transactionState,
  commitTemporaryPath,
  fileOperations,
}) {
  let cleanupFailed = false;
  try {
    await fileOperations.removeTemporary(commitTemporaryPath);
  } catch {
    cleanupFailed = true;
  }
  if (!cleanupFailed && transactionState.backedUp) {
    try {
      await fileOperations.removeCommittedBackup(
        path.join(formalQuestionPath, transactionRecord.backupFileName),
      );
      transactionState.backedUp = false;
    } catch {
      cleanupFailed = true;
    }
  }
  if (!cleanupFailed && transactionState.journalExists) {
    try {
      await rm(path.join(formalQuestionPath, TRANSACTION_JOURNAL_FILE_NAME));
      transactionState.journalExists = false;
    } catch {
      cleanupFailed = true;
    }
  }
  if (!cleanupFailed && transactionState.commitExists) {
    try {
      await rm(path.join(formalQuestionPath, TRANSACTION_COMMIT_FILE_NAME));
      transactionState.commitExists = false;
    } catch {
      cleanupFailed = true;
    }
  }
  if (cleanupFailed) {
    return ['CONTENT_TRANSACTION_CLEANUP_FAILED'];
  }
  return [];
}

async function publishContentTransaction({
  resolvedProjectRoot,
  questionNumber,
  questionDirectory,
  formalQuestionRoot,
  originalContentBytes,
  expectedContentBytes,
  expectedContentDocument,
  replace,
  finalizeReviewedQuestionContent,
  questionLock,
  fileOperations,
  hooks,
}) {
  const formalQuestionPath = path.join(
    resolvedProjectRoot,
    ...formalQuestionRoot.split('/'),
  );
  const contentPath = path.join(formalQuestionPath, 'content.json');
  const transactionId = randomUUID();
  const temporaryPath = path.join(
    formalQuestionPath,
    `content.json.${transactionId}.tmp`,
  );
  const backupPath = path.join(
    formalQuestionPath,
    `content.json.${transactionId}.backup`,
  );
  const journalPath = path.join(formalQuestionPath, TRANSACTION_JOURNAL_FILE_NAME);
  const commitPath = path.join(formalQuestionPath, TRANSACTION_COMMIT_FILE_NAME);
  const journalTemporaryPath = path.join(
    formalQuestionPath,
    `content.json.${transactionId}.journal.tmp`,
  );
  const commitTemporaryPath = path.join(
    formalQuestionPath,
    `content.json.${transactionId}.commit.tmp`,
  );
  const transactionRecord = createTransactionRecord({
    transactionId,
    questionNumber,
    inputContentHash: expectedContentDocument.inputContentHash,
    operation: replace ? 'replace' : 'create',
    originalContentBytes,
    expectedContentBytes,
  });
  const transactionState = {
    temporaryExists: false,
    backedUp: false,
    published: false,
    journalExists: false,
    commitExists: false,
    committed: false,
  };

  try {
    questionLock.assertHealthy();
    await assertSafeDirectoryChain(resolvedProjectRoot, formalQuestionRoot);
    await writeSynchronizedFile({
      filePath: temporaryPath,
      contentBytes: expectedContentBytes,
      fileOperations,
    });
    transactionState.temporaryExists = true;
    questionLock.assertHealthy();

    const currentContentBytes = await readExistingContent(
      resolvedProjectRoot,
      formalQuestionRoot,
    );
    if (currentContentBytes !== originalContentBytes) {
      throw createFinalizeQuestionError(
        'CONTENT_DRIFT',
        'existing content changed while the finalization lock was held',
      );
    }
    await writeSynchronizedFile({
      filePath: journalTemporaryPath,
      contentBytes: serializeTransactionRecord(transactionRecord),
      fileOperations,
    });
    await link(journalTemporaryPath, journalPath);
    transactionState.journalExists = true;
    await fileOperations.removeTemporary(journalTemporaryPath);
    if (replace) {
      assertReplacementAnchor(currentContentBytes, expectedContentDocument);
      await fileOperations.backupExisting(contentPath, backupPath);
      transactionState.backedUp = true;
      await hooks.afterBackupCreated?.();
    }
    questionLock.assertHealthy();

    await fileOperations.publishTemporary(temporaryPath, contentPath);
    transactionState.published = true;
    transactionState.temporaryExists = false;
    await hooks.afterPublish?.();
    questionLock.assertHealthy();

    const revalidatedContentDocument = await revalidateFinalizationState({
      resolvedProjectRoot,
      questionDirectory,
      formalQuestionRoot,
      expectedContentBytes,
      finalizeReviewedQuestionContent,
      questionLock,
      mismatchErrorCode: 'CONTENT_WRITE_VERIFICATION_FAILED',
    });
    const action = replace ? 'replaced' : 'created';
    const result = createResult(questionNumber, action, revalidatedContentDocument);
    questionLock.assertHealthy();
    const committedRecord = { ...transactionRecord, status: 'committed' };
    await writeSynchronizedFile({
      filePath: commitTemporaryPath,
      contentBytes: serializeTransactionRecord(committedRecord),
      fileOperations,
    });
    if (hooks.afterCommitTemporaryWritten) await hooks.afterCommitTemporaryWritten();
    questionLock.assertHealthy();
    await link(commitTemporaryPath, commitPath);
    transactionState.commitExists = true;
    transactionState.committed = true;
    const cleanupWarnings = await cleanupCommittedTransaction({
      formalQuestionPath,
      transactionRecord,
      transactionState,
      commitTemporaryPath,
      fileOperations,
    });
    for (const warningCode of cleanupWarnings) appendResultWarning(result, warningCode);
    return { result, publicationCommitted: true };
  } catch (primaryError) {
    if (transactionState.committed) {
      const committedResult = createResult(
        questionNumber,
        replace ? 'replaced' : 'created',
        expectedContentDocument,
      );
      appendResultWarning(committedResult, 'CONTENT_TRANSACTION_CLEANUP_FAILED');
      return { result: committedResult, publicationCommitted: true };
    }
    await rollbackPendingTransaction({
      primaryError,
      contentPath,
      temporaryPath,
      backupPath,
      journalPath,
      journalTemporaryPath,
      commitTemporaryPath,
      replace,
      transactionState,
      fileOperations,
    });
    throw primaryError;
  }
}

async function finalizeQuestionWhileLocked({
  resolvedProjectRoot,
  questionNumber,
  questionDirectory,
  check,
  replace,
  finalizeReviewedQuestionContent,
  questionLock,
  fileOperations,
  hooks,
}) {
  const formalQuestionRoot = `data/ai-trainer-content/questions/${questionDirectory}`;
  await recoverQuestionContentTransaction({
    resolvedProjectRoot,
    questionNumber,
    questionDirectory,
    questionLock,
    fileOperations,
    hooks,
  });
  await hooks.afterLockAcquired?.();
  questionLock.assertHealthy();
  const workflowDocuments = await readWorkflowDocuments(
    resolvedProjectRoot,
    questionDirectory,
  );
  questionLock.assertHealthy();
  const contentDocument = finalizeReviewedQuestionContent(workflowDocuments);
  questionLock.assertHealthy();
  const expectedContentBytes = serializeContentDocument(contentDocument);
  const existingContentBytes = await readExistingContent(
    resolvedProjectRoot,
    formalQuestionRoot,
  );
  questionLock.assertHealthy();

  if (check) {
    if (existingContentBytes === null) {
      throw createFinalizeQuestionError('CONTENT_MISSING', 'final content is unavailable');
    }
    if (existingContentBytes !== expectedContentBytes) {
      throw createFinalizeQuestionError('CONTENT_DRIFT', 'existing content differs');
    }
    const revalidatedContentDocument = await revalidateFinalizationState({
      resolvedProjectRoot,
      questionDirectory,
      formalQuestionRoot,
      expectedContentBytes,
      finalizeReviewedQuestionContent,
      questionLock,
      mismatchErrorCode: 'CONTENT_DRIFT',
    });
    return {
      result: createResult(questionNumber, 'checked', revalidatedContentDocument),
      publicationCommitted: false,
    };
  }

  if (existingContentBytes === expectedContentBytes) {
    const revalidatedContentDocument = await revalidateFinalizationState({
      resolvedProjectRoot,
      questionDirectory,
      formalQuestionRoot,
      expectedContentBytes,
      finalizeReviewedQuestionContent,
      questionLock,
      mismatchErrorCode: 'CONTENT_DRIFT',
    });
    return {
      result: createResult(questionNumber, 'unchanged', revalidatedContentDocument),
      publicationCommitted: false,
    };
  }
  if (existingContentBytes !== null && !replace) {
    throw createFinalizeQuestionError('CONTENT_DRIFT', 'existing content differs');
  }
  if (existingContentBytes !== null) {
    assertReplacementAnchor(existingContentBytes, contentDocument);
  }

  return publishContentTransaction({
    resolvedProjectRoot,
    questionNumber,
    questionDirectory,
    formalQuestionRoot,
    originalContentBytes: existingContentBytes,
    expectedContentBytes,
    expectedContentDocument: contentDocument,
    replace: existingContentBytes !== null,
    finalizeReviewedQuestionContent,
    questionLock,
    fileOperations,
    hooks,
  });
}

export async function runFinalizeQuestionContentWithDependencies(
  finalizationOptions,
  dependencies,
) {
  const normalizedOptions = assertFinalizationOptions(finalizationOptions);
  assertFinalizationDependencies(dependencies);
  const {
    projectRoot,
    finalizeReviewedQuestionContent,
    questionLockProvider,
    fileOperations,
    hooks,
  } = dependencies;
  const resolvedProjectRoot = await resolveSafeProjectRoot(projectRoot);
  const questionDirectory = formatQuestionDirectory(normalizedOptions.questionNumber);
  const questionLock = await acquireQuestionFinalizationLock(
    resolvedProjectRoot,
    questionDirectory,
    questionLockProvider,
  );

  let outcome;
  let primaryError;
  try {
    outcome = await finalizeQuestionWhileLocked({
      resolvedProjectRoot,
      questionNumber: normalizedOptions.questionNumber,
      questionDirectory,
      check: normalizedOptions.check,
      replace: normalizedOptions.replace,
      finalizeReviewedQuestionContent,
      questionLock,
      fileOperations,
      hooks,
    });
  } catch (error) {
    primaryError = error;
  }

  let releaseError;
  try {
    await questionLock.release();
  } catch (error) {
    releaseError = error;
  }
  if (primaryError) {
    if (releaseError) attachSecondaryError(primaryError, releaseError);
    throw primaryError;
  }
  if (releaseError) {
    if (!outcome?.publicationCommitted) throw releaseError;
    const releaseWarningCode = releaseError?.code === 'FINALIZATION_LOCK_COMPROMISED'
      ? 'FINALIZATION_LOCK_COMPROMISED'
      : 'FINALIZATION_LOCK_RELEASE_FAILED';
    appendResultWarning(outcome.result, releaseWarningCode);
  }
  return outcome.result;
}
