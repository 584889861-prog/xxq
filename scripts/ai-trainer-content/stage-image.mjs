import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rmdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { TextDecoder } from 'node:util';

import properLockfile from 'proper-lockfile';
import sharp from 'sharp';

const MINIMUM_IMAGE_WIDTH = 800;
const MINIMUM_IMAGE_HEIGHT = 600;
const MAXIMUM_PROMPT_LENGTH = 16_384;
const WEBP_QUALITY = 90;
const WEBP_EFFORT = 6;
const UNSAFE_INPUT_PATH_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u;
const UNSAFE_PROMPT_CHARACTER_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const LOCK_DIRECTORY_RELATIVE_PATH = 'tmp/ai-trainer-image-locks';
const LOCK_ACQUISITION_GUARD_SUFFIX = '.acquisition';
const ACTIVE_IN_PROCESS_ACQUISITION_FENCES = new Set();
const MAXIMUM_RECOVERY_MARKER_GENERATIONS = 4;

export const QUESTION_LOCK_TIMING = Object.freeze({
  heartbeatMilliseconds: 10_000,
  staleMilliseconds: 30_000,
});

export const STAGING_LIMITS = Object.freeze({
  maximumSourceImageBytes: 16 * 1024 * 1024,
  maximumPromptFileBytes: 64 * 1024,
  maximumInputPixels: 12_000_000,
});

function createContentError(code, message) {
  const error = new Error(`${code}: ${message}`);
  error.code = code;
  return error;
}

function attachSecondaryError(primaryError, secondaryError) {
  const existingErrors = Array.isArray(primaryError.errors) ? primaryError.errors : [];
  const existingSecondaryErrors = Array.isArray(primaryError.secondaryErrors)
    ? primaryError.secondaryErrors
    : [];
  primaryError.errors = [...existingErrors, secondaryError];
  primaryError.secondaryError = secondaryError;
  primaryError.secondaryErrors = [...existingSecondaryErrors, secondaryError];
  if (primaryError.cause === undefined) {
    primaryError.cause = secondaryError;
  } else if (primaryError.cause !== secondaryError) {
    primaryError.cause = new AggregateError(
      [primaryError.cause, secondaryError],
      'Multiple secondary failures occurred while handling the primary error',
    );
  }
}

function sha256(fileBuffer) {
  return `sha256:${createHash('sha256').update(fileBuffer).digest('hex')}`;
}

function formatQuestionDirectory(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function isPathInsideRoot(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);
  return relativePath === ''
    || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath));
}

async function resolveSafeProjectRoot(projectRoot) {
  let projectRootStatistics;
  try {
    projectRootStatistics = await lstat(projectRoot);
  } catch {
    throw createContentError('INVALID_PROJECT_ROOT', 'project root is unavailable');
  }
  if (!projectRootStatistics.isDirectory() || projectRootStatistics.isSymbolicLink()) {
    throw createContentError('INVALID_PROJECT_ROOT', 'project root must be a regular directory');
  }
  return realpath(projectRoot);
}

async function assertRegularInputFile(inputPath, {
  errorCode,
  maximumByteLength,
  tooLargeErrorCode,
}) {
  if (typeof inputPath !== 'string'
    || inputPath.length === 0
    || UNSAFE_INPUT_PATH_CHARACTER_PATTERN.test(inputPath)) {
    throw createContentError(errorCode, 'input path is missing or unsafe');
  }
  let fileStatistics;
  try {
    fileStatistics = await lstat(inputPath);
  } catch {
    throw createContentError(errorCode, 'input file is unavailable');
  }
  if (!fileStatistics.isFile() || fileStatistics.isSymbolicLink() || fileStatistics.size === 0) {
    throw createContentError(errorCode, 'input must be a non-empty regular file');
  }
  if (fileStatistics.size > maximumByteLength) {
    throw createContentError(tooLargeErrorCode, 'input file exceeds the configured byte limit');
  }
  return fileStatistics;
}

async function inspectReplaceableOutput(outputPath) {
  try {
    const outputStatistics = await lstat(outputPath);
    if (!outputStatistics.isFile() || outputStatistics.isSymbolicLink()) {
      throw createContentError('UNSAFE_OUTPUT_PATH', 'existing output must be a regular file');
    }
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function inspectSafeDirectory(directoryPath, resolvedProjectRoot) {
  const directoryStatistics = await lstat(directoryPath);
  if (!directoryStatistics.isDirectory() || directoryStatistics.isSymbolicLink()) {
    throw createContentError('UNSAFE_OUTPUT_PATH', 'output directory chain contains an unsafe node');
  }
  const resolvedDirectoryPath = await realpath(directoryPath);
  if (!isPathInsideRoot(resolvedProjectRoot, resolvedDirectoryPath)) {
    throw createContentError('UNSAFE_OUTPUT_PATH', 'output directory escapes the project root');
  }
}

async function ensureSafeDirectoryChain(resolvedProjectRoot, relativeDirectoryPath) {
  let currentDirectoryPath = resolvedProjectRoot;
  for (const directorySegment of relativeDirectoryPath.split('/').filter(Boolean)) {
    currentDirectoryPath = path.join(currentDirectoryPath, directorySegment);
    try {
      await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot);
      continue;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    try {
      await mkdir(currentDirectoryPath);
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
    await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot);
  }
}

async function assertSafeDirectoryChain(resolvedProjectRoot, relativeDirectoryPath) {
  let currentDirectoryPath = resolvedProjectRoot;
  for (const directorySegment of relativeDirectoryPath.split('/').filter(Boolean)) {
    currentDirectoryPath = path.join(currentDirectoryPath, directorySegment);
    await inspectSafeDirectory(currentDirectoryPath, resolvedProjectRoot);
  }
}

function createLockError(code, message, cause) {
  const lockError = createContentError(code, message);
  lockError.cause = cause;
  return lockError;
}

function validateQuestionLockTiming({ heartbeatMilliseconds, staleMilliseconds }) {
  if (!Number.isInteger(staleMilliseconds)
    || staleMilliseconds < 2_000
    || !Number.isInteger(heartbeatMilliseconds)
    || heartbeatMilliseconds < 1_000
    || heartbeatMilliseconds > staleMilliseconds / 2) {
    throw createContentError(
      'INVALID_LOCK_TIMING',
      'lock stale and heartbeat timings must satisfy the provider safety bounds',
    );
  }
}

function createLockNodeFingerprint(lockStatistics) {
  return createHash('sha256')
    .update([
      lockStatistics.dev,
      lockStatistics.ino,
      lockStatistics.birthtimeMs,
      lockStatistics.mtimeMs,
    ].join(':'))
    .digest('hex')
    .slice(0, 24);
}

function isLockNodeStale(lockStatistics, staleMilliseconds) {
  return lockStatistics.mtimeMs < Date.now() - staleMilliseconds;
}

async function inspectRecoveryLockDirectory(lockDirectoryPath) {
  try {
    const lockStatistics = await lstat(lockDirectoryPath);
    if (!lockStatistics.isDirectory() || lockStatistics.isSymbolicLink()) {
      throw createContentError('IMAGE_STAGE_LOCK_FAILED', 'question lock recovery node is unsafe');
    }
    return lockStatistics;
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function claimStaleGuardRecovery({ lockTargetPath, staleMilliseconds }) {
  const acquisitionGuardDirectoryPath = `${lockTargetPath}${LOCK_ACQUISITION_GUARD_SUFFIX}.lock`;
  const acquisitionGuardStatistics = await inspectRecoveryLockDirectory(
    acquisitionGuardDirectoryPath,
  );
  if (!acquisitionGuardStatistics
    || !isLockNodeStale(acquisitionGuardStatistics, staleMilliseconds)) {
    return undefined;
  }

  const acquisitionGuardFingerprint = createLockNodeFingerprint(acquisitionGuardStatistics);
  let recoveryMarkerPath = `${acquisitionGuardDirectoryPath}.recovery.${acquisitionGuardFingerprint}`;
  for (
    let generationNumber = 0;
    generationNumber < MAXIMUM_RECOVERY_MARKER_GENERATIONS;
    generationNumber += 1
  ) {
    try {
      await mkdir(recoveryMarkerPath, { mode: 0o700 });
      return {
        async release() {
          try {
            await rmdir(recoveryMarkerPath);
          } catch (error) {
            throw createLockError(
              'IMAGE_STAGE_LOCK_FAILED',
              'question lock recovery marker could not be released',
              error,
            );
          }
        },
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') {
        throw createLockError(
          'IMAGE_STAGE_LOCK_FAILED',
          'question lock recovery marker could not be created',
          error,
        );
      }
    }

    const existingMarkerStatistics = await inspectRecoveryLockDirectory(recoveryMarkerPath);
    if (!existingMarkerStatistics) {
      continue;
    }
    if (!isLockNodeStale(existingMarkerStatistics, staleMilliseconds)) {
      throw createLockError(
        'IMAGE_STAGE_LOCKED',
        'another publisher is recovering this question lock',
      );
    }
    recoveryMarkerPath = `${recoveryMarkerPath}.${createLockNodeFingerprint(existingMarkerStatistics)}`;
  }
  throw createLockError(
    'IMAGE_STAGE_LOCK_FAILED',
    'question lock recovery marker generation limit was exceeded',
  );
}

function createProperQuestionLockProvider({
  heartbeatMilliseconds,
  staleMilliseconds,
  lockImplementation = properLockfile.lock,
}) {
  validateQuestionLockTiming({ heartbeatMilliseconds, staleMilliseconds });
  const createLockOptions = (onCompromised) => ({
    onCompromised,
    realpath: false,
    retries: 0,
    stale: staleMilliseconds,
    update: heartbeatMilliseconds,
  });
  const mapAcquisitionError = (error) => {
    if (error?.code === 'IMAGE_STAGE_LOCK_COMPROMISED') return error;
    if (error?.code === 'ELOCKED') {
      return createLockError(
        'IMAGE_STAGE_LOCKED',
        'another publisher is staging this question',
        error,
      );
    }
    return createLockError(
      'IMAGE_STAGE_LOCK_FAILED',
      'question staging lock is unavailable',
      error,
    );
  };
  const acquireProperQuestionLock = async (lockTargetPath) => {
    let acquisitionGuardCompromisedError;
    let releaseAcquisitionGuard;
    try {
      releaseAcquisitionGuard = await lockImplementation(
        `${lockTargetPath}${LOCK_ACQUISITION_GUARD_SUFFIX}`,
        createLockOptions((error) => {
          acquisitionGuardCompromisedError ??= createLockError(
            'IMAGE_STAGE_LOCK_COMPROMISED',
            'question lock acquisition guard heartbeat was compromised',
            error,
          );
        }),
      );
    } catch (error) {
      throw mapAcquisitionError(error);
    }

    let compromisedError;
    let releaseImplementation;
    let acquisitionError;
    try {
      if (acquisitionGuardCompromisedError) throw acquisitionGuardCompromisedError;
      releaseImplementation = await lockImplementation(
        lockTargetPath,
        createLockOptions((error) => {
          compromisedError ??= createLockError(
            'IMAGE_STAGE_LOCK_COMPROMISED',
            'question staging lock heartbeat was compromised',
            error,
          );
        }),
      );
      if (acquisitionGuardCompromisedError) throw acquisitionGuardCompromisedError;
    } catch (error) {
      acquisitionError = error;
    }
    let acquisitionGuardReleaseError;
    try {
      await releaseAcquisitionGuard();
    } catch (error) {
      acquisitionGuardReleaseError = acquisitionGuardCompromisedError ?? createLockError(
        'IMAGE_STAGE_LOCK_FAILED',
        'question lock acquisition guard could not be released',
        error,
      );
    }
    if (acquisitionGuardReleaseError) {
      acquisitionError = acquisitionError
        ? createLockError(
          'IMAGE_STAGE_LOCK_FAILED',
          'question lock acquisition and guard release both failed',
          new AggregateError([acquisitionError, acquisitionGuardReleaseError]),
        )
        : acquisitionGuardReleaseError;
    }
    if (acquisitionError) {
      let acquiredLeaseReleaseError;
      if (releaseImplementation) {
        try {
          await releaseImplementation();
        } catch (error) {
          acquiredLeaseReleaseError = error;
        }
      }
      if (acquiredLeaseReleaseError) {
        throw createLockError(
          'IMAGE_STAGE_LOCK_FAILED',
          'question staging lease cleanup failed after acquisition failure',
          new AggregateError([acquisitionError, acquiredLeaseReleaseError]),
        );
      }
      throw mapAcquisitionError(acquisitionError);
    }

    return {
      warnings: [],
      assertHealthy() {
        if (compromisedError) throw compromisedError;
      },
      async release() {
        if (compromisedError) throw compromisedError;
        try {
          await releaseImplementation();
        } catch (error) {
          if (compromisedError) throw compromisedError;
          throw createLockError(
            'IMAGE_STAGE_LOCK_RELEASE_FAILED',
            'question staging lock could not be released',
            error,
          );
        }
        if (compromisedError) throw compromisedError;
        return [];
      },
    };
  };
  return Object.freeze({
    async acquire({ lockTargetPath }) {
      if (ACTIVE_IN_PROCESS_ACQUISITION_FENCES.has(lockTargetPath)) {
        throw createLockError(
          'IMAGE_STAGE_LOCKED',
          'another publisher is acquiring this question lock',
        );
      }
      ACTIVE_IN_PROCESS_ACQUISITION_FENCES.add(lockTargetPath);
      try {
        let acquiredQuestionLock;
        let acquisitionError;
        let staleGuardRecoveryMarker;
        try {
          staleGuardRecoveryMarker = await claimStaleGuardRecovery({
            lockTargetPath,
            staleMilliseconds,
          });
          acquiredQuestionLock = await acquireProperQuestionLock(lockTargetPath);
        } catch (error) {
          acquisitionError = error;
        }

        let recoveryMarkerReleaseError;
        if (staleGuardRecoveryMarker) {
          try {
            await staleGuardRecoveryMarker.release();
          } catch (error) {
            recoveryMarkerReleaseError = error;
          }
        }
        if (recoveryMarkerReleaseError) {
          let acquiredQuestionLockReleaseError;
          if (acquiredQuestionLock) {
            try {
              await acquiredQuestionLock.release();
            } catch (error) {
              acquiredQuestionLockReleaseError = error;
            }
          }
          const recoveryErrors = [recoveryMarkerReleaseError];
          if (acquisitionError) recoveryErrors.unshift(acquisitionError);
          if (acquiredQuestionLockReleaseError) recoveryErrors.push(acquiredQuestionLockReleaseError);
          throw createLockError(
            'IMAGE_STAGE_LOCK_FAILED',
            'question lock recovery cleanup failed',
            new AggregateError(recoveryErrors),
          );
        }
        if (acquisitionError) throw acquisitionError;
        return acquiredQuestionLock;
      } finally {
        ACTIVE_IN_PROCESS_ACQUISITION_FENCES.delete(lockTargetPath);
      }
    },
  });
}

export function createProperQuestionLockProviderForTesting(lockTiming) {
  return createProperQuestionLockProvider(lockTiming);
}

const PRODUCTION_QUESTION_LOCK_PROVIDER = createProperQuestionLockProvider(QUESTION_LOCK_TIMING);

async function acquireQuestionLock(resolvedProjectRoot, questionDirectory, questionLockProvider) {
  await ensureSafeDirectoryChain(resolvedProjectRoot, LOCK_DIRECTORY_RELATIVE_PATH);
  await assertSafeDirectoryChain(resolvedProjectRoot, LOCK_DIRECTORY_RELATIVE_PATH);
  const lockTargetPath = path.join(
    resolvedProjectRoot,
    ...LOCK_DIRECTORY_RELATIVE_PATH.split('/'),
    questionDirectory,
  );
  const lockDirectoryPaths = [
    `${lockTargetPath}.lock`,
    `${lockTargetPath}${LOCK_ACQUISITION_GUARD_SUFFIX}.lock`,
  ];
  for (const lockDirectoryPath of lockDirectoryPaths) {
    try {
      const existingLockStatistics = await lstat(lockDirectoryPath);
      if (!existingLockStatistics.isDirectory() || existingLockStatistics.isSymbolicLink()) {
        throw createContentError('IMAGE_STAGE_LOCK_FAILED', 'question staging lock node is unsafe');
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  return questionLockProvider.acquire({ lockTargetPath });
}

async function writeStagedFiles({
  outputEntries,
  replace,
  removeCommittedBackup,
  removePublishedTemporary,
  assertLockHealthy,
  afterPublish,
}) {
  const transactionId = randomUUID();
  const preparedEntries = outputEntries.map((outputEntry) => ({
    ...outputEntry,
    temporaryPath: `${outputEntry.outputPath}.${transactionId}.tmp`,
    backupPath: `${outputEntry.outputPath}.${transactionId}.backup`,
  }));
  const backedUpEntries = [];
  const publishedEntries = [];

  try {
    for (const preparedEntry of preparedEntries) {
      assertLockHealthy();
      const outputExists = await inspectReplaceableOutput(preparedEntry.outputPath);
      if (outputExists && !replace) {
        throw createContentError('FORMAL_ASSET_EXISTS', 'formal teaching assets already exist');
      }
    }
    for (const preparedEntry of preparedEntries) {
      assertLockHealthy();
      await writeFile(preparedEntry.temporaryPath, preparedEntry.fileBuffer, { flag: 'wx' });
    }
    for (const preparedEntry of preparedEntries) {
      assertLockHealthy();
      if (await inspectReplaceableOutput(preparedEntry.outputPath)) {
        if (!replace) {
          throw createContentError('FORMAL_ASSET_EXISTS', 'formal teaching assets already exist');
        }
        await rename(preparedEntry.outputPath, preparedEntry.backupPath);
        backedUpEntries.push(preparedEntry);
      }
    }
    for (const preparedEntry of preparedEntries) {
      assertLockHealthy();
      await link(preparedEntry.temporaryPath, preparedEntry.outputPath);
      publishedEntries.push(preparedEntry);
      await removePublishedTemporary(preparedEntry.temporaryPath, { force: true });
      await afterPublish?.({ publishedCount: publishedEntries.length });
      assertLockHealthy();
    }
    assertLockHealthy();
  } catch (error) {
    const rollbackErrors = [];
    for (const publishedEntry of publishedEntries.reverse()) {
      try {
        await rm(publishedEntry.outputPath, { force: true });
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    for (const backedUpEntry of backedUpEntries.reverse()) {
      try {
        await rename(backedUpEntry.backupPath, backedUpEntry.outputPath);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    for (const preparedEntry of preparedEntries) {
      try {
        await rm(preparedEntry.temporaryPath, { force: true });
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length > 0) {
      const rollbackFailure = createContentError(
        'FORMAL_ASSET_ROLLBACK_FAILED',
        'teaching asset transaction failed and rollback was incomplete',
      );
      rollbackFailure.cause = error;
      rollbackFailure.rollbackErrors = rollbackErrors;
      throw rollbackFailure;
    }
    throw error;
  }

  const warnings = [];
  for (const backedUpEntry of backedUpEntries) {
    try {
      await removeCommittedBackup(backedUpEntry.backupPath, { force: true });
    } catch {
      if (!warnings.includes('FORMAL_ASSET_BACKUP_CLEANUP_FAILED')) {
        warnings.push('FORMAL_ASSET_BACKUP_CLEANUP_FAILED');
      }
    }
  }
  return warnings;
}

async function stageAiTrainerTeachingImageInternal({
  projectRoot,
  questionNumber,
  sourceImagePath,
  promptFilePath,
  replace = false,
}, {
  questionLockProvider,
  removeCommittedBackup = rm,
  removePublishedTemporary = rm,
  afterLockAcquired,
  afterPublish,
}) {
  if (!Number.isInteger(questionNumber) || questionNumber < 1 || questionNumber > 500) {
    throw createContentError('INVALID_QUESTION_NUMBER', 'question number must be an integer from 1 to 500');
  }
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) {
    throw createContentError('INVALID_PROJECT_ROOT', 'project root is required');
  }
  await assertRegularInputFile(sourceImagePath, {
    errorCode: 'INVALID_SOURCE_IMAGE',
    maximumByteLength: STAGING_LIMITS.maximumSourceImageBytes,
    tooLargeErrorCode: 'SOURCE_IMAGE_TOO_LARGE',
  });
  await assertRegularInputFile(promptFilePath, {
    errorCode: 'INVALID_PROMPT_FILE',
    maximumByteLength: STAGING_LIMITS.maximumPromptFileBytes,
    tooLargeErrorCode: 'PROMPT_FILE_TOO_LARGE',
  });

  const resolvedProjectRoot = await resolveSafeProjectRoot(projectRoot);
  const sourceImageBuffer = await readFile(sourceImagePath);
  const promptBuffer = await readFile(promptFilePath);
  let promptText;
  try {
    promptText = UTF8_DECODER.decode(promptBuffer);
  } catch {
    throw createContentError('INVALID_PROMPT_FILE', 'prompt must be valid UTF-8 text');
  }
  if (promptText.trim().length === 0
    || promptText.length > MAXIMUM_PROMPT_LENGTH
    || UNSAFE_PROMPT_CHARACTER_PATTERN.test(promptText)) {
    throw createContentError('INVALID_PROMPT_FILE', 'prompt must be bounded non-empty UTF-8 text');
  }

  let sourceMetadata;
  try {
    sourceMetadata = await sharp(sourceImageBuffer, {
      failOn: 'error',
      limitInputPixels: STAGING_LIMITS.maximumInputPixels,
    }).metadata();
  } catch {
    throw createContentError('INVALID_SOURCE_IMAGE', 'source image cannot be decoded safely');
  }
  if (sourceMetadata.format !== 'png'
    || !sourceMetadata.width
    || !sourceMetadata.height
    || sourceMetadata.width < MINIMUM_IMAGE_WIDTH
    || sourceMetadata.height < MINIMUM_IMAGE_HEIGHT
    || sourceMetadata.width * sourceMetadata.height > STAGING_LIMITS.maximumInputPixels) {
    throw createContentError(
      'INVALID_SOURCE_IMAGE',
      `source must be a bounded PNG of at least ${MINIMUM_IMAGE_WIDTH}x${MINIMUM_IMAGE_HEIGHT}`,
    );
  }

  const questionDirectory = formatQuestionDirectory(questionNumber);
  const sourceAssetPath = `data/ai-trainer-content/questions/${questionDirectory}/visuals/teaching-source.png`;
  const promptRelativePath = `data/ai-trainer-content/questions/${questionDirectory}/visuals/prompt-v1.txt`;
  const publishedWebpPath = `data/raw/images/ai-trainer-${questionDirectory}-teaching.webp`;
  const sourceAssetAbsolutePath = path.join(resolvedProjectRoot, ...sourceAssetPath.split('/'));
  const promptAbsolutePath = path.join(resolvedProjectRoot, ...promptRelativePath.split('/'));
  const publishedWebpAbsolutePath = path.join(resolvedProjectRoot, ...publishedWebpPath.split('/'));
  const outputRelativeDirectories = [
    path.posix.dirname(sourceAssetPath),
    path.posix.dirname(publishedWebpPath),
  ];
  const questionLock = await acquireQuestionLock(
    resolvedProjectRoot,
    questionDirectory,
    questionLockProvider,
  );
  let stagingResult;
  let stagingError;
  try {
    await afterLockAcquired?.();
    questionLock.assertHealthy();
    for (const outputRelativeDirectory of outputRelativeDirectories) {
      await ensureSafeDirectoryChain(resolvedProjectRoot, outputRelativeDirectory);
    }
    questionLock.assertHealthy();

    let publishedWebpBuffer;
    try {
      publishedWebpBuffer = await sharp(sourceImageBuffer, {
        failOn: 'error',
        limitInputPixels: STAGING_LIMITS.maximumInputPixels,
      })
        .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT, smartSubsample: true })
        .toBuffer();
    } catch {
      throw createContentError('IMAGE_CONVERSION_FAILED', 'source PNG could not be converted to WebP');
    }
    questionLock.assertHealthy();

    for (const outputRelativeDirectory of outputRelativeDirectories) {
      await assertSafeDirectoryChain(resolvedProjectRoot, outputRelativeDirectory);
    }
    const warnings = await writeStagedFiles({
      replace,
      removeCommittedBackup,
      removePublishedTemporary,
      assertLockHealthy: questionLock.assertHealthy,
      afterPublish,
      outputEntries: [
        { outputPath: sourceAssetAbsolutePath, fileBuffer: sourceImageBuffer },
        { outputPath: promptAbsolutePath, fileBuffer: promptBuffer },
        { outputPath: publishedWebpAbsolutePath, fileBuffer: publishedWebpBuffer },
      ],
    });
    questionLock.assertHealthy();

    stagingResult = {
      questionNumber,
      promptVersion: 'ai-board-v1',
      promptRelativePath,
      sourceAssetPath,
      sourceAssetSha256: sha256(sourceImageBuffer),
      publishedWebpPath,
      publishedWebpSha256: sha256(publishedWebpBuffer),
      width: sourceMetadata.width,
      height: sourceMetadata.height,
      warnings: [...questionLock.warnings, ...warnings],
    };
    return stagingResult;
  } catch (error) {
    stagingError = error;
    throw error;
  } finally {
    let releaseError;
    let releaseWarnings = [];
    try {
      releaseWarnings = await questionLock.release();
    } catch (error) {
      releaseError = error;
    }
    if (releaseError) {
      if (stagingError) {
        attachSecondaryError(stagingError, releaseError);
      } else {
        throw releaseError;
      }
    }
    if (stagingResult) {
      stagingResult.warnings.push(...releaseWarnings);
    } else if (stagingError && releaseWarnings.length > 0) {
      stagingError.warnings = [...(stagingError.warnings ?? []), ...releaseWarnings];
    }
  }
}

export function createAiTrainerImageStagerForTesting({ questionLockProvider }) {
  if (!questionLockProvider || typeof questionLockProvider.acquire !== 'function') {
    throw createContentError(
      'INVALID_LOCK_PROVIDER',
      'test lock provider must expose an acquire function',
    );
  }
  return (stageArguments) => stageAiTrainerTeachingImageInternal(stageArguments, {
    questionLockProvider,
    removeCommittedBackup: stageArguments.removeCommittedBackup,
    removePublishedTemporary: stageArguments.removePublishedTemporary,
    afterLockAcquired: stageArguments.afterLockAcquired,
    afterPublish: stageArguments.afterPublish,
  });
}

export async function stageAiTrainerTeachingImage(stageArguments) {
  return stageAiTrainerTeachingImageInternal(stageArguments, {
    questionLockProvider: PRODUCTION_QUESTION_LOCK_PROVIDER,
  });
}
