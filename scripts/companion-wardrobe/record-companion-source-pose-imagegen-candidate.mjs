import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngMetadata } from './record-companion-imagegen-candidate.mjs';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_EXPECTED_WIDTH = 1024;
const DEFAULT_EXPECTED_HEIGHT = 1024;
const DEFAULT_EXPECTED_PNG_MODE = 'RGBA';
const DEFAULT_EXPECTED_BACKGROUND = 'transparent';
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_RGBA_CHANNEL_COUNT = 4;
const REVIEW_FILE_NAME = 'source-pose-imagegen-candidate-review.json';
const SOURCE_COPY_FILE_NAME = 'source.png';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REQUIRED_ARGUMENT_NAMES = new Set(['--source', '--request-package', '--out-dir', '--summary']);
const CHROMA_KEY_COLOR = [0, 255, 0];
const CHROMA_KEY_COLOR_LABEL = '#00ff00';
const CHROMA_KEY_BACKGROUND_MINIMUM_BORDER_RATIO = 0.75;

export async function recordCompanionSourcePoseImagegenCandidate({
  sourcePath,
  requestPackagePath,
  outputDirectory,
  summaryPath,
  projectRoot = PROJECT_ROOT,
  generatedAt = new Date().toISOString(),
}) {
  validateRequiredString('sourcePath', sourcePath);
  validateRequiredString('requestPackagePath', requestPackagePath);
  validateRequiredString('outputDirectory', outputDirectory);
  validateRequiredString('summaryPath', summaryPath);

  const absoluteProjectRoot = path.resolve(projectRoot);
  const absoluteSourcePath = path.resolve(sourcePath);
  const absoluteRequestPackagePath = resolveProjectPath({
    fieldName: 'request-package',
    inputPath: requestPackagePath,
    projectRoot: absoluteProjectRoot,
  });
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
  const requestPackage = await loadRequestPackage(absoluteRequestPackagePath);
  const expected = createExpectedSpec(requestPackage);
  const pngMetadata = await readPngMetadata(absoluteSourcePath);
  const actual = {
    width: pngMetadata.width,
    height: pngMetadata.height,
    bitDepth: pngMetadata.bitDepth,
    colorType: pngMetadata.colorType,
    hasAlpha: pngMetadata.colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
  };
  const chromaKeyEvidence = await createChromaKeyEvidence(absoluteSourcePath);
  const errorCodes = createErrorCodes({ actual, expected, chromaKeyEvidence });
  const status = errorCodes.length > 0 ? 'failed-hard-gate' : 'hard-gate-passed-awaiting-source-pose-review';
  const candidateOutputWriteAllowed = status === 'hard-gate-passed-awaiting-source-pose-review';
  const review = {
    schemaVersion: 1,
    generatedAt,
    sourceOutfitId: readRequiredRequestString(requestPackage, 'sourceOutfitId'),
    pose: readRequiredRequestString(requestPackage, 'pose'),
    operationType: requestPackage.operationType ?? 'full-outfit-source-pose-regeneration',
    status,
    errorCodes,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    candidateOutputWriteAllowed,
    wardrobeLayerExtractionAllowed: false,
    sourceGeneratedPath: createSourceGeneratedPathReference({
      projectRoot: absoluteProjectRoot,
      sourcePath: absoluteSourcePath,
    }),
    workspaceSourcePath: normalizeProjectRelativePath(absoluteWorkspaceSourcePath, absoluteProjectRoot),
    requestPackagePath: normalizeProjectRelativePath(absoluteRequestPackagePath, absoluteProjectRoot),
    currentSourceImagePath: readRequiredRequestString(requestPackage, 'currentSourceImagePath'),
    basePosePath: readRequiredRequestString(requestPackage, 'basePosePath'),
    ...(readOptionalRequestString(requestPackage, 'sourcePoseCandidateOutputPath')
      ? { sourcePoseCandidateOutputPath: readOptionalRequestString(requestPackage, 'sourcePoseCandidateOutputPath') }
      : {}),
    candidateOutputPath: readRequiredRequestString(requestPackage, 'candidateOutputPath'),
    generationContract: createGenerationContractSummary(requestPackage),
    expected,
    actual,
    chromaKeyEvidence,
    nextAction: createNextAction({ status }),
  };

  await mkdir(absoluteOutputDirectory, { recursive: true });
  await copyFile(absoluteSourcePath, absoluteWorkspaceSourcePath);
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

function createExpectedSpec(requestPackage) {
  const outputHardSpec = isPlainObject(requestPackage.outputHardSpec) ? requestPackage.outputHardSpec : {};

  return {
    width: normalizePositiveInteger('outputHardSpec.width', outputHardSpec.width ?? DEFAULT_EXPECTED_WIDTH),
    height: normalizePositiveInteger('outputHardSpec.height', outputHardSpec.height ?? DEFAULT_EXPECTED_HEIGHT),
    pngMode: typeof outputHardSpec.pngMode === 'string' ? outputHardSpec.pngMode : DEFAULT_EXPECTED_PNG_MODE,
    alpha: (outputHardSpec.background ?? DEFAULT_EXPECTED_BACKGROUND) === DEFAULT_EXPECTED_BACKGROUND,
    background: typeof outputHardSpec.background === 'string'
      ? outputHardSpec.background
      : DEFAULT_EXPECTED_BACKGROUND,
  };
}

function createErrorCodes({ actual, expected, chromaKeyEvidence }) {
  const errorCodes = [];

  if (actual.width !== expected.width || actual.height !== expected.height) {
    errorCodes.push('canvas-size-mismatch');
  }

  if (expected.alpha && !actual.hasAlpha) {
    errorCodes.push('missing-alpha-channel');
  }

  if (expected.pngMode === DEFAULT_EXPECTED_PNG_MODE && actual.colorType !== PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    errorCodes.push('png-mode-not-rgba');
  }

  if (
    !actual.hasAlpha &&
    chromaKeyEvidence.matchingBorderPixelRatio >= CHROMA_KEY_BACKGROUND_MINIMUM_BORDER_RATIO
  ) {
    errorCodes.push('chroma-key-background');
  }

  return errorCodes;
}

async function createChromaKeyEvidence(filePath) {
  const pngPixels = await readPngRgbaPixels(filePath);
  let borderPixelCount = 0;
  let matchingBorderPixelCount = 0;
  let matchingVisiblePixelCount = 0;

  for (let y = 0; y < pngPixels.height; y += 1) {
    for (let x = 0; x < pngPixels.width; x += 1) {
      const pixelOffset = (y * pngPixels.width + x) * PNG_RGBA_CHANNEL_COUNT;
      const pixelMatchesKeyColor = (
        pngPixels.rgba[pixelOffset] === CHROMA_KEY_COLOR[0] &&
        pngPixels.rgba[pixelOffset + 1] === CHROMA_KEY_COLOR[1] &&
        pngPixels.rgba[pixelOffset + 2] === CHROMA_KEY_COLOR[2] &&
        (pngPixels.rgba[pixelOffset + 3] ?? 0) > 0
      );

      if (pixelMatchesKeyColor) {
        matchingVisiblePixelCount += 1;
      }

      if (x !== 0 && y !== 0 && x !== pngPixels.width - 1 && y !== pngPixels.height - 1) {
        continue;
      }

      borderPixelCount += 1;

      if (pixelMatchesKeyColor) {
        matchingBorderPixelCount += 1;
      }
    }
  }

  const matchingBorderPixelRatio = borderPixelCount > 0 ? matchingBorderPixelCount / borderPixelCount : 0;

  return {
    keyColor: CHROMA_KEY_COLOR_LABEL,
    borderPixelCount,
    matchingBorderPixelCount,
    matchingBorderPixelRatio: Number(matchingBorderPixelRatio.toFixed(6)),
    matchingVisiblePixelCount,
    minimumBlockingBorderRatio: CHROMA_KEY_BACKGROUND_MINIMUM_BORDER_RATIO,
  };
}

function createGenerationContractSummary(requestPackage) {
  const generationContract = isPlainObject(requestPackage.generationContract)
    ? requestPackage.generationContract
    : {};

  return {
    outputBoundary: generationContract.outputBoundary ?? 'draft full-character source image candidate only',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    wardrobeLayerExtractionAllowed: false,
  };
}

function createNextAction({ status }) {
  if (status === 'failed-hard-gate') {
    return 'Reject this generated source-pose image. Do not copy to any candidate output path, do not run PS layer comparison, and do not copy to production or manifest. Rerun source-pose image generation as native 1024x1024 transparent PNG RGBA full canvas; chroma-key removal is only acceptable if the post-processed result remains 1024x1024 RGBA and later passes the matching candidate review.';
  }

  return 'This source-pose image passed only the native image hard gate. Copy to source-pose-regeneration-candidates only for source-pose candidate review; production copy and manifest approval remain blocked.';
}

async function upsertSummaryCandidateReview({ generatedAt, review, reviewPath, summaryPath, projectRoot }) {
  const existingSummary = await loadJsonFileIfExists(summaryPath, {});
  const existingCandidateReviews = Array.isArray(existingSummary.candidateReviews)
    ? existingSummary.candidateReviews
    : [];
  const normalizedReviewPath = normalizeProjectRelativePath(reviewPath, projectRoot);
  const summaryReviewEntry = {
    generatedAt,
    sourceOutfitId: review.sourceOutfitId,
    pose: review.pose,
    status: review.status,
    errorCodes: [...review.errorCodes],
    candidateOutputWriteAllowed: review.candidateOutputWriteAllowed,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    reviewPath: normalizedReviewPath,
    workspaceSourcePath: review.workspaceSourcePath,
    requestPackagePath: review.requestPackagePath,
    ...(review.sourcePoseCandidateOutputPath
      ? { sourcePoseCandidateOutputPath: review.sourcePoseCandidateOutputPath }
      : {}),
    candidateOutputPath: review.candidateOutputPath,
  };
  const retainedCandidateReviews = existingCandidateReviews.filter(
    (candidateReview) => candidateReview?.reviewPath !== normalizedReviewPath,
  );
  const candidateReviews = [...retainedCandidateReviews, summaryReviewEntry].sort(compareCandidateReviews);
  const blockedCandidateCount = candidateReviews.filter((candidateReview) => candidateReview.status !== 'hard-gate-passed-awaiting-source-pose-review').length;

  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(summaryPath, `${JSON.stringify({
    ...existingSummary,
    schemaVersion: 1,
    generatedAt,
    status: blockedCandidateCount > 0 ? 'blocked' : 'hard-gate-passed-awaiting-source-pose-review',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    summary: {
      candidateReviewCount: candidateReviews.length,
      blockedCandidateCount,
      hardGatePassedCandidateCount: candidateReviews.length - blockedCandidateCount,
    },
    candidateReviews,
  }, null, 2)}\n`, 'utf8');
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

async function loadRequestPackage(filePath) {
  const parsedPackage = JSON.parse(await readFile(filePath, 'utf8'));

  if (!isPlainObject(parsedPackage)) {
    throw new Error('request package must be a JSON object');
  }

  return parsedPackage;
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

function readRequiredRequestString(requestPackage, fieldName) {
  const value = requestPackage[fieldName];

  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`request package ${fieldName} must be a non-empty string`);
  }

  return value.replace(/\\/gu, '/');
}

function readOptionalRequestString(requestPackage, fieldName) {
  const value = requestPackage[fieldName];

  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string') {
    throw new Error(`request package ${fieldName} must be a string when present`);
  }

  return value.replace(/\\/gu, '/');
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

function createSourceGeneratedPathReference({ projectRoot, sourcePath }) {
  if (isPathInsideDirectory(sourcePath, projectRoot)) {
    return normalizeProjectRelativePath(sourcePath, projectRoot);
  }

  return path.basename(sourcePath);
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (!REQUIRED_ARGUMENT_NAMES.has(argumentName)) {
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
  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: cliOptions.source,
    requestPackagePath: cliOptions.requestPackage,
    outputDirectory: cliOptions.outDir,
    summaryPath: cliOptions.summary,
  });

  console.log(JSON.stringify({
    sourceOutfitId: review.sourceOutfitId,
    pose: review.pose,
    status: review.status,
    errorCodes: review.errorCodes,
    candidateOutputWriteAllowed: review.candidateOutputWriteAllowed,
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
