import assert from 'node:assert/strict';
import { copyFile, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PNG_HEADER_LENGTH = 33;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_EXPECTED_WIDTH = 1024;
const DEFAULT_EXPECTED_HEIGHT = 1024;
const DEFAULT_EXPECTED_ALPHA = true;
const DEFAULT_SOURCE_PIXEL_MATCH_REQUIRED = true;
const DEFAULT_SUBJECT_REMOVAL_REQUIRED = true;
const MAX_RETAINED_SOURCE_VISIBLE_PIXEL_RATIO = 0.95;
const MINIMUM_REMOVED_SOURCE_VISIBLE_PIXEL_COUNT = 1;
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
  '--source-edit-target',
  '--source-pixel-match-required',
  '--subject-removal-required',
]);
const PNG_COLOR_TYPES_WITH_ALPHA = new Set([4, 6]);
const PNG_RGBA_CHANNEL_COUNT = 4;
const VISIBLE_ALPHA_THRESHOLD = 0;
const MAX_SOURCE_PIXEL_MISMATCH_SAMPLES = 10;
const CANVAS_SIZE_MISMATCH_ERROR_CODE = 'canvas-size-mismatch';
const MISSING_ALPHA_CHANNEL_ERROR_CODE = 'missing-alpha-channel';
const SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE = 'semantic-imagegen-rejection';
const SOURCE_PIXEL_MISMATCH_ERROR_CODE = 'source-pixel-mismatch';
const SUBJECT_REMOVAL_NOT_PERFORMED_ERROR_CODE = 'subject-removal-not-performed';
const MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE = 'missing-visible-target-pixels';
const VISIBLE_BBOX_OUTSIDE_ALLOWED_BBOX_ERROR_CODE = 'visible-bbox-outside-allowed-bbox';
const SEMANTIC_GATE_ERROR_CODES = new Set([
  SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE,
  SOURCE_PIXEL_MISMATCH_ERROR_CODE,
  SUBJECT_REMOVAL_NOT_PERFORMED_ERROR_CODE,
  MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE,
  VISIBLE_BBOX_OUTSIDE_ALLOWED_BBOX_ERROR_CODE,
]);

export async function recordCompanionImagegenCandidate({
  sourcePath,
  slot,
  itemId,
  pose,
  outputDirectory,
  summaryPath,
  requestPackagePath = null,
  semanticRejectionPath = null,
  sourceEditTargetPath = null,
  sourcePixelMatchRequired = DEFAULT_SOURCE_PIXEL_MATCH_REQUIRED,
  subjectRemovalRequired = DEFAULT_SUBJECT_REMOVAL_REQUIRED,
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
  const absoluteRequestPackagePath = requestPackagePath
    ? resolveProjectPath({
      fieldName: 'request-package',
      inputPath: requestPackagePath,
      projectRoot: absoluteProjectRoot,
    })
    : null;
  const absoluteWorkspaceSourcePath = path.join(absoluteOutputDirectory, SOURCE_COPY_FILE_NAME);
  const absoluteReviewPath = path.join(absoluteOutputDirectory, REVIEW_FILE_NAME);
  const shouldRequireSourcePixelMatch = normalizeBoolean('sourcePixelMatchRequired', sourcePixelMatchRequired);
  const shouldRequireSubjectRemoval = normalizeBoolean('subjectRemovalRequired', subjectRemovalRequired);
  if (shouldRequireSourcePixelMatch && !sourceEditTargetPath) {
    throw new Error('sourceEditTargetPath is required when sourcePixelMatchRequired is true');
  }
  const absoluteSourceEditTargetPath = sourceEditTargetPath
    ? resolveProjectPath({
      fieldName: 'source-edit-target',
      inputPath: sourceEditTargetPath,
      projectRoot: absoluteProjectRoot,
    })
    : null;
  const normalizedSourceEditTargetPath = absoluteSourceEditTargetPath
    ? normalizeProjectRelativePath(absoluteSourceEditTargetPath, absoluteProjectRoot)
    : null;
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
  const sourcePixelMatch = absoluteSourceEditTargetPath
    ? await compareSourcePixelPreservation({
      candidatePath: absoluteSourcePath,
      sourceEditTargetPath: absoluteSourceEditTargetPath,
    })
    : null;
  const sourceEditExtraction = sourcePixelMatch?.status === 'pass' && shouldRequireSubjectRemoval
    ? createSourceEditExtractionProof(sourcePixelMatch)
    : null;
  const requestPackageGate = sourcePixelMatch?.status === 'pass' && absoluteRequestPackagePath
    ? await createRequestPackageGate({
      requestPackagePath: absoluteRequestPackagePath,
      pose,
      visibleBBox: sourcePixelMatch.visibleCandidateBBox,
    })
    : null;
  const errorCodes = createHardGateErrorCodes({ actual, expected });
  if (semanticRejection) {
    errorCodes.push(SEMANTIC_IMAGEGEN_REJECTION_ERROR_CODE);
  }
  if (shouldRequireSourcePixelMatch && sourcePixelMatch?.status !== 'pass') {
    errorCodes.push(SOURCE_PIXEL_MISMATCH_ERROR_CODE);
  }
  if (sourceEditExtraction?.status === 'fail') {
    errorCodes.push(
      sourceEditExtraction.reason === MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE
        ? MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE
        : SUBJECT_REMOVAL_NOT_PERFORMED_ERROR_CODE,
    );
  }
  if (requestPackageGate?.status === 'fail') {
    errorCodes.push(VISIBLE_BBOX_OUTSIDE_ALLOWED_BBOX_ERROR_CODE);
  }
  const status = createCandidateStatus({
    hardGateErrorCodes: errorCodes.filter((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode)),
    hasSemanticFailure: errorCodes.some((errorCode) => SEMANTIC_GATE_ERROR_CODES.has(errorCode)),
  });
  const review = {
    generatedAt,
    itemId,
    slot,
    pose,
    status,
    errorCodes,
    productionCopyAllowed: false,
    sourceGeneratedPath: createSourceGeneratedPathReference({
      projectRoot: absoluteProjectRoot,
      sourcePath: absoluteSourcePath,
    }),
    workspaceSourcePath: normalizeProjectRelativePath(absoluteWorkspaceSourcePath, absoluteProjectRoot),
    requestPackagePath: absoluteRequestPackagePath
      ? normalizeProjectRelativePath(absoluteRequestPackagePath, absoluteProjectRoot)
      : null,
    ...(normalizedSourceEditTargetPath ? { sourceEditTargetPath: normalizedSourceEditTargetPath } : {}),
    sourcePixelMatchRequired: shouldRequireSourcePixelMatch,
    ...(sourcePixelMatch ? { sourcePixelMatch } : {}),
    subjectRemovalRequired: shouldRequireSubjectRemoval,
    ...(sourceEditExtraction ? { sourceEditExtraction } : {}),
    ...(requestPackageGate ? { requestPackageGate } : {}),
    ...(normalizedSemanticRejectionPath ? { semanticRejectionPath: normalizedSemanticRejectionPath } : {}),
    ...(semanticRejection ? { semanticRejection } : {}),
    expected,
    actual,
    nextAction: createNextAction({
      errorCodes,
      hasSemanticRejection: Boolean(semanticRejection),
      hasSourcePixelMismatch: errorCodes.includes(SOURCE_PIXEL_MISMATCH_ERROR_CODE),
      hasSubjectRemovalFailure: errorCodes.includes(SUBJECT_REMOVAL_NOT_PERFORMED_ERROR_CODE),
      hasMissingVisibleTargetPixels: errorCodes.includes(MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE),
      hasAllowedBBoxFailure: errorCodes.includes(VISIBLE_BBOX_OUTSIDE_ALLOWED_BBOX_ERROR_CODE),
      hasSourcePixelProof: sourcePixelMatch?.status === 'pass',
      semanticErrorCodes: semanticRejection?.semanticErrorCodes ?? [],
    }),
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
    ...(review.sourceEditTargetPath ? { sourceEditTargetPath: review.sourceEditTargetPath } : {}),
    sourcePixelMatchRequired: review.sourcePixelMatchRequired,
    ...(review.sourcePixelMatch ? { sourcePixelMatch: createSummarySourcePixelMatch(review.sourcePixelMatch) } : {}),
    subjectRemovalRequired: review.subjectRemovalRequired,
    ...(review.sourceEditExtraction
      ? { sourceEditExtraction: createSummarySourceEditExtraction(review.sourceEditExtraction) }
      : {}),
    ...(review.requestPackageGate
      ? { requestPackageGate: createSummaryRequestPackageGate(review.requestPackageGate) }
      : {}),
    ...(review.semanticRejectionPath ? { semanticRejectionPath: review.semanticRejectionPath } : {}),
    ...(review.semanticRejection?.semanticErrorCodes?.length > 0
      ? { semanticErrorCodes: [...review.semanticRejection.semanticErrorCodes] }
      : {}),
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

function createCandidateStatus({ hardGateErrorCodes, hasSemanticFailure }) {
  if (hardGateErrorCodes.length > 0) {
    return 'failed-hard-gate';
  }

  if (hasSemanticFailure) {
    return 'failed-semantic-gate';
  }

  return 'passed-hard-gate';
}

function createNextAction({
  errorCodes,
  hasSemanticRejection,
  hasSourcePixelMismatch,
  hasSubjectRemovalFailure,
  hasMissingVisibleTargetPixels,
  hasAllowedBBoxFailure,
  hasSourcePixelProof,
  semanticErrorCodes,
}) {
  if (hasSourcePixelMismatch) {
    const hardGatePrefix = errorCodes.some((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode))
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';

    return `${hardGatePrefix}Reject this candidate because of source pixel mismatch: visible output pixels must be exact same-coordinate copies from the full-outfit edit target. Do not run PS layer comparison or production copy; rerun direct image-to-image subject-removal extraction, deterministic source-pixel masking, or Photoshop cleanup that deletes non-target pixels without redrawing clothing.`;
  }

  if (hasSubjectRemovalFailure) {
    const hardGatePrefix = errorCodes.some((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode))
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';

    return `${hardGatePrefix}Reject this candidate because the source edit did not remove the character/person subject. Do not run PS layer comparison or production copy; rerun direct image-to-image extraction that deletes body, skin, hair, hands, background, and non-target slots to transparent alpha while preserving only clothing pixels already visible in Image 1.`;
  }

  if (hasMissingVisibleTargetPixels) {
    const hardGatePrefix = errorCodes.some((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode))
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';

    return `${hardGatePrefix}Reject this candidate because no visible clothing pixels were preserved from Image 1. Do not run PS layer comparison or production copy; rerun source-image extraction and keep clothing pixels already visible in Image 1 unchanged while deleting non-target pixels to transparent alpha.`;
  }

  if (hasAllowedBBoxFailure) {
    const hardGatePrefix = errorCodes.some((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode))
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';

    return `${hardGatePrefix}Reject this candidate because its visible pixels exceed the request package allowedBBox. Do not run PS layer comparison or production copy; rerun source-image extraction with only the target slot pixels inside the verified garment bounds.`;
  }

  if (hasSemanticRejection) {
    const hardGatePrefix = errorCodes.some((errorCode) => !SEMANTIC_GATE_ERROR_CODES.has(errorCode))
      ? 'Also fix the native 1024x1024 RGBA output requirements. '
      : '';
    const semanticErrorSuffix = semanticErrorCodes.length > 0
      ? ` Semantic error codes: ${semanticErrorCodes.join(', ')}.`
      : '';

    return `${hardGatePrefix}Reject this candidate as not pixel-preserving image-edit extraction. Do not run PS layer comparison or production copy; rerun direct source-pixel extraction from the full-outfit edit target with transparent occlusion holes and no invented back collar, sleeve interior, hidden garment reconstruction, standalone empty clothing, or completed wearable output.${semanticErrorSuffix}`;
  }

  if (errorCodes.length > 0) {
    return 'Rerun image-edit extraction as a native 1024x1024 transparent PNG with a real alpha channel before any PS layer comparison or production copy.';
  }

  if (hasSourcePixelProof) {
    return 'Run PS layer comparison evidence after source-pixel proof; hard gate pass does not approve this candidate for production.';
  }

  return 'Run PS layer comparison evidence before any production copy; hard gate pass does not approve this candidate for production.';
}

async function compareSourcePixelPreservation({ candidatePath, sourceEditTargetPath }) {
  const candidatePixels = await readPngRgbaPixels(candidatePath);
  const sourcePixels = await readPngRgbaPixels(sourceEditTargetPath);
  const candidateVisibleStats = createVisiblePixelStats(candidatePixels);
  const sourceVisibleStats = createVisiblePixelStats(sourcePixels);
  const visibleCandidatePixelCount = candidateVisibleStats.visiblePixelCount;
  const sameCanvasSize = candidatePixels.width === sourcePixels.width && candidatePixels.height === sourcePixels.height;

  if (!sameCanvasSize) {
    return {
      status: 'fail',
      candidateSize: {
        width: candidatePixels.width,
        height: candidatePixels.height,
      },
      sourceEditTargetSize: {
        width: sourcePixels.width,
        height: sourcePixels.height,
      },
      visibleCandidatePixelCount,
      sourceVisiblePixelCount: sourceVisibleStats.visiblePixelCount,
      visibleCandidateBBox: candidateVisibleStats.visibleBBox,
      sourceVisibleBBox: sourceVisibleStats.visibleBBox,
      matchingPixelCount: 0,
      mismatchedPixelCount: 1,
      mismatchSamples: [
        {
          reason: 'source-canvas-size-mismatch',
          candidateSize: `${candidatePixels.width}x${candidatePixels.height}`,
          sourceEditTargetSize: `${sourcePixels.width}x${sourcePixels.height}`,
        },
      ],
    };
  }

  let matchingPixelCount = 0;
  let mismatchedPixelCount = 0;
  const mismatchSamples = [];

  for (let y = 0; y < candidatePixels.height; y += 1) {
    for (let x = 0; x < candidatePixels.width; x += 1) {
      const pixelOffset = (y * candidatePixels.width + x) * PNG_RGBA_CHANNEL_COUNT;
      const candidateAlpha = candidatePixels.rgba[pixelOffset + 3] ?? 0;

      if (candidateAlpha <= VISIBLE_ALPHA_THRESHOLD) {
        continue;
      }

      const candidateRgba = readRgbaPixel(candidatePixels.rgba, pixelOffset);
      const sourceRgba = readRgbaPixel(sourcePixels.rgba, pixelOffset);

      if ((sourceRgba[3] ?? 0) <= VISIBLE_ALPHA_THRESHOLD) {
        mismatchedPixelCount += 1;
        pushSourcePixelMismatchSample(mismatchSamples, {
          x,
          y,
          reason: 'candidate-visible-where-source-transparent',
          candidateRgba,
          sourceRgba,
        });
        continue;
      }

      if (!rgbaPixelsEqual(candidateRgba, sourceRgba)) {
        mismatchedPixelCount += 1;
        pushSourcePixelMismatchSample(mismatchSamples, {
          x,
          y,
          reason: 'source-pixel-rgba-mismatch',
          candidateRgba,
          sourceRgba,
        });
        continue;
      }

      matchingPixelCount += 1;
    }
  }

  return {
    status: mismatchedPixelCount === 0 ? 'pass' : 'fail',
    candidateSize: {
      width: candidatePixels.width,
      height: candidatePixels.height,
    },
    sourceEditTargetSize: {
      width: sourcePixels.width,
      height: sourcePixels.height,
    },
    visibleCandidatePixelCount,
    sourceVisiblePixelCount: sourceVisibleStats.visiblePixelCount,
    visibleCandidateBBox: candidateVisibleStats.visibleBBox,
    sourceVisibleBBox: sourceVisibleStats.visibleBBox,
    matchingPixelCount,
    mismatchedPixelCount,
    mismatchSamples,
  };
}

function countVisiblePixels(pngPixels) {
  return createVisiblePixelStats(pngPixels).visiblePixelCount;
}

function createVisiblePixelStats(pngPixels) {
  let visiblePixelCount = 0;
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (let pixelOffset = 0; pixelOffset < pngPixels.rgba.length; pixelOffset += PNG_RGBA_CHANNEL_COUNT) {
    if ((pngPixels.rgba[pixelOffset + 3] ?? 0) > VISIBLE_ALPHA_THRESHOLD) {
      visiblePixelCount += 1;
      const pixelIndex = pixelOffset / PNG_RGBA_CHANNEL_COUNT;
      const x = pixelIndex % pngPixels.width;
      const y = Math.floor(pixelIndex / pngPixels.width);
      minimumX = Math.min(minimumX, x);
      minimumY = Math.min(minimumY, y);
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    }
  }

  return {
    visiblePixelCount,
    visibleBBox: visiblePixelCount > 0
      ? {
        minimumX,
        minimumY,
        maximumX,
        maximumY,
      }
      : null,
  };
}

function createSourceEditExtractionProof(sourcePixelMatch) {
  const sourceVisiblePixelCount = sourcePixelMatch.sourceVisiblePixelCount ?? 0;
  const visibleCandidatePixelCount = sourcePixelMatch.visibleCandidatePixelCount ?? 0;
  const removedSourceVisiblePixelCount = Math.max(0, sourceVisiblePixelCount - visibleCandidatePixelCount);
  const retainedSourceVisiblePixelRatio = sourceVisiblePixelCount > 0
    ? visibleCandidatePixelCount / sourceVisiblePixelCount
    : 0;
  const reason = visibleCandidatePixelCount < 1
    ? MISSING_VISIBLE_TARGET_PIXELS_ERROR_CODE
    : SUBJECT_REMOVAL_NOT_PERFORMED_ERROR_CODE;
  const status =
    visibleCandidatePixelCount >= 1 &&
    removedSourceVisiblePixelCount >= MINIMUM_REMOVED_SOURCE_VISIBLE_PIXEL_COUNT &&
    retainedSourceVisiblePixelRatio <= MAX_RETAINED_SOURCE_VISIBLE_PIXEL_RATIO
      ? 'pass'
      : 'fail';

  return {
    status,
    ...(status === 'fail' ? { reason } : {}),
    sourceVisiblePixelCount,
    visibleCandidatePixelCount,
    removedSourceVisiblePixelCount,
    retainedSourceVisiblePixelRatio: Number(retainedSourceVisiblePixelRatio.toFixed(6)),
    minimumRemovedSourceVisiblePixelCount: MINIMUM_REMOVED_SOURCE_VISIBLE_PIXEL_COUNT,
    maximumRetainedSourceVisiblePixelRatio: MAX_RETAINED_SOURCE_VISIBLE_PIXEL_RATIO,
  };
}

async function createRequestPackageGate({ requestPackagePath, pose, visibleBBox }) {
  const requestPackage = JSON.parse(await readFile(requestPackagePath, 'utf8'));
  const task = Array.isArray(requestPackage.tasks)
    ? requestPackage.tasks.find((candidateTask) => candidateTask?.pose === pose)
    : null;
  const allowedBBox = normalizeBBox(task?.verificationContract?.allowedBBox ?? requestPackage?.verificationContract?.allowedBBox);

  if (!allowedBBox) {
    return {
      status: 'skipped',
      reason: 'allowed-bbox-missing',
    };
  }

  if (!visibleBBox) {
    return {
      status: 'fail',
      reason: 'visible-bbox-missing',
      allowedBBox,
      visibleBBox: null,
    };
  }

  const status = isBBoxInsideAllowedBBox(visibleBBox, allowedBBox) ? 'pass' : 'fail';

  return {
    status,
    allowedBBox,
    visibleBBox,
  };
}

function normalizeBBox(bbox) {
  if (!isPlainObject(bbox)) {
    return null;
  }

  if (
    Number.isFinite(bbox.minimumX) &&
    Number.isFinite(bbox.minimumY) &&
    Number.isFinite(bbox.maximumX) &&
    Number.isFinite(bbox.maximumY)
  ) {
    return {
      minimumX: bbox.minimumX,
      minimumY: bbox.minimumY,
      maximumX: bbox.maximumX,
      maximumY: bbox.maximumY,
    };
  }

  if (
    Number.isFinite(bbox.x) &&
    Number.isFinite(bbox.y) &&
    Number.isFinite(bbox.width) &&
    Number.isFinite(bbox.height)
  ) {
    return {
      minimumX: bbox.x,
      minimumY: bbox.y,
      maximumX: bbox.x + bbox.width - 1,
      maximumY: bbox.y + bbox.height - 1,
    };
  }

  return null;
}

function isBBoxInsideAllowedBBox(visibleBBox, allowedBBox) {
  return (
    visibleBBox.minimumX >= allowedBBox.minimumX &&
    visibleBBox.minimumY >= allowedBBox.minimumY &&
    visibleBBox.maximumX <= allowedBBox.maximumX &&
    visibleBBox.maximumY <= allowedBBox.maximumY
  );
}

function readRgbaPixel(rgba, pixelOffset) {
  return [
    rgba[pixelOffset] ?? 0,
    rgba[pixelOffset + 1] ?? 0,
    rgba[pixelOffset + 2] ?? 0,
    rgba[pixelOffset + 3] ?? 0,
  ];
}

function rgbaPixelsEqual(candidateRgba, sourceRgba) {
  for (let channelIndex = 0; channelIndex < PNG_RGBA_CHANNEL_COUNT; channelIndex += 1) {
    if (candidateRgba[channelIndex] !== sourceRgba[channelIndex]) {
      return false;
    }
  }

  return true;
}

function pushSourcePixelMismatchSample(samples, sample) {
  if (samples.length < MAX_SOURCE_PIXEL_MISMATCH_SAMPLES) {
    samples.push(sample);
  }
}

function createSummarySourcePixelMatch(sourcePixelMatch) {
  return {
    status: sourcePixelMatch.status,
    visibleCandidatePixelCount: sourcePixelMatch.visibleCandidatePixelCount,
    sourceVisiblePixelCount: sourcePixelMatch.sourceVisiblePixelCount,
    visibleCandidateBBox: sourcePixelMatch.visibleCandidateBBox,
    matchingPixelCount: sourcePixelMatch.matchingPixelCount,
    mismatchedPixelCount: sourcePixelMatch.mismatchedPixelCount,
  };
}

function createSummarySourceEditExtraction(sourceEditExtraction) {
  return {
    status: sourceEditExtraction.status,
    ...(sourceEditExtraction.reason ? { reason: sourceEditExtraction.reason } : {}),
    sourceVisiblePixelCount: sourceEditExtraction.sourceVisiblePixelCount,
    visibleCandidatePixelCount: sourceEditExtraction.visibleCandidatePixelCount,
    removedSourceVisiblePixelCount: sourceEditExtraction.removedSourceVisiblePixelCount,
    retainedSourceVisiblePixelRatio: sourceEditExtraction.retainedSourceVisiblePixelRatio,
  };
}

function createSummaryRequestPackageGate(requestPackageGate) {
  return {
    status: requestPackageGate.status,
    ...(requestPackageGate.reason ? { reason: requestPackageGate.reason } : {}),
    ...(requestPackageGate.allowedBBox ? { allowedBBox: requestPackageGate.allowedBBox } : {}),
    ...(requestPackageGate.visibleBBox !== undefined ? { visibleBBox: requestPackageGate.visibleBBox } : {}),
  };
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
  const semanticErrorCodes = normalizeSemanticErrorCodes(parsedEvidence.semanticErrorCodes);

  if (findingCount < 1) {
    throw new Error('semantic rejection evidence must include at least one blocking finding or semantic error code');
  }

  return {
    status,
    findingCount,
    ...(semanticErrorCodes.length > 0 ? { semanticErrorCodes } : {}),
  };
}

function normalizeSemanticErrorCodes(rawSemanticErrorCodes) {
  if (!Array.isArray(rawSemanticErrorCodes)) {
    return [];
  }

  return rawSemanticErrorCodes
    .filter((semanticErrorCode) => typeof semanticErrorCode === 'string')
    .map((semanticErrorCode) => semanticErrorCode.trim())
    .filter((semanticErrorCode) => semanticErrorCode.length > 0);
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
    sourceEditTargetPath: cliOptions.sourceEditTarget ?? null,
    sourcePixelMatchRequired: cliOptions.sourcePixelMatchRequired ?? DEFAULT_SOURCE_PIXEL_MATCH_REQUIRED,
    subjectRemovalRequired: cliOptions.subjectRemovalRequired ?? DEFAULT_SUBJECT_REMOVAL_REQUIRED,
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
