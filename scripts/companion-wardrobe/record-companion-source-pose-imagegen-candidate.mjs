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
const PNG_COLOR_TYPE_TRUECOLOR = 2;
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
const SOURCE_POSE_BBOX_TOLERANCE_PX = 24;
const SOURCE_POSE_BBOX_MISMATCH_ERROR_CODE = 'source-pose-bbox-mismatch';
const GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY = 'blocked-by-generator-output-spec';
const CRITICAL_ANCHOR_BLOCKING_CATEGORY = 'critical-anchor-coverage-missing';
const SOURCE_POSE_GEOMETRY_BLOCKING_CATEGORY = 'source-pose-geometry-mismatch';
const REQUIRED_GENERATOR_MODE_NOT_HONORED_ERROR_CODE = 'required-generator-mode-not-honored';
const HARD_GATE_PASSED_STATUS = 'hard-gate-passed-awaiting-source-pose-review';
const GENERATOR_OUTPUT_SPEC_RETRY_LIMIT = 3;
const NATIVE_TRANSPARENT_GENERATOR_MODE = 'native-1024x1024-transparent-png-rgba';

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
  const outputHardSpecEvidence = createOutputHardSpecEvidence({ actual, expected });
  const outputHardSpecFailed = outputHardSpecEvidence.status === 'fail';
  const chromaKeyEvidence = await createChromaKeyEvidence(absoluteSourcePath);
  const criticalAnchorEvidence = outputHardSpecFailed
    ? []
    : await createCriticalAnchorEvidence({
      filePath: absoluteSourcePath,
      requestPackage,
    });
  const criticalAnchorEvidenceSkippedReason = outputHardSpecFailed && hasCriticalAnchorChecks(requestPackage)
    ? 'output-hard-spec-failed'
    : null;
  const preliminaryErrorCodes = createErrorCodes({ actual, expected, chromaKeyEvidence, criticalAnchorEvidence });
  const sourcePoseGeometryEvidence = preliminaryErrorCodes.length === 0
    ? await createSourcePoseGeometryEvidence({
      filePath: absoluteSourcePath,
      requestPackage,
      projectRoot: absoluteProjectRoot,
    })
    : createSkippedSourcePoseGeometryEvidence('basic-source-pose-hard-gate-failed');
  const baseErrorCodes = createErrorCodes({
    actual,
    expected,
    chromaKeyEvidence,
    criticalAnchorEvidence,
    sourcePoseGeometryEvidence,
  });
  const blockingCategory = createBlockingCategory({
    outputHardSpecEvidence,
    criticalAnchorEvidence,
    sourcePoseGeometryEvidence,
  });
  const requiredGeneratorModeNotHonored = createRequiredGeneratorModeNotHonored({
    actual,
    blockingCategory,
    expected,
    outputHardSpecEvidence,
    requestPackage,
  });
  const errorCodes = requiredGeneratorModeNotHonored
    ? appendUniqueErrorCode(baseErrorCodes, REQUIRED_GENERATOR_MODE_NOT_HONORED_ERROR_CODE)
    : baseErrorCodes;
  const status = errorCodes.length > 0 ? 'failed-hard-gate' : 'hard-gate-passed-awaiting-source-pose-review';
  const candidateOutputWriteAllowed = status === 'hard-gate-passed-awaiting-source-pose-review';
  const review = {
    schemaVersion: 1,
    generatedAt,
    sourceOutfitId: readRequiredRequestString(requestPackage, 'sourceOutfitId'),
    pose: readRequiredRequestString(requestPackage, 'pose'),
    operationType: requestPackage.operationType ?? 'full-outfit-source-pose-regeneration',
    status,
    blockingCategory,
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
    outputHardSpecEvidence,
    ...(blockingCategory === GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY
      ? { generatorOutputSpecBlocker: createGeneratorOutputSpecBlocker({ actual, expected, outputHardSpecEvidence }) }
      : {}),
    ...(requiredGeneratorModeNotHonored ? { requiredGeneratorModeNotHonored } : {}),
    chromaKeyEvidence,
    criticalAnchorEvidence,
    ...(criticalAnchorEvidenceSkippedReason ? { criticalAnchorEvidenceSkippedReason } : {}),
    sourcePoseGeometryEvidence,
    nextAction: createNextAction({ blockingCategory, status }),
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

function createErrorCodes({
  actual,
  expected,
  chromaKeyEvidence,
  criticalAnchorEvidence = [],
  sourcePoseGeometryEvidence = null,
}) {
  const errorCodes = createOutputHardSpecFailedChecks({ actual, expected });

  if (
    !actual.hasAlpha &&
    chromaKeyEvidence.matchingBorderPixelRatio >= CHROMA_KEY_BACKGROUND_MINIMUM_BORDER_RATIO
  ) {
    errorCodes.push('chroma-key-background');
  }

  for (const anchorEvidence of criticalAnchorEvidence) {
    if (anchorEvidence.status !== 'pass') {
      errorCodes.push(`critical-anchor-coverage-missing:${anchorEvidence.code}`);
    }
  }

  if (sourcePoseGeometryEvidence?.status === 'fail') {
    errorCodes.push(sourcePoseGeometryEvidence.errorCode ?? SOURCE_POSE_BBOX_MISMATCH_ERROR_CODE);
  }

  return errorCodes;
}

function createOutputHardSpecEvidence({ actual, expected }) {
  const failedChecks = createOutputHardSpecFailedChecks({ actual, expected });
  const failed = failedChecks.length > 0;

  return {
    status: failed ? 'fail' : 'pass',
    firstBlockingStage: failed ? 'output-hard-spec' : null,
    expectedCanvas: `${expected.width}x${expected.height}`,
    actualCanvas: `${actual.width}x${actual.height}`,
    expectedPngMode: expected.pngMode,
    actualPngMode: createPngModeLabel(actual.colorType),
    expectedAlpha: expected.alpha,
    actualHasAlpha: actual.hasAlpha,
    resizeCropOrTransformRepairAllowed: false,
    retryRequired: failed,
    candidateReviewMayContinue: !failed,
    failedChecks,
  };
}

function createBlockingCategory({
  outputHardSpecEvidence,
  criticalAnchorEvidence = [],
  sourcePoseGeometryEvidence = null,
}) {
  if (outputHardSpecEvidence.status === 'fail') {
    return GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY;
  }

  if (criticalAnchorEvidence.some((anchorEvidence) => anchorEvidence.status !== 'pass')) {
    return CRITICAL_ANCHOR_BLOCKING_CATEGORY;
  }

  if (sourcePoseGeometryEvidence?.status === 'fail') {
    return SOURCE_POSE_GEOMETRY_BLOCKING_CATEGORY;
  }

  return null;
}

function createGeneratorOutputSpecBlocker({ actual, expected, outputHardSpecEvidence }) {
  return {
    status: GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY,
    expectedCanvas: `${expected.width}x${expected.height}`,
    actualCanvas: `${actual.width}x${actual.height}`,
    expectedPngMode: expected.pngMode,
    actualPngMode: createPngModeLabel(actual.colorType),
    expectedAlpha: expected.alpha,
    actualHasAlpha: actual.hasAlpha,
    failedChecks: [...outputHardSpecEvidence.failedChecks],
    retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
    resizeCropOrTransformRepairAllowed: false,
  };
}

function createRequiredGeneratorModeNotHonored({
  actual,
  blockingCategory,
  expected,
  outputHardSpecEvidence,
  requestPackage,
}) {
  if (
    blockingCategory !== GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY ||
    !requiresNativeTransparentGeneratorMode(requestPackage)
  ) {
    return null;
  }

  return {
    status: REQUIRED_GENERATOR_MODE_NOT_HONORED_ERROR_CODE,
    requiredGeneratorMode: NATIVE_TRANSPARENT_GENERATOR_MODE,
    blockingCategory,
    expectedCanvas: `${expected.width}x${expected.height}`,
    actualCanvas: `${actual.width}x${actual.height}`,
    expectedPngMode: expected.pngMode,
    actualPngMode: createPngModeLabel(actual.colorType),
    expectedAlpha: expected.alpha,
    actualHasAlpha: actual.hasAlpha,
    failedChecks: [...outputHardSpecEvidence.failedChecks],
    retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
    switchGeneratorExecutorRequired: true,
    resizeCropAlphaRepairAllowed: false,
  };
}

function requiresNativeTransparentGeneratorMode(requestPackage) {
  if (requestPackage?.generatorModeRequirement === NATIVE_TRANSPARENT_GENERATOR_MODE) {
    return true;
  }

  if (requestPackage?.modelConfig?.mode === NATIVE_TRANSPARENT_GENERATOR_MODE) {
    return true;
  }

  if (!Array.isArray(requestPackage?.tasks)) {
    return false;
  }

  return requestPackage.tasks.some((task) => task?.generatorModeRequirement === NATIVE_TRANSPARENT_GENERATOR_MODE);
}

function appendUniqueErrorCode(errorCodes, errorCode) {
  if (errorCodes.includes(errorCode)) {
    return errorCodes;
  }

  return [...errorCodes, errorCode];
}

function createOutputHardSpecFailedChecks({ actual, expected }) {
  const failedChecks = [];

  if (actual.width !== expected.width || actual.height !== expected.height) {
    failedChecks.push('canvas-size-mismatch');
  }

  if (expected.alpha && !actual.hasAlpha) {
    failedChecks.push('missing-alpha-channel');
  }

  if (expected.pngMode === DEFAULT_EXPECTED_PNG_MODE && actual.colorType !== PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    failedChecks.push('png-mode-not-rgba');
  }

  return failedChecks;
}

function createPngModeLabel(colorType) {
  if (colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    return 'RGBA';
  }

  if (colorType === PNG_COLOR_TYPE_TRUECOLOR) {
    return 'RGB';
  }

  return `PNG_COLOR_TYPE_${colorType}`;
}

async function createSourcePoseGeometryEvidence({ filePath, requestPackage, projectRoot }) {
  const basePosePath = readRequiredRequestString(requestPackage, 'basePosePath');
  const absoluteBasePosePath = resolveProjectPath({
    fieldName: 'basePosePath',
    inputPath: basePosePath,
    projectRoot,
  });

  try {
    const candidatePixels = await readPngRgbaPixels(filePath);
    const basePixels = await readPngRgbaPixels(absoluteBasePosePath);
    const candidateVisibleBBox = createVisibleAlphaBBox(candidatePixels);
    const baseVisibleBBox = createVisibleAlphaBBox(basePixels);

    if (!candidateVisibleBBox || !baseVisibleBBox) {
      return {
        status: 'fail',
        errorCode: SOURCE_POSE_BBOX_MISMATCH_ERROR_CODE,
        reason: 'missing-visible-alpha-bbox',
        candidateVisibleBBox,
        baseVisibleBBox,
        tolerancePx: SOURCE_POSE_BBOX_TOLERANCE_PX,
      };
    }

    const bboxDelta = createBBoxDelta({ baseBBox: baseVisibleBBox, candidateBBox: candidateVisibleBBox });
    const maximumAbsoluteDelta = calculateMaximumAbsoluteDelta(bboxDelta);

    return {
      status: maximumAbsoluteDelta <= SOURCE_POSE_BBOX_TOLERANCE_PX ? 'pass' : 'fail',
      errorCode: SOURCE_POSE_BBOX_MISMATCH_ERROR_CODE,
      reason: maximumAbsoluteDelta <= SOURCE_POSE_BBOX_TOLERANCE_PX
        ? null
        : SOURCE_POSE_BBOX_MISMATCH_ERROR_CODE,
      basePosePath: normalizeProjectRelativePath(absoluteBasePosePath, projectRoot),
      baseVisibleBBox,
      candidateVisibleBBox,
      bboxDelta,
      maximumAbsoluteDelta,
      tolerancePx: SOURCE_POSE_BBOX_TOLERANCE_PX,
    };
  } catch (error) {
    return {
      status: 'fail',
      errorCode: 'source-pose-base-read-failed',
      reason: 'source-pose-base-read-failed',
      basePosePath,
      message: error instanceof Error ? error.message : String(error),
      tolerancePx: SOURCE_POSE_BBOX_TOLERANCE_PX,
    };
  }
}

function createSkippedSourcePoseGeometryEvidence(reason) {
  return {
    status: 'skipped',
    reason,
    tolerancePx: SOURCE_POSE_BBOX_TOLERANCE_PX,
  };
}

function createVisibleAlphaBBox(pngPixels) {
  let visiblePixelCount = 0;
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < pngPixels.height; y += 1) {
    for (let x = 0; x < pngPixels.width; x += 1) {
      const alpha = pngPixels.rgba[(y * pngPixels.width + x) * PNG_RGBA_CHANNEL_COUNT + 3] ?? 0;

      if (alpha <= 0) {
        continue;
      }

      visiblePixelCount += 1;
      minimumX = Math.min(minimumX, x);
      minimumY = Math.min(minimumY, y);
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    }
  }

  return visiblePixelCount > 0
    ? { minimumX, minimumY, maximumX, maximumY }
    : null;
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

async function createCriticalAnchorEvidence({ filePath, requestPackage }) {
  const criticalAnchorChecks = Array.isArray(requestPackage.criticalAnchorChecks)
    ? requestPackage.criticalAnchorChecks
    : [];

  if (criticalAnchorChecks.length === 0) {
    return [];
  }

  const pngPixels = await readPngRgbaPixels(filePath);

  return criticalAnchorChecks.map((anchorCheck) =>
    createCriticalAnchorCheckEvidence({
      anchorCheck,
      pngPixels,
    }));
}

function hasCriticalAnchorChecks(requestPackage) {
  return Array.isArray(requestPackage.criticalAnchorChecks) && requestPackage.criticalAnchorChecks.length > 0;
}

function createCriticalAnchorCheckEvidence({ anchorCheck, pngPixels }) {
  const code = normalizeCriticalAnchorString(anchorCheck.code, 'critical-anchor');
  const anchorCenterX = normalizeNonNegativeInteger(anchorCheck.x, `${code}.x`);
  const anchorCenterY = normalizeNonNegativeInteger(anchorCheck.y, `${code}.y`);
  const radius = normalizePositiveInteger(`${code}.radius`, anchorCheck.radius);
  const minimumMatchingPixelCount = normalizePositiveInteger(
    `${code}.minimumMatchingPixelCount`,
    anchorCheck.minimumMatchingPixelCount,
  );
  const alphaMinimum = normalizeAlphaMinimum(anchorCheck.alphaMinimum);
  const rgbMaximum = normalizeRgbTriplet(anchorCheck.rgbMaximum, `${code}.rgbMaximum`);
  let checkedPixelCount = 0;
  let matchingPixelCount = 0;

  for (
    let y = Math.max(0, anchorCenterY - radius);
    y <= Math.min(pngPixels.height - 1, anchorCenterY + radius);
    y += 1
  ) {
    for (
      let x = Math.max(0, anchorCenterX - radius);
      x <= Math.min(pngPixels.width - 1, anchorCenterX + radius);
      x += 1
    ) {
      const deltaX = x - anchorCenterX;
      const deltaY = y - anchorCenterY;

      if ((deltaX * deltaX) + (deltaY * deltaY) > radius * radius) {
        continue;
      }

      checkedPixelCount += 1;
      const pixelOffset = (y * pngPixels.width + x) * PNG_RGBA_CHANNEL_COUNT;

      if (
        pngPixels.rgba[pixelOffset] <= rgbMaximum[0] &&
        pngPixels.rgba[pixelOffset + 1] <= rgbMaximum[1] &&
        pngPixels.rgba[pixelOffset + 2] <= rgbMaximum[2] &&
        (pngPixels.rgba[pixelOffset + 3] ?? 0) >= alphaMinimum
      ) {
        matchingPixelCount += 1;
      }
    }
  }

  return {
    code,
    slot: normalizeCriticalAnchorString(anchorCheck.slot, ''),
    itemId: normalizeCriticalAnchorString(anchorCheck.itemId, ''),
    anchorId: normalizeCriticalAnchorString(anchorCheck.anchorId, ''),
    center: {
      x: anchorCenterX,
      y: anchorCenterY,
    },
    radius,
    rgbMaximum,
    alphaMinimum,
    checkedPixelCount,
    matchingPixelCount,
    minimumMatchingPixelCount,
    status: matchingPixelCount >= minimumMatchingPixelCount ? 'pass' : 'fail',
  };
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

function createNextAction({ blockingCategory, status }) {
  if (blockingCategory === GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY) {
    return 'Reject this generated source-pose image as blocked-by-generator-output-spec. Do not copy to any candidate output path, do not resize, crop, transform, chroma-key-repair, run PS layer comparison, copy to production, or approve in manifest. Continue only with a generator path that can produce native 1024x1024 transparent PNG RGBA full canvas, or record the item as generator-output-spec blocked.';
  }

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
  const existingCandidateReviewAttempts = Array.isArray(existingSummary.candidateReviewAttempts)
    ? existingSummary.candidateReviewAttempts
    : existingCandidateReviews;
  const normalizedReviewPath = normalizeProjectRelativePath(reviewPath, projectRoot);
  const summaryReviewEntry = {
    generatedAt,
    sourceOutfitId: review.sourceOutfitId,
    pose: review.pose,
    status: review.status,
    blockingCategory: review.blockingCategory,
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
    ...(review.generatorOutputSpecBlocker
      ? { generatorOutputSpecBlocker: review.generatorOutputSpecBlocker }
      : {}),
    ...(review.requiredGeneratorModeNotHonored
      ? { requiredGeneratorModeNotHonored: review.requiredGeneratorModeNotHonored }
      : {}),
  };
  const retainedCandidateReviewAttempts = existingCandidateReviewAttempts.filter((candidateReview) =>
    candidateReview?.reviewPath !== normalizedReviewPath,
  );
  const candidateReviewAttempts = [...retainedCandidateReviewAttempts, summaryReviewEntry].sort(compareCandidateReviews);
  const sourcePoseAttemptStats = createSourcePoseAttemptStats(candidateReviewAttempts);
  const retainedCandidateReviews = existingCandidateReviews.filter((candidateReview) =>
    !isSameCandidateSummaryEntry({
      candidateReview,
      normalizedReviewPath,
      review,
    }),
  );
  const candidateReviews = createLatestCandidateReviews([
    ...retainedCandidateReviews,
    summaryReviewEntry,
  ]);
  const blockedCandidateCount = candidateReviews.filter((candidateReview) => candidateReview.status !== HARD_GATE_PASSED_STATUS).length;
  const generatorOutputSpecBlockedCandidateCount = candidateReviews.filter((candidateReview) =>
    candidateReview.blockingCategory === GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY).length;
  const requiredGeneratorModeNotHonoredCandidateCount = candidateReviews.filter((candidateReview) =>
    candidateReview.requiredGeneratorModeNotHonored).length;
  const sourcePoseGeometryBlockedCandidateCount = candidateReviews.filter((candidateReview) =>
    candidateReview.blockingCategory === SOURCE_POSE_GEOMETRY_BLOCKING_CATEGORY).length;
  const blockedCandidateAttemptCount = candidateReviewAttempts.filter((candidateReview) => candidateReview.status !== HARD_GATE_PASSED_STATUS).length;
  const generatorOutputSpecBlockedAttemptCount = candidateReviewAttempts.filter((candidateReview) =>
    candidateReview.blockingCategory === GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY).length;
  const requiredGeneratorModeNotHonoredAttemptCount = candidateReviewAttempts.filter((candidateReview) =>
    candidateReview.requiredGeneratorModeNotHonored).length;
  const sourcePoseGeometryBlockedAttemptCount = candidateReviewAttempts.filter((candidateReview) =>
    candidateReview.blockingCategory === SOURCE_POSE_GEOMETRY_BLOCKING_CATEGORY).length;
  const repeatedGeneratorOutputSpecBlockedPoseCount = sourcePoseAttemptStats.filter((sourcePoseAttemptStat) =>
    sourcePoseAttemptStat.generatorOutputSpecBlockedAttemptCount >= GENERATOR_OUTPUT_SPEC_RETRY_LIMIT).length;
  const status = createSummaryStatus({
    blockedCandidateCount,
    generatorOutputSpecBlockedCandidateCount,
  });

  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(summaryPath, `${JSON.stringify({
    ...existingSummary,
    schemaVersion: 1,
    generatedAt,
    status,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    summary: {
      candidateReviewCount: candidateReviews.length,
      candidateReviewAttemptCount: candidateReviewAttempts.length,
      blockedCandidateCount,
      blockedCandidateAttemptCount,
      hardGatePassedCandidateCount: candidateReviews.length - blockedCandidateCount,
      generatorOutputSpecBlockedCandidateCount,
      generatorOutputSpecBlockedAttemptCount,
      requiredGeneratorModeNotHonoredCandidateCount,
      requiredGeneratorModeNotHonoredAttemptCount,
      sourcePoseGeometryBlockedCandidateCount,
      sourcePoseGeometryBlockedAttemptCount,
      repeatedGeneratorOutputSpecBlockedPoseCount,
      generatorOutputSpecRetryLimit: GENERATOR_OUTPUT_SPEC_RETRY_LIMIT,
    },
    sourcePoseAttemptStats,
    candidateReviewAttempts,
    candidateReviews,
  }, null, 2)}\n`, 'utf8');
}

function createLatestCandidateReviews(candidateReviews) {
  const latestCandidateReviewsBySourcePose = new Map();

  for (const candidateReview of candidateReviews) {
    const sourcePoseKey = createSourcePoseKey(candidateReview);
    const existingCandidateReview = latestCandidateReviewsBySourcePose.get(sourcePoseKey);

    if (!existingCandidateReview || compareCandidateReviews(existingCandidateReview, candidateReview) < 0) {
      latestCandidateReviewsBySourcePose.set(sourcePoseKey, candidateReview);
    }
  }

  return Array.from(latestCandidateReviewsBySourcePose.values()).sort(compareCandidateReviews);
}

function createSourcePoseAttemptStats(candidateReviewAttempts) {
  const attemptGroups = new Map();

  for (const candidateReviewAttempt of candidateReviewAttempts) {
    const sourcePoseKey = createSourcePoseKey(candidateReviewAttempt);
    const attemptGroup = attemptGroups.get(sourcePoseKey) ?? [];
    attemptGroup.push(candidateReviewAttempt);
    attemptGroups.set(sourcePoseKey, attemptGroup);
  }

  return Array.from(attemptGroups.values())
    .map(createSourcePoseAttemptStat)
    .sort(compareSourcePoseAttemptStats);
}

function createSourcePoseAttemptStat(candidateReviewAttempts) {
  const sortedCandidateReviewAttempts = [...candidateReviewAttempts].sort(compareCandidateReviews);
  const latestCandidateReviewAttempt = sortedCandidateReviewAttempts.at(-1);
  const blockedAttemptCount = sortedCandidateReviewAttempts.filter((candidateReviewAttempt) =>
    candidateReviewAttempt.status !== HARD_GATE_PASSED_STATUS).length;
  const generatorOutputSpecBlockedAttemptCount = sortedCandidateReviewAttempts.filter((candidateReviewAttempt) =>
    candidateReviewAttempt.blockingCategory === GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY).length;
  const requiredGeneratorModeNotHonoredAttemptCount = sortedCandidateReviewAttempts.filter((candidateReviewAttempt) =>
    candidateReviewAttempt.requiredGeneratorModeNotHonored).length;
  const sourcePoseGeometryBlockedAttemptCount = sortedCandidateReviewAttempts.filter((candidateReviewAttempt) =>
    candidateReviewAttempt.blockingCategory === SOURCE_POSE_GEOMETRY_BLOCKING_CATEGORY).length;
  const requiresNativeTransparentGenerator = generatorOutputSpecBlockedAttemptCount >= GENERATOR_OUTPUT_SPEC_RETRY_LIMIT;

  return {
    sourceOutfitId: latestCandidateReviewAttempt.sourceOutfitId,
    pose: latestCandidateReviewAttempt.pose,
    attemptCount: sortedCandidateReviewAttempts.length,
    blockedAttemptCount,
    generatorOutputSpecBlockedAttemptCount,
    requiredGeneratorModeNotHonoredAttemptCount,
    sourcePoseGeometryBlockedAttemptCount,
    latestStatus: latestCandidateReviewAttempt.status,
    latestReviewPath: latestCandidateReviewAttempt.reviewPath,
    retrySameGeneratorWithoutNativeSpecChangeAllowed: !requiresNativeTransparentGenerator,
    nextRequiredGeneratorMode: requiresNativeTransparentGenerator ? NATIVE_TRANSPARENT_GENERATOR_MODE : null,
  };
}

function createSourcePoseKey(candidateReview) {
  return `${candidateReview?.sourceOutfitId ?? ''}\u0000${candidateReview?.pose ?? ''}`;
}

function compareSourcePoseAttemptStats(leftStat, rightStat) {
  return (
    String(leftStat.sourceOutfitId).localeCompare(String(rightStat.sourceOutfitId)) ||
    String(leftStat.pose).localeCompare(String(rightStat.pose))
  );
}

function createSummaryStatus({
  blockedCandidateCount,
  generatorOutputSpecBlockedCandidateCount,
}) {
  if (blockedCandidateCount === 0) {
    return 'hard-gate-passed-awaiting-source-pose-review';
  }

  if (
    generatorOutputSpecBlockedCandidateCount > 0 &&
    generatorOutputSpecBlockedCandidateCount === blockedCandidateCount
  ) {
    return GENERATOR_OUTPUT_SPEC_BLOCKING_CATEGORY;
  }

  return 'blocked';
}

function isSameCandidateSummaryEntry({ candidateReview, normalizedReviewPath, review }) {
  if (candidateReview?.reviewPath === normalizedReviewPath) {
    return true;
  }

  return (
    candidateReview?.sourceOutfitId === review.sourceOutfitId &&
    candidateReview?.pose === review.pose
  );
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

function normalizeCriticalAnchorString(value, fallbackValue) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return fallbackValue;
  }

  return value.trim();
}

function normalizeNonNegativeInteger(value, fieldName) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 0) {
    throw new Error(`${fieldName} must be a non-negative integer`);
  }

  return numericValue;
}

function normalizePositiveInteger(fieldName, value) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 1) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return numericValue;
}

function normalizeAlphaMinimum(value) {
  if (value === undefined || value === null) {
    return 1;
  }

  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 0 || numericValue > 255) {
    throw new Error('alphaMinimum must be an integer from 0 to 255');
  }

  return numericValue;
}

function normalizeRgbTriplet(value, fieldName) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error(`${fieldName} must be an RGB triplet`);
  }

  return value.map((channelValue, channelIndex) => {
    const numericValue = Number(channelValue);

    if (!Number.isInteger(numericValue) || numericValue < 0 || numericValue > 255) {
      throw new Error(`${fieldName}[${channelIndex}] must be an integer from 0 to 255`);
    }

    return numericValue;
  });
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
