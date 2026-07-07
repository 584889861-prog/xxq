import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_REPORT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-asset-cleanup-current.json',
);
const ARCHIVE_ROOT_RELATIVE_PATH = 'docs/superpowers/audits/public-imagegen-orphan-archive';
const MOVE_OPERATION = 'move';
const ARCHIVE_ONLY_CLEANUP_POLICY = 'archive-only';
const PLANNED_STATUS = 'planned';
const MOVED_STATUS = 'moved';
const SKIPPED_STATUS = 'skipped';
const FAILED_STATUS = 'failed';
const SHA256_PREFIX = 'sha256:';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export class CompanionAssetCleanupError extends Error {
  constructor(message, summary) {
    super(message);
    this.name = 'CompanionAssetCleanupError';
    this.summary = summary;
  }
}

export async function applyCompanionAssetCleanup({
  projectRoot = PROJECT_ROOT,
  reportPath = path.join(projectRoot, path.relative(PROJECT_ROOT, DEFAULT_REPORT_PATH)),
  execute = false,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedReportPath = resolveProjectInputPath({
    projectRoot: resolvedProjectRoot,
    inputPath: reportPath,
    label: 'report path',
  });
  const report = JSON.parse(await readFile(resolvedReportPath, 'utf8'));
  const plannedFileOperations = Array.isArray(report.plannedFileOperations)
    ? report.plannedFileOperations
    : [];
  const operationResults = [];

  for (const plannedFileOperation of plannedFileOperations) {
    const operationResult = await applyPlannedFileOperation({
      projectRoot: resolvedProjectRoot,
      plannedFileOperation,
      execute,
    });
    operationResults.push(operationResult);
  }

  const summary = createSummary({ execute, operationResults });

  if (summary.failedCount > 0) {
    throw new CompanionAssetCleanupError(createFailureMessage(summary), summary);
  }

  return summary;
}

async function applyPlannedFileOperation({ projectRoot, plannedFileOperation, execute }) {
  const sourcePath = plannedFileOperation?.sourcePath;
  const targetPath = plannedFileOperation?.targetPath;

  try {
    assertStringPath(sourcePath, 'sourcePath');
    assertStringPath(targetPath, 'targetPath');

    const resolvedSourcePath = resolveProjectInputPath({
      projectRoot,
      inputPath: sourcePath,
      label: 'source path',
    });
    const resolvedTargetPath = resolveProjectInputPath({
      projectRoot,
      inputPath: targetPath,
      label: 'target path',
    });
    assertTargetInArchiveRoot({ projectRoot, targetPath: resolvedTargetPath });
    await assertExistingFile({ filePath: resolvedSourcePath, label: 'source' });
    await assertTargetMissing(resolvedTargetPath);
    await assertSourceHashMatches({
      sourcePath: resolvedSourcePath,
      expectedSha256: plannedFileOperation.sha256,
    });

    if (!isEligibleArchiveMoveOperation(plannedFileOperation)) {
      return createOperationResult({
        plannedFileOperation,
        status: SKIPPED_STATUS,
        reason: 'operation is not eligible for archive move execution',
      });
    }

    if (!execute) {
      return createOperationResult({
        plannedFileOperation,
        status: PLANNED_STATUS,
        reason: 'dry-run only',
      });
    }

    await mkdir(path.dirname(resolvedTargetPath), { recursive: true });
    await rename(resolvedSourcePath, resolvedTargetPath);

    return createOperationResult({
      plannedFileOperation,
      status: MOVED_STATUS,
      reason: 'moved to orphan imagegen archive',
    });
  } catch (error) {
    assert(error instanceof Error);
    return createOperationResult({
      plannedFileOperation,
      status: FAILED_STATUS,
      reason: error.message,
    });
  }
}

function createFailureMessage(summary) {
  const failedOperation = summary.operations.find((operationResult) => operationResult.status === FAILED_STATUS);
  const failureReason = failedOperation?.reason ?? 'unknown failure';

  return `companion asset cleanup contains failed operations: ${failureReason}`;
}

function createSummary({ execute, operationResults }) {
  const plannedCount = operationResults.length;
  const skippedCount = operationResults.filter((operationResult) => operationResult.status === SKIPPED_STATUS).length;
  const movedCount = operationResults.filter((operationResult) => operationResult.status === MOVED_STATUS).length;
  const failedCount = operationResults.filter((operationResult) => operationResult.status === FAILED_STATUS).length;

  return {
    plannedCount,
    eligibleCount: plannedCount - skippedCount - failedCount,
    skippedCount,
    movedCount,
    failedCount,
    execute,
    operations: operationResults,
  };
}

function createOperationResult({ plannedFileOperation, status, reason }) {
  return {
    operation: plannedFileOperation?.operation ?? null,
    sourcePath: plannedFileOperation?.sourcePath ?? null,
    targetPath: plannedFileOperation?.targetPath ?? null,
    cleanupPolicy: plannedFileOperation?.cleanupPolicy ?? null,
    status,
    reason,
  };
}

function isEligibleArchiveMoveOperation(plannedFileOperation) {
  return plannedFileOperation?.operation === MOVE_OPERATION
    && plannedFileOperation.cleanupPolicy === ARCHIVE_ONLY_CLEANUP_POLICY
    && plannedFileOperation.destructiveAction === false
    && plannedFileOperation.executeByDefault === false;
}

function assertStringPath(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} requires a non-empty path`);
  }
}

async function assertExistingFile({ filePath, label }) {
  let fileStats;

  try {
    fileStats = await stat(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`${label} must exist and be a file`);
    }

    throw error;
  }

  if (!fileStats.isFile()) {
    throw new Error(`${label} must exist and be a file`);
  }
}

async function assertTargetMissing(targetPath) {
  try {
    await stat(targetPath);
    throw new Error(`target already exists: ${targetPath}`);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return;
    }

    throw error;
  }
}

async function assertSourceHashMatches({ sourcePath, expectedSha256 }) {
  if (typeof expectedSha256 !== 'string' || expectedSha256.length === 0) {
    return;
  }

  const actualSha256 = createSha256Hash(await readFile(sourcePath));
  if (actualSha256 !== expectedSha256) {
    throw new Error(`source sha256 mismatch: expected ${expectedSha256}, got ${actualSha256}`);
  }
}

function createSha256Hash(fileBuffer) {
  return `${SHA256_PREFIX}${createHash('sha256').update(fileBuffer).digest('hex')}`;
}

function assertTargetInArchiveRoot({ projectRoot, targetPath }) {
  const archiveRootPath = path.join(projectRoot, ARCHIVE_ROOT_RELATIVE_PATH);

  if (!isPathInsideDirectory(targetPath, archiveRootPath)) {
    throw new Error(`target must be inside ${ARCHIVE_ROOT_RELATIVE_PATH}`);
  }
}

function resolveProjectInputPath({ projectRoot, inputPath, label }) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error(`${label} resolves outside project root`);
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  const resolvedFilePath = path.resolve(filePath);
  const resolvedDirectoryPath = path.resolve(directoryPath);

  return resolvedFilePath === resolvedDirectoryPath
    || resolvedFilePath.startsWith(resolvedDirectoryPath + path.sep);
}

function parseCliOptions(args) {
  const cliOptions = {
    execute: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (argumentName === '--execute') {
      cliOptions.execute = true;
      continue;
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--report') {
      cliOptions.reportPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const summary = await applyCompanionAssetCleanup({
    reportPath: cliOptions.reportPath ?? DEFAULT_REPORT_PATH,
    execute: cliOptions.execute,
  });

  console.log(JSON.stringify(summary, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    if (error instanceof CompanionAssetCleanupError) {
      console.log(JSON.stringify(error.summary, null, 2));
    }
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
