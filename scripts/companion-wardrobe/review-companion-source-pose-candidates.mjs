import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-regeneration-queue.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-candidate-review.json',
);
const SOURCE_POSE_CANDIDATE_ROOT = 'docs/superpowers/audits/source-pose-regeneration-candidates';
const BASE_POSE_ROOT = 'apps/web/public/live2d/study-companion/base';
const FULL_OUTFIT_SOURCE_ROOT = 'apps/web/public/live2d/study-companion/outfits';
const CANONICAL_CANVAS_SIZE = 1024;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_RGBA_CHANNEL_COUNT = 4;
const TRANSPARENT_CORNER_SAMPLE_SIZE = 16;
const SOURCE_POSE_BBOX_TOLERANCE_PX = 24;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const READY_STATUS = 'ready-for-source-pixel-extraction';
const BLOCKED_STATUS = 'blocked';
const SHA256_PREFIX = 'sha256:';

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function createCompanionSourcePoseCandidateReview({
  queueDocument,
  queuePath = null,
  projectRoot = PROJECT_ROOT,
  generatedAt = new Date().toISOString(),
  tolerancePx = SOURCE_POSE_BBOX_TOLERANCE_PX,
} = {}) {
  validateQueueDocument(queueDocument);
  validateTolerancePx(tolerancePx);

  const candidates = [];
  for (const queueItem of queueDocument.queueItems) {
    candidates.push(await reviewQueueItem({
      projectRoot,
      queueItem,
      tolerancePx,
    }));
  }

  const readyCandidates = candidates.filter((candidateReview) => candidateReview.status === READY_STATUS);
  const blockedCandidates = candidates.filter((candidateReview) => candidateReview.status === BLOCKED_STATUS);

  return {
    schemaVersion: 1,
    generatedAt,
    sourceQueuePath: queuePath ? normalizeProjectRelativePath(resolveProjectPath({ inputPath: queuePath, projectRoot }), projectRoot) : null,
    sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
    status: blockedCandidates.length === 0 ? READY_STATUS : BLOCKED_STATUS,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    summary: {
      candidateCount: candidates.length,
      readyCandidateCount: readyCandidates.length,
      blockedCandidateCount: blockedCandidates.length,
      affectedItemCount: countAffectedItems(candidates),
      tolerancePx,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    reviewContract: {
      inputBoundary: 'draft full-character source-pose candidates only',
      outputBoundary: 'review report only; no production copy and no manifest approval',
      candidateRoot: SOURCE_POSE_CANDIDATE_ROOT,
      requiredCanvas: {
        width: CANONICAL_CANVAS_SIZE,
        height: CANONICAL_CANVAS_SIZE,
      },
      requiredPngMode: 'RGBA',
      geometryAuthority: 'base pose alpha bbox',
      tolerancePx,
      wardrobeLayerExtractionAllowed: false,
      sourcePixelExtractionReviewCanBeQueuedAfterReady: true,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    candidates,
  };
}

export async function writeCompanionSourcePoseCandidateReview({
  queueDocument,
  queuePath = DEFAULT_QUEUE_PATH,
  outputPath = DEFAULT_OUTPUT_PATH,
  projectRoot = PROJECT_ROOT,
  generatedAt,
  tolerancePx,
} = {}) {
  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    queuePath,
    projectRoot,
    generatedAt,
    tolerancePx,
  });
  const resolvedOutputPath = resolveProjectPath({ inputPath: outputPath, projectRoot });

  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  await writeFile(resolvedOutputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    outputPath: resolvedOutputPath,
    report,
  };
}

async function reviewQueueItem({ projectRoot, queueItem, tolerancePx }) {
  validateQueueItem(queueItem);

  const candidateImagePath = resolveCandidatePath({ inputPath: queueItem.candidateOutputPath, projectRoot });
  const basePosePath = resolveBasePosePath({ inputPath: queueItem.basePosePath, projectRoot });
  const currentSourceImagePath = resolveCurrentSourceImagePath({ inputPath: queueItem.currentSourceImagePath, projectRoot });
  const blockers = [];
  let candidateImage = null;
  let basePoseImage = null;

  try {
    candidateImage = await readReviewedPng({ filePath: candidateImagePath, projectRoot });
    addHardSpecBlockers({ blockers, imageRecord: candidateImage, role: 'candidate' });
  } catch (error) {
    blockers.push(createBlocker(
      'candidate-missing',
      createReadFailureMessage({
        error,
        filePath: candidateImagePath,
        projectRoot,
        role: 'candidate',
      }),
    ));
  }

  try {
    basePoseImage = await readReviewedPng({ filePath: basePosePath, projectRoot });
    addHardSpecBlockers({ blockers, imageRecord: basePoseImage, role: 'base pose' });
  } catch (error) {
    blockers.push(createBlocker(
      'base-pose-read-failed',
      createReadFailureMessage({
        error,
        filePath: basePosePath,
        projectRoot,
        role: 'base pose',
      }),
    ));
  }

  if (candidateImage?.visibleBBox && basePoseImage?.visibleBBox) {
    const bboxDelta = createBBoxDelta({
      baseBBox: basePoseImage.visibleBBox,
      candidateBBox: candidateImage.visibleBBox,
    });
    const maximumAbsoluteDelta = calculateMaximumAbsoluteDelta(bboxDelta);
    candidateImage.bboxDelta = bboxDelta;
    candidateImage.maximumAbsoluteDelta = maximumAbsoluteDelta;

    if (maximumAbsoluteDelta > tolerancePx) {
      blockers.push(createBlocker(
        'source-pose-bbox-mismatch',
        `candidate alpha bbox differs from base pose by ${maximumAbsoluteDelta}px, tolerance is ${tolerancePx}px`,
        { bboxDelta, maximumAbsoluteDelta, tolerancePx },
      ));
    }
  }

  const status = blockers.length === 0 ? READY_STATUS : BLOCKED_STATUS;

  return {
    sourceOutfitId: queueItem.sourceOutfitId,
    pose: queueItem.pose,
    status,
    currentSourceImagePath: normalizeProjectRelativePath(currentSourceImagePath, projectRoot),
    basePosePath: normalizeProjectRelativePath(basePosePath, projectRoot),
    candidateOutputPath: normalizeProjectRelativePath(candidateImagePath, projectRoot),
    affectedItems: normalizeAffectedItems(queueItem.affectedItems ?? []),
    candidate: candidateImage
      ? {
          ...candidateImage,
          productionCopyAllowed: false,
          manifestApprovalAllowed: false,
        }
      : null,
    basePose: basePoseImage,
    blockers,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    nextAllowedAction:
      status === READY_STATUS
        ? 'run source-pixel extraction from this approved pose-matched full outfit source'
        : 'regenerate the full-character source pose candidate and review again',
  };
}

async function readReviewedPng({ filePath, projectRoot }) {
  const pngPixels = await readPngRgbaPixels(filePath);
  const analysis = analyzeRgbaPixels(pngPixels);

  return {
    imagePath: normalizeProjectRelativePath(filePath, projectRoot),
    sha256: `${SHA256_PREFIX}${createHash('sha256').update(await readFile(filePath)).digest('hex')}`,
    width: pngPixels.width,
    height: pngPixels.height,
    colorType: pngPixels.colorType,
    hasAlpha: pngPixels.hasAlpha,
    visibleAlphaPixels: analysis.visibleAlphaPixels,
    partialAlphaPixels: analysis.partialAlphaPixels,
    visibleBBox: analysis.visibleBBox,
    cornerVisibleAlphaPixels: analysis.cornerVisibleAlphaPixels,
  };
}

function addHardSpecBlockers({ blockers, imageRecord, role }) {
  const codePrefix = role === 'base pose' ? 'base-pose-' : '';

  if (imageRecord.width !== CANONICAL_CANVAS_SIZE || imageRecord.height !== CANONICAL_CANVAS_SIZE) {
    blockers.push(createBlocker(
      `${codePrefix}canvas-size-mismatch`,
      `${role} image must be ${CANONICAL_CANVAS_SIZE}x${CANONICAL_CANVAS_SIZE}, got ${imageRecord.width}x${imageRecord.height}`,
    ));
  }

  if (!imageRecord.hasAlpha) {
    blockers.push(createBlocker(`${codePrefix}missing-alpha-channel`, `${role} image must be PNG RGBA with alpha`));
  }

  if (imageRecord.colorType !== PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    blockers.push(createBlocker(
      `${codePrefix}png-mode-not-rgba`,
      `${role} image must be true RGBA PNG color type ${PNG_COLOR_TYPE_TRUECOLOR_ALPHA}, got ${imageRecord.colorType}`,
    ));
  }

  if (imageRecord.visibleAlphaPixels === 0) {
    blockers.push(createBlocker(`${codePrefix}empty-alpha`, `${role} image has no visible alpha pixels`));
  }

  for (const [cornerName, visiblePixelCount] of Object.entries(imageRecord.cornerVisibleAlphaPixels)) {
    if (visiblePixelCount > 0) {
      blockers.push(createBlocker(
        `${codePrefix}corner-alpha-visible`,
        `${role} image ${cornerName} corner has ${visiblePixelCount} visible alpha pixels`,
      ));
    }
  }
}

function analyzeRgbaPixels({ width, height, rgba }) {
  let visibleAlphaPixels = 0;
  let partialAlphaPixels = 0;
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = readAlphaAt({ rgba, width, x, y });

      if (alpha <= 0) {
        continue;
      }

      visibleAlphaPixels += 1;
      if (alpha < 255) {
        partialAlphaPixels += 1;
      }
      minimumX = Math.min(minimumX, x);
      minimumY = Math.min(minimumY, y);
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    }
  }

  return {
    visibleAlphaPixels,
    partialAlphaPixels,
    visibleBBox:
      visibleAlphaPixels > 0
        ? { minimumX, minimumY, maximumX, maximumY }
        : null,
    cornerVisibleAlphaPixels: countCornerVisibleAlphaPixels({ width, height, rgba }),
  };
}

function countCornerVisibleAlphaPixels({ width, height, rgba }) {
  return {
    topLeft: countVisibleAlphaInRect({ width, rgba, rect: [0, 0, TRANSPARENT_CORNER_SAMPLE_SIZE, TRANSPARENT_CORNER_SAMPLE_SIZE] }),
    topRight: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [width - TRANSPARENT_CORNER_SAMPLE_SIZE, 0, width, TRANSPARENT_CORNER_SAMPLE_SIZE],
    }),
    bottomLeft: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [0, height - TRANSPARENT_CORNER_SAMPLE_SIZE, TRANSPARENT_CORNER_SAMPLE_SIZE, height],
    }),
    bottomRight: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [
        width - TRANSPARENT_CORNER_SAMPLE_SIZE,
        height - TRANSPARENT_CORNER_SAMPLE_SIZE,
        width,
        height,
      ],
    }),
  };
}

function countVisibleAlphaInRect({ width, rgba, rect }) {
  const [minimumX, minimumY, maximumX, maximumY] = rect;
  let visiblePixelCount = 0;

  for (let y = minimumY; y < maximumY; y += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      if (readAlphaAt({ rgba, width, x, y }) > 0) {
        visiblePixelCount += 1;
      }
    }
  }

  return visiblePixelCount;
}

function readAlphaAt({ rgba, width, x, y }) {
  return rgba[(y * width + x) * PNG_RGBA_CHANNEL_COUNT + 3] ?? 0;
}

function createBBoxDelta({ baseBBox, candidateBBox }) {
  return {
    minimumX: candidateBBox.minimumX - baseBBox.minimumX,
    minimumY: candidateBBox.minimumY - baseBBox.minimumY,
    maximumX: candidateBBox.maximumX - baseBBox.maximumX,
    maximumY: candidateBBox.maximumY - baseBBox.maximumY,
  };
}

function calculateMaximumAbsoluteDelta(bboxDelta) {
  return Math.max(...Object.values(bboxDelta).map((value) => Math.abs(value)));
}

function createBlocker(code, message, details = {}) {
  return { code, message, ...details };
}

function countAffectedItems(candidateReviews) {
  const affectedItemKeys = new Set();

  for (const candidateReview of candidateReviews) {
    for (const affectedItem of candidateReview.affectedItems ?? []) {
      affectedItemKeys.add(`${affectedItem.slot ?? ''}\u0000${affectedItem.itemId ?? ''}`);
    }
  }

  return affectedItemKeys.size;
}

function normalizeAffectedItems(affectedItems) {
  return affectedItems
    .map((affectedItem) => ({
      slot: affectedItem.slot ?? null,
      itemId: affectedItem.itemId ?? null,
      label: affectedItem.label ?? affectedItem.itemId ?? null,
    }))
    .sort(compareAffectedItems);
}

function compareAffectedItems(leftItem, rightItem) {
  return (
    compareNullableAsciiStrings(leftItem.slot, rightItem.slot) ||
    compareNullableAsciiStrings(leftItem.itemId, rightItem.itemId)
  );
}

function compareNullableAsciiStrings(leftValue, rightValue) {
  const normalizedLeftValue = leftValue ?? '';
  const normalizedRightValue = rightValue ?? '';

  if (normalizedLeftValue < normalizedRightValue) {
    return -1;
  }

  if (normalizedLeftValue > normalizedRightValue) {
    return 1;
  }

  return 0;
}

function validateQueueDocument(queueDocument) {
  if (!isPlainObject(queueDocument) || !Array.isArray(queueDocument.queueItems)) {
    throw new Error('queueDocument.queueItems must be an array');
  }
}

function validateQueueItem(queueItem) {
  if (!isPlainObject(queueItem)) {
    throw new Error('queue item must be an object');
  }

  for (const fieldName of ['sourceOutfitId', 'pose', 'currentSourceImagePath', 'basePosePath', 'candidateOutputPath']) {
    if (typeof queueItem[fieldName] !== 'string' || queueItem[fieldName].length === 0) {
      throw new Error(`queue item ${fieldName} must be a non-empty string`);
    }
  }
}

function validateTolerancePx(tolerancePx) {
  if (!Number.isFinite(tolerancePx) || tolerancePx < 0) {
    throw new Error('tolerancePx must be a finite non-negative number');
  }
}

function resolveCandidatePath({ inputPath, projectRoot }) {
  const resolvedPath = resolveProjectPath({ inputPath, projectRoot });
  const normalizedPath = normalizeProjectRelativePath(resolvedPath, projectRoot);

  if (!normalizedPath.startsWith(`${SOURCE_POSE_CANDIDATE_ROOT}/`)) {
    throw new Error('candidateOutputPath must stay under source-pose-regeneration-candidates');
  }

  return resolvedPath;
}

function resolveBasePosePath({ inputPath, projectRoot }) {
  const resolvedPath = resolveProjectPath({ inputPath, projectRoot });
  const normalizedPath = normalizeProjectRelativePath(resolvedPath, projectRoot);

  if (!normalizedPath.startsWith(`${BASE_POSE_ROOT}/`)) {
    throw new Error('basePosePath must stay under study-companion/base');
  }

  return resolvedPath;
}

function resolveCurrentSourceImagePath({ inputPath, projectRoot }) {
  const resolvedPath = resolveProjectPath({ inputPath, projectRoot });
  const normalizedPath = normalizeProjectRelativePath(resolvedPath, projectRoot);

  if (!normalizedPath.startsWith(`${FULL_OUTFIT_SOURCE_ROOT}/`)) {
    throw new Error('currentSourceImagePath must stay under study-companion/outfits');
  }

  return resolvedPath;
}

function resolveProjectPath({ inputPath, projectRoot }) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(resolvedProjectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, resolvedProjectRoot)) {
    throw new Error('path resolves outside project root');
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function createReadFailureMessage({
  error,
  filePath,
  projectRoot,
  role,
}) {
  return `${role} image is missing or unreadable at ${normalizeProjectRelativePath(filePath, projectRoot)}: ${resolveErrorCode(error)}`;
}

function resolveErrorCode(error) {
  if (error && typeof error === 'object' && typeof error.code === 'string') {
    return error.code;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message.replace(/[A-Z]:\\[^ ]+/giu, '<absolute-path>');
  }

  return 'unknown-error';
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else if (argumentName === '--project-root') {
      cliOptions.projectRoot = argumentValue;
    } else if (argumentName === '--tolerance-px') {
      cliOptions.tolerancePx = Number(argumentValue);
      validateTolerancePx(cliOptions.tolerancePx);
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const projectRoot = cliOptions.projectRoot ? path.resolve(cliOptions.projectRoot) : PROJECT_ROOT;
  const queuePath = resolveProjectPath({ inputPath: cliOptions.queuePath ?? DEFAULT_QUEUE_PATH, projectRoot });
  const queueDocument = await loadJsonFile(queuePath);
  const writeResult = await writeCompanionSourcePoseCandidateReview({
    queueDocument,
    queuePath,
    outputPath: cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot,
    tolerancePx: cliOptions.tolerancePx,
  });

  console.log(JSON.stringify({
    status: writeResult.report.status,
    candidateCount: writeResult.report.summary.candidateCount,
    readyCandidateCount: writeResult.report.summary.readyCandidateCount,
    blockedCandidateCount: writeResult.report.summary.blockedCandidateCount,
    outputPath: normalizeProjectRelativePath(writeResult.outputPath, projectRoot),
  }, null, 2));
  process.exitCode = writeResult.report.status === READY_STATUS ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
