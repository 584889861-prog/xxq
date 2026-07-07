import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_BASE_IMAGE_PATTERN = 'apps/web/public/live2d/study-companion/base/q-companion-base-{pose}.png';
const DEFAULT_CANDIDATE_PATTERN =
  'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-{pose}.png';
const DEFAULT_MASK_PATTERN =
  'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-{pose}-red-side-bow-mask.png';
const DEFAULT_OUTPUT_PATH = 'docs/superpowers/audits/companion-clean-base-edit-candidate-gate-current.json';
const DEFAULT_CANVAS_SIZE = 1024;
const RGBA_CHANNEL_COUNT = 4;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const MASK_ARTIFACT_MIN_VISIBLE_PIXELS = 256;
const MASK_ARTIFACT_COLOR_QUANTIZE_SHIFT = 4;
const LARGE_FLAT_REGION_PIXEL_COUNT_THRESHOLD = 512;
const LARGE_FLAT_REGION_RATIO_THRESHOLD = 0.1;
const LONG_FLAT_COLOR_RUN_THRESHOLD = 28;
const LOW_TEXTURE_VARIANCE_THRESHOLD = 5;
const LOW_TEXTURE_RATIO_THRESHOLD = 0.35;
const LARGE_FLAT_REGION_ARTIFACT_BLOCKER = 'masked-repair-large-flat-region-artifact';
const TARGET_RED_REMNANT_PIXEL_COUNT_THRESHOLD = 24;
const TARGET_RED_REMNANT_RATIO_THRESHOLD = 0.02;
const TARGET_RED_ACCESSORY_REMNANT_BLOCKER = 'masked-target-red-accessory-remnant';
const NON_HAIR_CONTAMINATION_MIN_VISIBLE_PIXELS = 256;
const NON_HAIR_CONTAMINATION_PIXEL_COUNT_THRESHOLD = 128;
const NON_HAIR_CONTAMINATION_RATIO_THRESHOLD = 0.08;
const NON_HAIR_CONTAMINATION_BLOCKER = 'masked-non-hair-contamination';

export async function validateCompanionCleanBaseEditCandidates({
  projectRoot = PROJECT_ROOT,
  poses = DEFAULT_POSES,
  baseImagePattern = DEFAULT_BASE_IMAGE_PATTERN,
  candidatePattern = DEFAULT_CANDIDATE_PATTERN,
  maskPattern = DEFAULT_MASK_PATTERN,
  canvasSize = DEFAULT_CANVAS_SIZE,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  validatePoseList(poses);
  validatePosePattern('baseImagePattern', baseImagePattern);
  validatePosePattern('candidatePattern', candidatePattern);
  validatePosePattern('maskPattern', maskPattern);
  validatePositiveInteger(canvasSize, 'canvasSize');

  const poseReports = {};
  let failedPoseCount = 0;

  for (const pose of poses) {
    const poseReport = await validatePoseCandidate({
      baseImagePath: resolveProjectInputPath({
        fieldName: `baseImagePath.${pose}`,
        inputPath: expandPosePattern(baseImagePattern, pose),
        projectRoot: resolvedProjectRoot,
      }),
      candidatePath: resolveProjectInputPath({
        fieldName: `candidatePath.${pose}`,
        inputPath: expandPosePattern(candidatePattern, pose),
        projectRoot: resolvedProjectRoot,
      }),
      canvasSize,
      maskPath: resolveProjectInputPath({
        fieldName: `maskPath.${pose}`,
        inputPath: expandPosePattern(maskPattern, pose),
        projectRoot: resolvedProjectRoot,
      }),
      pose,
      projectRoot: resolvedProjectRoot,
    });

    if (poseReport.status === 'fail') {
      failedPoseCount += 1;
    }
    poseReports[pose] = poseReport;
  }

  return {
    schemaVersion: 1,
    generatedAt,
    status: failedPoseCount > 0 ? 'fail' : 'pass',
    poseIds: poses,
    failedPoseCount,
    productionPromotionAllowed: false,
    manifestApprovalAllowed: false,
    canvasSize,
    baseImagePattern,
    candidatePattern,
    maskPattern,
    poses: poseReports,
  };
}

async function validatePoseCandidate({
  baseImagePath,
  candidatePath,
  canvasSize,
  maskPath,
  pose,
  projectRoot,
}) {
  try {
    const basePixels = await readPngRgbaPixels(baseImagePath);
    const candidatePixels = await readPngRgbaPixels(candidatePath);
    const maskPixels = await readPngRgbaPixels(maskPath);
    const blockers = [];

    if (candidatePixels.width !== canvasSize || candidatePixels.height !== canvasSize) {
      blockers.push('canvas-size-mismatch');
    }
    if (!candidatePixels.hasAlpha) {
      blockers.push('missing-alpha-channel');
    }
    if (
      basePixels.width !== candidatePixels.width
      || basePixels.height !== candidatePixels.height
      || maskPixels.width !== candidatePixels.width
      || maskPixels.height !== candidatePixels.height
    ) {
      blockers.push('dimension-mismatch');
    }

    const outsideMaskChangeReport = blockers.includes('dimension-mismatch')
      ? { maskVisiblePixelCount: countMaskVisiblePixels(maskPixels), outsideMaskChangedPixelCount: null }
      : createOutsideMaskChangeReport({ basePixels, candidatePixels, maskPixels });

    if (outsideMaskChangeReport.outsideMaskChangedPixelCount > 0) {
      blockers.push('outside-mask-pixels-changed');
    }

    const maskedRepairArtifactReport = blockers.includes('dimension-mismatch')
      ? createSkippedMaskedRepairArtifactReport()
      : createMaskedRepairArtifactReport({ candidatePixels, maskPixels });

    if (maskedRepairArtifactReport.hasLargeFlatRegionArtifact) {
      blockers.push(LARGE_FLAT_REGION_ARTIFACT_BLOCKER);
    }

    const targetRedRemnantReport = blockers.includes('dimension-mismatch')
      ? createSkippedTargetRedRemnantReport()
      : createTargetRedRemnantReport({ candidatePixels, maskPixels });

    if (targetRedRemnantReport.hasTargetRedAccessoryRemnant) {
      blockers.push(TARGET_RED_ACCESSORY_REMNANT_BLOCKER);
    }

    const maskedNonHairContaminationReport = blockers.includes('dimension-mismatch')
      ? createSkippedMaskedNonHairContaminationReport()
      : createMaskedNonHairContaminationReport({ candidatePixels, maskPixels });

    if (maskedNonHairContaminationReport.hasMaskedNonHairContamination) {
      blockers.push(NON_HAIR_CONTAMINATION_BLOCKER);
    }

    return {
      pose,
      status: blockers.length > 0 ? 'fail' : 'pass',
      blockers,
      baseImagePath: normalizeProjectRelativePath(baseImagePath, projectRoot),
      candidatePath: normalizeProjectRelativePath(candidatePath, projectRoot),
      maskPath: normalizeProjectRelativePath(maskPath, projectRoot),
      width: candidatePixels.width,
      height: candidatePixels.height,
      hasAlpha: candidatePixels.hasAlpha,
      maskVisiblePixelCount: outsideMaskChangeReport.maskVisiblePixelCount,
      outsideMaskChangedPixelCount: outsideMaskChangeReport.outsideMaskChangedPixelCount,
      largestMaskedFlatRegionPixelCount: maskedRepairArtifactReport.largestMaskedFlatRegionPixelCount,
      largestMaskedFlatRegionRatio: maskedRepairArtifactReport.largestMaskedFlatRegionRatio,
      maxMaskedFlatColorRunPx: maskedRepairArtifactReport.maxMaskedFlatColorRunPx,
      lowTextureMaskedPixelRatio: maskedRepairArtifactReport.lowTextureMaskedPixelRatio,
      maskedTargetRedRemnantPixelCount: targetRedRemnantReport.maskedTargetRedRemnantPixelCount,
      maskedTargetRedRemnantRatio: targetRedRemnantReport.maskedTargetRedRemnantRatio,
      maskedNonHairContaminationPixelCount:
        maskedNonHairContaminationReport.maskedNonHairContaminationPixelCount,
      maskedNonHairContaminationRatio:
        maskedNonHairContaminationReport.maskedNonHairContaminationRatio,
      productionPromotionAllowed: false,
      manifestApprovalAllowed: false,
    };
  } catch (error) {
    assert(error instanceof Error);

    return {
      pose,
      status: 'fail',
      blockers: ['candidate-read-error'],
      baseImagePath: normalizeProjectRelativePath(baseImagePath, projectRoot),
      candidatePath: normalizeProjectRelativePath(candidatePath, projectRoot),
      maskPath: normalizeProjectRelativePath(maskPath, projectRoot),
      errorMessage: error.message,
      productionPromotionAllowed: false,
      manifestApprovalAllowed: false,
    };
  }
}

function createOutsideMaskChangeReport({ basePixels, candidatePixels, maskPixels }) {
  let maskVisiblePixelCount = 0;
  let outsideMaskChangedPixelCount = 0;
  const pixelCount = candidatePixels.width * candidatePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const maskAlpha = maskPixels.rgba[pixelOffset + 3] ?? 0;

    if (maskAlpha > 0) {
      maskVisiblePixelCount += 1;
      continue;
    }

    if (
      basePixels.rgba[pixelOffset] !== candidatePixels.rgba[pixelOffset]
      || basePixels.rgba[pixelOffset + 1] !== candidatePixels.rgba[pixelOffset + 1]
      || basePixels.rgba[pixelOffset + 2] !== candidatePixels.rgba[pixelOffset + 2]
      || basePixels.rgba[pixelOffset + 3] !== candidatePixels.rgba[pixelOffset + 3]
    ) {
      outsideMaskChangedPixelCount += 1;
    }
  }

  return {
    maskVisiblePixelCount,
    outsideMaskChangedPixelCount,
  };
}

function createTargetRedRemnantReport({ candidatePixels, maskPixels }) {
  let maskVisiblePixelCount = 0;
  let maskedTargetRedRemnantPixelCount = 0;
  const pixelCount = candidatePixels.width * candidatePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (!isMaskPixelVisible(maskPixels, pixelIndex)) {
      continue;
    }

    maskVisiblePixelCount += 1;
    if (isTargetRedAccessoryPixel(candidatePixels, pixelIndex)) {
      maskedTargetRedRemnantPixelCount += 1;
    }
  }

  const maskedTargetRedRemnantRatio =
    maskVisiblePixelCount === 0 ? 0 : maskedTargetRedRemnantPixelCount / maskVisiblePixelCount;
  const hasTargetRedAccessoryRemnant =
    maskedTargetRedRemnantPixelCount >= TARGET_RED_REMNANT_PIXEL_COUNT_THRESHOLD
    && maskedTargetRedRemnantRatio >= TARGET_RED_REMNANT_RATIO_THRESHOLD;

  return {
    hasTargetRedAccessoryRemnant,
    maskedTargetRedRemnantPixelCount,
    maskedTargetRedRemnantRatio: Number(maskedTargetRedRemnantRatio.toFixed(4)),
  };
}

function createSkippedTargetRedRemnantReport() {
  return {
    hasTargetRedAccessoryRemnant: false,
    maskedTargetRedRemnantPixelCount: null,
    maskedTargetRedRemnantRatio: null,
  };
}

function createMaskedNonHairContaminationReport({ candidatePixels, maskPixels }) {
  const maskVisiblePixelCount = countMaskVisiblePixels(maskPixels);
  if (maskVisiblePixelCount < NON_HAIR_CONTAMINATION_MIN_VISIBLE_PIXELS) {
    return {
      hasMaskedNonHairContamination: false,
      maskedNonHairContaminationPixelCount: 0,
      maskedNonHairContaminationRatio: 0,
    };
  }

  let maskedNonHairContaminationPixelCount = 0;
  const pixelCount = candidatePixels.width * candidatePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (!isMaskPixelVisible(maskPixels, pixelIndex)) {
      continue;
    }

    if (!isPlausibleCleanBaseHairRepairPixel(candidatePixels, pixelIndex)) {
      maskedNonHairContaminationPixelCount += 1;
    }
  }

  const maskedNonHairContaminationRatio =
    maskedNonHairContaminationPixelCount / maskVisiblePixelCount;
  const hasMaskedNonHairContamination =
    maskedNonHairContaminationPixelCount >= NON_HAIR_CONTAMINATION_PIXEL_COUNT_THRESHOLD
    && maskedNonHairContaminationRatio >= NON_HAIR_CONTAMINATION_RATIO_THRESHOLD;

  return {
    hasMaskedNonHairContamination,
    maskedNonHairContaminationPixelCount,
    maskedNonHairContaminationRatio: Number(maskedNonHairContaminationRatio.toFixed(4)),
  };
}

function createSkippedMaskedNonHairContaminationReport() {
  return {
    hasMaskedNonHairContamination: false,
    maskedNonHairContaminationPixelCount: null,
    maskedNonHairContaminationRatio: null,
  };
}

function createMaskedRepairArtifactReport({ candidatePixels, maskPixels }) {
  const maskBounds = createMaskBounds(maskPixels);

  if (maskBounds.maskVisiblePixelCount < MASK_ARTIFACT_MIN_VISIBLE_PIXELS) {
    return {
      hasLargeFlatRegionArtifact: false,
      largestMaskedFlatRegionPixelCount: 0,
      largestMaskedFlatRegionRatio: 0,
      maxMaskedFlatColorRunPx: 0,
      lowTextureMaskedPixelRatio: 0,
    };
  }

  const largestMaskedFlatRegionPixelCount = countLargestMaskedFlatRegion({
    candidatePixels,
    maskPixels,
    maskBounds,
  });
  const maxMaskedFlatColorRunPx = countMaxMaskedFlatColorRun({
    candidatePixels,
    maskPixels,
    maskBounds,
  });
  const lowTextureMaskedPixelRatio = calculateLowTextureMaskedPixelRatio({
    candidatePixels,
    maskPixels,
    maskBounds,
  });
  const largestMaskedFlatRegionRatio =
    largestMaskedFlatRegionPixelCount / maskBounds.maskVisiblePixelCount;
  const hasLargeFlatRegionArtifact =
    largestMaskedFlatRegionPixelCount >= LARGE_FLAT_REGION_PIXEL_COUNT_THRESHOLD
    && largestMaskedFlatRegionRatio >= LARGE_FLAT_REGION_RATIO_THRESHOLD
    && maxMaskedFlatColorRunPx >= LONG_FLAT_COLOR_RUN_THRESHOLD
    && lowTextureMaskedPixelRatio >= LOW_TEXTURE_RATIO_THRESHOLD;

  return {
    hasLargeFlatRegionArtifact,
    largestMaskedFlatRegionPixelCount,
    largestMaskedFlatRegionRatio: Number(largestMaskedFlatRegionRatio.toFixed(4)),
    maxMaskedFlatColorRunPx,
    lowTextureMaskedPixelRatio: Number(lowTextureMaskedPixelRatio.toFixed(4)),
  };
}

function createSkippedMaskedRepairArtifactReport() {
  return {
    hasLargeFlatRegionArtifact: false,
    largestMaskedFlatRegionPixelCount: null,
    largestMaskedFlatRegionRatio: null,
    maxMaskedFlatColorRunPx: null,
    lowTextureMaskedPixelRatio: null,
  };
}

function createMaskBounds(maskPixels) {
  let maskVisiblePixelCount = 0;
  let minimumX = Infinity;
  let minimumY = Infinity;
  let maximumX = -1;
  let maximumY = -1;
  const pixelCount = maskPixels.width * maskPixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const maskAlpha = maskPixels.rgba[pixelOffset + 3] ?? 0;

    if (maskAlpha === 0) {
      continue;
    }

    const x = pixelIndex % maskPixels.width;
    const y = Math.floor(pixelIndex / maskPixels.width);
    maskVisiblePixelCount += 1;
    minimumX = Math.min(minimumX, x);
    minimumY = Math.min(minimumY, y);
    maximumX = Math.max(maximumX, x);
    maximumY = Math.max(maximumY, y);
  }

  return {
    maskVisiblePixelCount,
    minimumX,
    minimumY,
    maximumX,
    maximumY,
  };
}

function countLargestMaskedFlatRegion({ candidatePixels, maskPixels, maskBounds }) {
  const visitedPixels = new Uint8Array(candidatePixels.width * candidatePixels.height);
  let largestMaskedFlatRegionPixelCount = 0;

  for (let y = maskBounds.minimumY; y <= maskBounds.maximumY; y += 1) {
    for (let x = maskBounds.minimumX; x <= maskBounds.maximumX; x += 1) {
      const pixelIndex = y * candidatePixels.width + x;
      if (visitedPixels[pixelIndex] > 0 || !isMaskPixelVisible(maskPixels, pixelIndex)) {
        visitedPixels[pixelIndex] = 1;
        continue;
      }

      const quantizedColor = createQuantizedColorKey(candidatePixels, pixelIndex);
      const connectedPixelCount = countConnectedMaskedPixelsWithColor({
        candidatePixels,
        maskPixels,
        quantizedColor,
        startPixelIndex: pixelIndex,
        visitedPixels,
      });
      largestMaskedFlatRegionPixelCount = Math.max(
        largestMaskedFlatRegionPixelCount,
        connectedPixelCount,
      );
    }
  }

  return largestMaskedFlatRegionPixelCount;
}

function countConnectedMaskedPixelsWithColor({
  candidatePixels,
  maskPixels,
  quantizedColor,
  startPixelIndex,
  visitedPixels,
}) {
  const stack = [startPixelIndex];
  let connectedPixelCount = 0;
  visitedPixels[startPixelIndex] = 1;

  while (stack.length > 0) {
    const pixelIndex = stack.pop();
    connectedPixelCount += 1;
    const x = pixelIndex % candidatePixels.width;
    const y = Math.floor(pixelIndex / candidatePixels.width);

    for (const [deltaX, deltaY] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const neighborX = x + deltaX;
      const neighborY = y + deltaY;
      if (
        neighborX < 0
        || neighborY < 0
        || neighborX >= candidatePixels.width
        || neighborY >= candidatePixels.height
      ) {
        continue;
      }

      const neighborIndex = neighborY * candidatePixels.width + neighborX;
      if (visitedPixels[neighborIndex] > 0) {
        continue;
      }
      if (
        !isMaskPixelVisible(maskPixels, neighborIndex)
        || createQuantizedColorKey(candidatePixels, neighborIndex) !== quantizedColor
      ) {
        continue;
      }

      visitedPixels[neighborIndex] = 1;
      stack.push(neighborIndex);
    }
  }

  return connectedPixelCount;
}

function countMaxMaskedFlatColorRun({ candidatePixels, maskPixels, maskBounds }) {
  let maxMaskedFlatColorRunPx = 0;

  for (let y = maskBounds.minimumY; y <= maskBounds.maximumY; y += 1) {
    let currentQuantizedColor = '';
    let currentRunLength = 0;

    for (let x = maskBounds.minimumX; x <= maskBounds.maximumX; x += 1) {
      const pixelIndex = y * candidatePixels.width + x;

      if (!isMaskPixelVisible(maskPixels, pixelIndex)) {
        maxMaskedFlatColorRunPx = Math.max(maxMaskedFlatColorRunPx, currentRunLength);
        currentQuantizedColor = '';
        currentRunLength = 0;
        continue;
      }

      const quantizedColor = createQuantizedColorKey(candidatePixels, pixelIndex);
      if (quantizedColor === currentQuantizedColor) {
        currentRunLength += 1;
      } else {
        maxMaskedFlatColorRunPx = Math.max(maxMaskedFlatColorRunPx, currentRunLength);
        currentQuantizedColor = quantizedColor;
        currentRunLength = 1;
      }
    }

    maxMaskedFlatColorRunPx = Math.max(maxMaskedFlatColorRunPx, currentRunLength);
  }

  return maxMaskedFlatColorRunPx;
}

function calculateLowTextureMaskedPixelRatio({ candidatePixels, maskPixels, maskBounds }) {
  let sampledMaskedPixelCount = 0;
  let lowTextureMaskedPixelCount = 0;

  for (let y = maskBounds.minimumY; y <= maskBounds.maximumY; y += 1) {
    for (let x = maskBounds.minimumX; x <= maskBounds.maximumX; x += 1) {
      const pixelIndex = y * candidatePixels.width + x;
      if (!isMaskPixelVisible(maskPixels, pixelIndex)) {
        continue;
      }

      const localLuminanceVariance = calculateLocalMaskedLuminanceVariance({
        candidatePixels,
        maskPixels,
        x,
        y,
      });
      if (localLuminanceVariance === null) {
        continue;
      }

      sampledMaskedPixelCount += 1;
      if (localLuminanceVariance < LOW_TEXTURE_VARIANCE_THRESHOLD) {
        lowTextureMaskedPixelCount += 1;
      }
    }
  }

  return sampledMaskedPixelCount === 0
    ? 0
    : lowTextureMaskedPixelCount / sampledMaskedPixelCount;
}

function calculateLocalMaskedLuminanceVariance({ candidatePixels, maskPixels, x, y }) {
  let sampleCount = 0;
  let luminanceTotal = 0;
  let luminanceSquareTotal = 0;

  for (let deltaY = -1; deltaY <= 1; deltaY += 1) {
    for (let deltaX = -1; deltaX <= 1; deltaX += 1) {
      const sampleX = x + deltaX;
      const sampleY = y + deltaY;

      if (
        sampleX < 0
        || sampleY < 0
        || sampleX >= candidatePixels.width
        || sampleY >= candidatePixels.height
      ) {
        continue;
      }

      const samplePixelIndex = sampleY * candidatePixels.width + sampleX;
      if (!isMaskPixelVisible(maskPixels, samplePixelIndex)) {
        continue;
      }

      const luminance = calculatePixelLuminance(candidatePixels, samplePixelIndex);
      sampleCount += 1;
      luminanceTotal += luminance;
      luminanceSquareTotal += luminance * luminance;
    }
  }

  if (sampleCount < 5) {
    return null;
  }

  const meanLuminance = luminanceTotal / sampleCount;
  return luminanceSquareTotal / sampleCount - meanLuminance * meanLuminance;
}

function calculatePixelLuminance(pixels, pixelIndex) {
  const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;

  return (
    0.2126 * pixels.rgba[pixelOffset]
    + 0.7152 * pixels.rgba[pixelOffset + 1]
    + 0.0722 * pixels.rgba[pixelOffset + 2]
  );
}

function createQuantizedColorKey(pixels, pixelIndex) {
  const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;

  return [
    pixels.rgba[pixelOffset] >> MASK_ARTIFACT_COLOR_QUANTIZE_SHIFT,
    pixels.rgba[pixelOffset + 1] >> MASK_ARTIFACT_COLOR_QUANTIZE_SHIFT,
    pixels.rgba[pixelOffset + 2] >> MASK_ARTIFACT_COLOR_QUANTIZE_SHIFT,
  ].join(',');
}

function isTargetRedAccessoryPixel(pixels, pixelIndex) {
  const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
  const red = pixels.rgba[pixelOffset];
  const green = pixels.rgba[pixelOffset + 1];
  const blue = pixels.rgba[pixelOffset + 2];
  const alpha = pixels.rgba[pixelOffset + 3];

  return (
    alpha > 0
    && red >= 120
    && green <= 105
    && blue <= 120
    && red > green * 1.3
    && red > blue * 1.05
  );
}

function isPlausibleCleanBaseHairRepairPixel(pixels, pixelIndex) {
  const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
  const red = pixels.rgba[pixelOffset];
  const green = pixels.rgba[pixelOffset + 1];
  const blue = pixels.rgba[pixelOffset + 2];
  const alpha = pixels.rgba[pixelOffset + 3];

  if (alpha === 0) {
    return false;
  }

  const luminance = calculatePixelLuminance(pixels, pixelIndex);
  if (luminance < 95) {
    return true;
  }

  const { hue, saturation } = calculatePixelHueAndSaturation({ red, green, blue });
  return (
    red >= 160
    && blue >= 105
    && red >= green + 8
    && (hue >= 300 || hue <= 8 || saturation < 0.22)
  );
}

function calculatePixelHueAndSaturation({ red, green, blue }) {
  const normalizedRed = red / 255;
  const normalizedGreen = green / 255;
  const normalizedBlue = blue / 255;
  const maximumChannel = Math.max(normalizedRed, normalizedGreen, normalizedBlue);
  const minimumChannel = Math.min(normalizedRed, normalizedGreen, normalizedBlue);
  const channelDelta = maximumChannel - minimumChannel;
  const lightness = (maximumChannel + minimumChannel) / 2;
  const saturation = channelDelta === 0
    ? 0
    : channelDelta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;

  if (channelDelta !== 0) {
    if (maximumChannel === normalizedRed) {
      hue = 60 * (((normalizedGreen - normalizedBlue) / channelDelta) % 6);
    } else if (maximumChannel === normalizedGreen) {
      hue = 60 * ((normalizedBlue - normalizedRed) / channelDelta + 2);
    } else {
      hue = 60 * ((normalizedRed - normalizedGreen) / channelDelta + 4);
    }
  }

  return {
    hue: hue < 0 ? hue + 360 : hue,
    saturation,
  };
}

function isMaskPixelVisible(maskPixels, pixelIndex) {
  const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;

  return (maskPixels.rgba[pixelOffset + 3] ?? 0) > 0;
}

function countMaskVisiblePixels(maskPixels) {
  let maskVisiblePixelCount = 0;
  const pixelCount = maskPixels.width * maskPixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const maskAlpha = maskPixels.rgba[pixelOffset + 3] ?? 0;

    if (maskAlpha > 0) {
      maskVisiblePixelCount += 1;
    }
  }

  return maskVisiblePixelCount;
}

function validatePoseList(poses) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new Error('poses must be a non-empty array');
  }

  for (const pose of poses) {
    if (typeof pose !== 'string' || !SAFE_PATH_SEGMENT_PATTERN.test(pose)) {
      throw new Error('pose must be a safe path segment');
    }
  }
}

function validatePosePattern(fieldName, pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0 || !pattern.includes('{pose}')) {
    throw new Error(`${fieldName} must be a non-empty pattern containing {pose}`);
  }
}

function validatePositiveInteger(value, fieldName) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }
}

function expandPosePattern(pattern, pose) {
  return pattern.replaceAll('{pose}', pose);
}

function resolveProjectInputPath({ fieldName, inputPath, projectRoot }) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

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

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    } else if (argumentName === '--poses') {
      options.poses = argumentValue.split(',').map((pose) => pose.trim()).filter(Boolean);
    } else if (argumentName === '--base-image-pattern') {
      options.baseImagePattern = argumentValue;
    } else if (argumentName === '--candidate-pattern') {
      options.candidatePattern = argumentValue;
    } else if (argumentName === '--mask-pattern') {
      options.maskPattern = argumentValue;
    } else if (argumentName === '--canvas-size') {
      options.canvasSize = Number(argumentValue);
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(options.projectRoot ?? PROJECT_ROOT);
  const outputPath = resolveProjectInputPath({
    fieldName: 'out',
    inputPath: options.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot,
  });
  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: options.poses ?? DEFAULT_POSES,
    baseImagePattern: options.baseImagePattern ?? DEFAULT_BASE_IMAGE_PATTERN,
    candidatePattern: options.candidatePattern ?? DEFAULT_CANDIDATE_PATTERN,
    maskPattern: options.maskPattern ?? DEFAULT_MASK_PATTERN,
    canvasSize: options.canvasSize ?? DEFAULT_CANVAS_SIZE,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: report.status,
    poseCount: report.poseIds.length,
    failedPoseCount: report.failedPoseCount,
    productionPromotionAllowed: report.productionPromotionAllowed,
    manifestApprovalAllowed: report.manifestApprovalAllowed,
    outputPath: normalizeProjectRelativePath(outputPath, projectRoot),
  }, null, 2));
  process.exitCode = report.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
