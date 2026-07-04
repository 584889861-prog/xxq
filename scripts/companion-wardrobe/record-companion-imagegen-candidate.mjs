import assert from 'node:assert/strict';
import { copyFile, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PNG_HEADER_LENGTH = 33;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_EXPECTED_WIDTH = 1024;
const DEFAULT_EXPECTED_HEIGHT = 1024;
const DEFAULT_EXPECTED_ALPHA = true;
const REVIEW_FILE_NAME = 'imagegen-candidate-review.json';
const SOURCE_COPY_FILE_NAME = 'source.png';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REQUIRED_ARGUMENT_NAMES = new Set(['--source', '--slot', '--item', '--pose', '--out-dir', '--summary']);
const OPTIONAL_ARGUMENT_NAMES = new Set([
  '--request-package',
  '--expected-width',
  '--expected-height',
  '--expected-alpha',
  '--semantic-rejection',
]);
const PNG_COLOR_TYPES_WITH_ALPHA = new Set([4, 6]);
const CANVAS_SIZE_MISMATCH_ERROR_CODE = 'canvas-size-mismatch';
const MISSING_ALPHA_CHANNEL_ERROR_CODE = 'missing-alpha-channel';
const SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE = 'semantic-imagegen-rejection';

export async function recordCompanionImagegenCandidate({
  sourcePath,
  slot,
  itemId,
  pose,
  outputDirectory,
  summaryPath,
  requestPackagePath = null,
  semanticRejectionPath = null,
  expectedWidth = DEFAULT_EXPECTED_WIDTH,
  expectedHeight = DEFAULT_EXPECTED_HEIGHT,
  expectedAlpha = DEFAULT_EXPECTED_ALPHA,
  projectRoot = PROJECT_ROOT,
  generatedAt = new Date().toISOString(),
}) {
  validateRequiredString('sourcePath', sourcePath);
  validateRequiredString('slot', slot);
  validateRequiredString('itemId', itemId);
  validateRequiredString('pose', pose);
  validateRequiredString('outputDirectory', outputDirectory);
  validateRequiredString('summaryPath', summaryPath);

  const absoluteProjectRoot = path.resolve(projectRoot);
  const absoluteSourcePath = path.resolve(sourcePath);
  const absoluteOutputDirectory = resolveProjectPath({
    fieldName: 'out-dir',
    inputPath: outputDirectory,
    projectRoot: absoluteProjectRoot,
  });
  const absoluteSummaryPath = resolveProjectPath({
    fieldName: 'summary',
    inputPath: summaryPath,
    projectRoot: absoluteProjectRoot,
  });
  const absoluteWorkspaceSourcePath = path.join(absoluteOutputDirectory, SOURCE_COPY_FILE_NAME);
  const absoluteReviewPath = path.join(absoluteOutputDirectory, REVIEW_FILE_NAME);
  const normalizedSemanticRejectionPath = semanticRejectionPath
    ? normalizeProjectRelativePath(resolveProjectPath({
      fieldName: 'semantic-rejection',
      inputPath: semanticRejectionPath,
      projectRoot: absoluteProjectRoot,
    }), absoluteProjectRoot)
    : null;
  const semanticRejection = semanticRejectionPath
    ? await loadSemanticRejectionEvidence(resolveProjectPath({
      fieldName: 'semantic-rejection',
      inputPath: semanticRejectionPath,
      projectRoot: absoluteProjectRoot,
    }))
    : null;
  const expected = {
    width: normalizePositiveInteger('expectedWidth', expectedWidth),
    height: normalizePositiveInteger('expectedHeight', expectedHeight),
    alpha: normalizeBoolean('expectedAlpha', expectedAlpha),
  };
  const pngMetadata = await readPngMetadata(absoluteSourcePath);
  const actual = {
    width: pngMetadata.width,
    height: pngMetadata.height,
    bitDepth: pngMetadata.bitDepth,
    colorType: pngMetadata.colorType,
    hasAlpha: hasPngAlphaChannel(pngMetadata.colorType),
  };
  const errorCodes = createHardGateErrorCodes({ actual, expected });
  if (semanticRejection) {
    errorCodes.push(SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE);
  }
  const status = createCandidateStatus({
    hardGateErrorCodes: errorCodes.filter((errorCode) => errorCode !== SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE),
    hasSemanticRejection: Boolean(semanticRejection),
  });
  const review = {
    generatedAt,
    itemId,
    slot,
    pose,
    status,
    errorCodes,
    productionCopyAllowed: false,
    sourceGeneratedPath: absoluteSourcePath,
    workspaceSourcePath: normalizeProjectRelativePath(absoluteWorkspaceSourcePath, absoluteProjectRoot),
    requestPackagePath: requestPackagePath
      ? normalizeProjectRelativePath(resolveProjectPath({
        fieldName: 'request-package',
        inputPath: requestPackagePath,
        projectRoot: absoluteProjectRoot,
      }), absoluteProjectRoot)
      : null,
    ...(normalizedSemanticRejectionPath ? { semanticRejectionPath: normalizedSemanticRejectionPath } : {}),
    ...(semanticRejection ? { semanticRejection } : {}),
    expected,
    actual,
    nextAction: createNextAction({ errorCodes, hasSemanticRejection: Boolean(semanticRejection) }),
  };

  await mkdir(absoluteOutputDirectory, { recursive: true });
  await copySourceFile({ sourcePath: absoluteSourcePath, destinationPath: absoluteWorkspaceSourcePath });
  await writeFile(absoluteReviewPath, `${JSON.stringify(review, null, 2)}\n`, 'utf8');
  await upsertSummaryCandidateReview({
    generatedAt,
    review,
    reviewPath: absoluteReviewPath,
    summaryPath: absoluteSummaryPath,
    projectRoot: absoluteProjectRoot,
  });

  return review;
}

export async function readPngMetadata(filePath) {
  let fileHandle;

  try {
    fileHandle = await open(filePath, 'r');
    const headerBuffer = Buffer.alloc(PNG_HEADER_LENGTH);
    const { bytesRead } = await fileHandle.read(headerBuffer, 0, PNG_HEADER_LENGTH, 0);

    if (bytesRead < PNG_HEADER_LENGTH) {
      throw new Error('source file is too small to be a PNG');
    }

    if (!headerBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw new Error('source file is not a PNG');
    }

    return {
      width: headerBuffer.readUInt32BE(16),
      height: headerBuffer.readUInt32BE(20),
      bitDepth: headerBuffer[24],
      colorType: headerBuffer[25],
    };
  } catch (error) {
    throw new Error(`failed to read PNG metadata from ${filePath}: ${formatErrorMessage(error)}`);
  } finally {
    await fileHandle?.close();
  }
}

async function upsertSummaryCandidateReview({ generatedAt, review, reviewPath, summaryPath, projectRoot }) {
  const existingSummary = await loadJsonFileIfExists(summaryPath, {});
  const existingCandidateReviews = Array.isArray(existingSummary.candidateReviews)
    ? existingSummary.candidateReviews
    : [];
  const normalizedReviewPath = normalizeProjectRelativePath(reviewPath, projectRoot);
  const summaryReviewEntry = {
    generatedAt,
    itemId: review.itemId,
    slot: review.slot,
    pose: review.pose,
    status: review.status,
    errorCodes: [...review.errorCodes],
    productionCopyAllowed: false,
    reviewPath: normalizedReviewPath,
    ...(review.semanticRejectionPath ? { semanticRejectionPath: review.semanticRejectionPath } : {}),
  };
  const retainedCandidateReviews = existingCandidateReviews.filter(
    (candidateReview) => candidateReview?.reviewPath !== normalizedReviewPath,
  );
  const updatedSummary = {
    ...existingSummary,
    candidateReviews: [...retainedCandidateReviews, summaryReviewEntry].sort(compareCandidateReviews),
  };

  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(summaryPath, `${JSON.stringify(updatedSummary, null, 2)}\n`, 'utf8');
  return updatedSummary;
}

function compareCandidateReviews(leftReview, rightReview) {
  const leftGeneratedAt = leftReview?.generatedAt ?? '';
  const rightGeneratedAt = rightReview?.generatedAt ?? '';
  const generatedAtComparison = String(leftGeneratedAt).localeCompare(String(rightGeneratedAt));

  if (generatedAtComparison !== 0) {
    return generatedAtComparison;
  }

  return String(leftReview?.reviewPath ?? '').localeCompare(String(rightReview?.reviewPath ?? ''));
}

function createHardGateErrorCodes({ actual, expected }) {
  const errorCodes = [];

  if (actual.width !== expected.width || actual.height !== expected.height) {
    errorCodes.push(CANVAS_SIZE_MISMATCH_ERROR_CODE);
  }

  if (expected.alpha && !actual.hasAlpha) {
    errorCodes.push(MISSING_ALPHA_CHANNEL_ERROR_CODE);
  }

  return errorCodes;
}

function createCandidateStatus({ hardGateErrorCodes, hasSemanticRejection }) {
  if (hardGateErrorCodes.length > 0) {
    return 'failed-hard-gate';
  }

  if (hasSemanticRejection) {
    return 'failed-semantic-gate';
  }

  return 'passed-hard-gate';
}

function createNextAction({ errorCodes, hasSemanticRejection }) {
  if (hasSemanticRejection) {
    const hardGatePrefix = errorCodes.some((errorCode) => errorCode !== SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE)
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';

    return `${hardGatePrefix}Reject this candidate as not pixel-preserving image-edit extraction. Do not run PS layer comparison or production copy; rerun direct source-pixel extraction from the full-outfit edit target with transparent occlusion holes and no invented back collar, sleeve interior, or hidden garment reconstruction.`;
  }

  if (errorCodes.length > 0) {
    return 'Rerun image-edit extraction as a native 1024x1024 transparent PNG with a real alpha channel before any PS layer comparison or production copy.';
  }

  return 'Run PS layer comparison evidence before any production copy; hard gate pass does not approve this candidate for production.';
}

async function loadSemanticRejectionEvidence(filePath) {
  let parsedEvidence;

  try {
    parsedEvidence = JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`failed to read semantic rejection evidence from ${filePath}: ${formatErrorMessage(error)}`);
  }

  if (!isPlainObject(parsedEvidence)) {
    throw new Error('semantic rejection evidence must be a JSON object');
  }

  const status = typeof parsedEvidence.status === 'string' && parsedEvidence.status.length > 0
    ? parsedEvidence.status
    : 'failed-semantic-review';
  const findingCount = countSemanticRejectionFindings(parsedEvidence);

  if (findingCount < 1) {
    throw new Error('semantic rejection evidence must include at least one blocking finding or semantic error code');
  }

  return {
    status,
    findingCount,
  };
}

function countSemanticRejectionFindings(parsedEvidence) {
  return [
    parsedEvidence.blockingFindings,
    parsedEvidence.visualFindings,
    parsedEvidence.semanticErrorCodes,
  ].reduce((findingCount, findingList) => {
    if (!Array.isArray(findingList)) {
      return findingCount;
    }

    return findingCount + findingList.length;
  }, 0);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function copySourceFile({ sourcePath, destinationPath }) {
  try {
    await copyFile(sourcePath, destinationPath);
  } catch (error) {
    throw new Error(`failed to copy source PNG from ${sourcePath} to ${destinationPath}: ${formatErrorMessage(error)}`);
  }
}

async function loadJsonFileIfExists(filePath, fallbackValue) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

function resolveProjectPath({ fieldName, inputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error(`${fieldName} resolves outside project root`);
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).replace(/\\/gu, '/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function hasPngAlphaChannel(colorType) {
  return PNG_COLOR_TYPES_WITH_ALPHA.has(colorType);
}

function validateRequiredString(fieldName, value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
}

function normalizePositiveInteger(fieldName, value) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 1) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return numericValue;
}

function normalizeBoolean(fieldName, value) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  throw new Error(`${fieldName} must be true or false`);
}

function formatErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (!REQUIRED_ARGUMENT_NAMES.has(argumentName) && !OPTIONAL_ARGUMENT_NAMES.has(argumentName)) {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    cliOptions[toCamelCaseArgumentName(argumentName)] = argumentValue;
    index += 1;
  }

  for (const requiredArgumentName of REQUIRED_ARGUMENT_NAMES) {
    if (cliOptions[toCamelCaseArgumentName(requiredArgumentName)] === undefined) {
      throw new Error(`${requiredArgumentName} requires a value`);
    }
  }

  return cliOptions;
}

function toCamelCaseArgumentName(argumentName) {
  return argumentName
    .replace(/^--/u, '')
    .replace(/-([a-z])/gu, (_match, letter) => letter.toUpperCase());
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const review = await recordCompanionImagegenCandidate({
    sourcePath: cliOptions.source,
    slot: cliOptions.slot,
    itemId: cliOptions.item,
    pose: cliOptions.pose,
    outputDirectory: cliOptions.outDir,
    summaryPath: cliOptions.summary,
    requestPackagePath: cliOptions.requestPackage ?? null,
    semanticRejectionPath: cliOptions.semanticRejection ?? null,
    expectedWidth: cliOptions.expectedWidth ?? DEFAULT_EXPECTED_WIDTH,
    expectedHeight: cliOptions.expectedHeight ?? DEFAULT_EXPECTED_HEIGHT,
    expectedAlpha: cliOptions.expectedAlpha ?? DEFAULT_EXPECTED_ALPHA,
  });

  console.log(JSON.stringify({
    itemId: review.itemId,
    slot: review.slot,
    pose: review.pose,
    status: review.status,
    errorCodes: review.errorCodes,
    productionCopyAllowed: review.productionCopyAllowed,
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
