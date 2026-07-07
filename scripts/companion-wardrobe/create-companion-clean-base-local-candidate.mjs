import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_BASE_IMAGE_PATTERN = 'apps/web/public/live2d/study-companion/base/q-companion-base-{pose}.png';
const DEFAULT_MASK_PATTERN =
  'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-{pose}-red-side-bow-mask.png';
const DEFAULT_OUTPUT_PATTERN =
  'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-local-v001/q-companion-base-{pose}.png';
const DEFAULT_EFFECTIVE_MASK_OUTPUT_PATTERN =
  'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-local-v001/masks/q-companion-base-{pose}-effective-mask.png';
const DEFAULT_REPORT_PATH = 'docs/superpowers/audits/companion-clean-base-local-candidate-execution-current.json';
const CLEAN_BASE_CANDIDATE_ROOT = 'docs/superpowers/audits/clean-base-edit-candidates';
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const RGBA_CHANNEL_COUNT = 4;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const MAX_DONOR_SEARCH_RADIUS = 34;
const DEFAULT_EXPAND_CONNECTED_RED_PIXELS = true;
const DEFAULT_RED_PIXEL_DILATION_PX = 3;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionCleanBaseLocalCandidates({
  projectRoot = PROJECT_ROOT,
  poses = DEFAULT_POSES,
  baseImagePattern = DEFAULT_BASE_IMAGE_PATTERN,
  maskPattern = DEFAULT_MASK_PATTERN,
  outputPattern = DEFAULT_OUTPUT_PATTERN,
  effectiveMaskOutputPattern = DEFAULT_EFFECTIVE_MASK_OUTPUT_PATTERN,
  expandConnectedRedPixels = DEFAULT_EXPAND_CONNECTED_RED_PIXELS,
  redPixelDilationPx = DEFAULT_RED_PIXEL_DILATION_PX,
  reportPath = null,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  validatePoseList(poses);
  validatePosePattern('baseImagePattern', baseImagePattern);
  validatePosePattern('maskPattern', maskPattern);
  validatePosePattern('outputPattern', outputPattern);
  validatePosePattern('effectiveMaskOutputPattern', effectiveMaskOutputPattern);
  validateBoolean(expandConnectedRedPixels, 'expandConnectedRedPixels');
  validateNonNegativeInteger(redPixelDilationPx, 'redPixelDilationPx');
  validateOutputPattern({ fieldName: 'outputPattern', outputPattern, projectRoot: resolvedProjectRoot });
  validateOutputPattern({
    fieldName: 'effectiveMaskOutputPattern',
    outputPattern: effectiveMaskOutputPattern,
    projectRoot: resolvedProjectRoot,
  });

  const candidates = [];
  let changedMaskPixelCount = 0;
  let changedOutsideMaskPixelCount = 0;

  for (const pose of poses) {
    const baseImagePath = resolveProjectInputPath({
      fieldName: `baseImagePath.${pose}`,
      inputPath: expandPosePattern(baseImagePattern, pose),
      projectRoot: resolvedProjectRoot,
    });
    const maskPath = resolveProjectInputPath({
      fieldName: `maskPath.${pose}`,
      inputPath: expandPosePattern(maskPattern, pose),
      projectRoot: resolvedProjectRoot,
    });
    const outputPath = resolveProjectOutputPath({
      fieldName: `outputPath.${pose}`,
      outputPath: expandPosePattern(outputPattern, pose),
      projectRoot: resolvedProjectRoot,
    });
    const effectiveMaskOutputPath = resolveProjectOutputPath({
      fieldName: `effectiveMaskOutputPath.${pose}`,
      outputPath: expandPosePattern(effectiveMaskOutputPattern, pose),
      projectRoot: resolvedProjectRoot,
    });
    const basePixels = await readPngRgbaPixels(baseImagePath);
    const maskPixels = await readPngRgbaPixels(maskPath);

    if (basePixels.width !== maskPixels.width || basePixels.height !== maskPixels.height) {
      throw new Error(`mask dimensions must match base image for pose ${pose}`);
    }

    const effectiveMaskPixels = createEffectiveMaskPixels({
      basePixels,
      expandConnectedRedPixels,
      maskPixels,
      redPixelDilationPx,
    });
    const candidatePixels = createLocalCandidatePixels({ basePixels, maskPixels: effectiveMaskPixels });
    const changeReport = createChangeReport({ basePixels, candidatePixels, maskPixels: effectiveMaskPixels });
    await mkdir(path.dirname(outputPath), { recursive: true });
    await mkdir(path.dirname(effectiveMaskOutputPath), { recursive: true });
    await writeFile(outputPath, encodeRgbaPng(candidatePixels));
    await writeFile(effectiveMaskOutputPath, encodeRgbaPng(effectiveMaskPixels));

    changedMaskPixelCount += changeReport.changedMaskPixelCount;
    changedOutsideMaskPixelCount += changeReport.changedOutsideMaskPixelCount;
    candidates.push({
      pose,
      baseImagePath: normalizeProjectRelativePath(baseImagePath, resolvedProjectRoot),
      maskPath: normalizeProjectRelativePath(maskPath, resolvedProjectRoot),
      effectiveMaskOutputPath: normalizeProjectRelativePath(effectiveMaskOutputPath, resolvedProjectRoot),
      outputPath: normalizeProjectRelativePath(outputPath, resolvedProjectRoot),
      width: candidatePixels.width,
      height: candidatePixels.height,
      changedMaskPixelCount: changeReport.changedMaskPixelCount,
      changedOutsideMaskPixelCount: changeReport.changedOutsideMaskPixelCount,
    });
  }

  const report = {
    schemaVersion: 1,
    generatedAt,
    status: changedOutsideMaskPixelCount === 0 ? 'completed' : 'completed-with-outside-mask-changes',
    generatorMode: 'local-same-coordinate-mask-inpaint-clean-base-red-side-bow-removal',
    expandConnectedRedPixels,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    poseCount: poses.length,
    changedMaskPixelCount,
    changedOutsideMaskPixelCount,
    candidates,
  };

  if (reportPath) {
    const resolvedReportPath = resolveProjectOutputPath({
      fieldName: 'reportPath',
      outputPath: reportPath,
      projectRoot: resolvedProjectRoot,
    });
    await mkdir(path.dirname(resolvedReportPath), { recursive: true });
    await writeFile(resolvedReportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  return report;
}

function createEffectiveMaskPixels({
  basePixels,
  expandConnectedRedPixels,
  maskPixels,
  redPixelDilationPx,
}) {
  const pixelCount = basePixels.width * basePixels.height;
  const effectiveMaskAlpha = new Uint8Array(pixelCount);
  const queue = [];

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    if ((maskPixels.rgba[pixelOffset + 3] ?? 0) > 0) {
      effectiveMaskAlpha[pixelIndex] = 255;
      queue.push(pixelIndex);
    }
  }

  if (expandConnectedRedPixels) {
    for (let queueIndex = 0; queueIndex < queue.length; queueIndex += 1) {
      const pixelIndex = queue[queueIndex];
      const x = pixelIndex % basePixels.width;
      const y = Math.floor(pixelIndex / basePixels.width);

      for (let neighborY = Math.max(0, y - 1); neighborY <= Math.min(basePixels.height - 1, y + 1); neighborY += 1) {
        for (let neighborX = Math.max(0, x - 1); neighborX <= Math.min(basePixels.width - 1, x + 1); neighborX += 1) {
          const neighborIndex = neighborY * basePixels.width + neighborX;
          if (effectiveMaskAlpha[neighborIndex] > 0) {
            continue;
          }

          const neighborOffset = neighborIndex * RGBA_CHANNEL_COUNT;
          if (
            isDarkRedBowPixel([
              basePixels.rgba[neighborOffset],
              basePixels.rgba[neighborOffset + 1],
              basePixels.rgba[neighborOffset + 2],
              basePixels.rgba[neighborOffset + 3],
            ])
          ) {
            effectiveMaskAlpha[neighborIndex] = 255;
            queue.push(neighborIndex);
          }
        }
      }
    }
  }

  const dilatedMaskAlpha = dilateMaskAlpha({
    height: basePixels.height,
    maskAlpha: effectiveMaskAlpha,
    radius: redPixelDilationPx,
    width: basePixels.width,
  });
  const rgba = Buffer.alloc(pixelCount * RGBA_CHANNEL_COUNT);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const alpha = dilatedMaskAlpha[pixelIndex];
    rgba[pixelOffset] = 255;
    rgba[pixelOffset + 1] = 255;
    rgba[pixelOffset + 2] = 255;
    rgba[pixelOffset + 3] = alpha;
  }

  return {
    width: basePixels.width,
    height: basePixels.height,
    rgba,
  };
}

function dilateMaskAlpha({ width, height, maskAlpha, radius }) {
  if (radius === 0) {
    return maskAlpha;
  }

  const dilatedMaskAlpha = new Uint8Array(maskAlpha);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (maskAlpha[y * width + x] === 0) {
        continue;
      }

      for (let maskY = Math.max(0, y - radius); maskY <= Math.min(height - 1, y + radius); maskY += 1) {
        for (let maskX = Math.max(0, x - radius); maskX <= Math.min(width - 1, x + radius); maskX += 1) {
          const deltaX = maskX - x;
          const deltaY = maskY - y;
          if (deltaX * deltaX + deltaY * deltaY <= radius * radius) {
            dilatedMaskAlpha[maskY * width + maskX] = 255;
          }
        }
      }
    }
  }

  return dilatedMaskAlpha;
}

function createLocalCandidatePixels({ basePixels, maskPixels }) {
  const rgba = Buffer.from(basePixels.rgba);
  const pixelCount = basePixels.width * basePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const maskAlpha = maskPixels.rgba[pixelOffset + 3] ?? 0;

    if (maskAlpha === 0) {
      continue;
    }

    const x = pixelIndex % basePixels.width;
    const y = Math.floor(pixelIndex / basePixels.width);
    const replacementRgba = findReplacementRgba({ basePixels, maskPixels, x, y });
    rgba[pixelOffset] = replacementRgba[0];
    rgba[pixelOffset + 1] = replacementRgba[1];
    rgba[pixelOffset + 2] = replacementRgba[2];
    rgba[pixelOffset + 3] = replacementRgba[3];
  }

  return {
    width: basePixels.width,
    height: basePixels.height,
    rgba,
  };
}

function findReplacementRgba({ basePixels, maskPixels, x, y }) {
  for (let radius = 1; radius <= MAX_DONOR_SEARCH_RADIUS; radius += 1) {
    const donorPixels = collectDonorPixels({ basePixels, maskPixels, radius, x, y });
    if (donorPixels.length > 0) {
      return averageRgba(donorPixels);
    }
  }

  const fallbackOffset = (y * basePixels.width + x) * RGBA_CHANNEL_COUNT;
  return [
    basePixels.rgba[fallbackOffset],
    basePixels.rgba[fallbackOffset + 1],
    basePixels.rgba[fallbackOffset + 2],
    basePixels.rgba[fallbackOffset + 3],
  ];
}

function collectDonorPixels({ basePixels, maskPixels, radius, x, y }) {
  const preferredHairDonorPixels = [];
  const fallbackDonorPixels = [];
  const minimumX = Math.max(0, x - radius);
  const maximumX = Math.min(basePixels.width - 1, x + radius);
  const minimumY = Math.max(0, y - radius);
  const maximumY = Math.min(basePixels.height - 1, y + radius);

  for (let donorY = minimumY; donorY <= maximumY; donorY += 1) {
    for (let donorX = minimumX; donorX <= maximumX; donorX += 1) {
      if (Math.max(Math.abs(donorX - x), Math.abs(donorY - y)) !== radius) {
        continue;
      }

      const donorOffset = (donorY * basePixels.width + donorX) * RGBA_CHANNEL_COUNT;
      if ((maskPixels.rgba[donorOffset + 3] ?? 0) > 0 || (basePixels.rgba[donorOffset + 3] ?? 0) === 0) {
        continue;
      }

      const donorRgba = [
        basePixels.rgba[donorOffset],
        basePixels.rgba[donorOffset + 1],
        basePixels.rgba[donorOffset + 2],
        basePixels.rgba[donorOffset + 3],
      ];
      if (isDarkRedBowPixel(donorRgba)) {
        continue;
      }
      if (isDarkLineArtPixel(donorRgba)) {
        continue;
      }

      if (isPinkHairPixel(donorRgba)) {
        preferredHairDonorPixels.push(donorRgba);
      } else {
        fallbackDonorPixels.push(donorRgba);
      }
    }
  }

  return preferredHairDonorPixels.length > 0 ? preferredHairDonorPixels : fallbackDonorPixels;
}

function averageRgba(donorPixels) {
  const totals = [0, 0, 0, 0];

  for (const donorPixel of donorPixels) {
    totals[0] += donorPixel[0];
    totals[1] += donorPixel[1];
    totals[2] += donorPixel[2];
    totals[3] += donorPixel[3];
  }

  return totals.map((total) => Math.round(total / donorPixels.length));
}

function isDarkRedBowPixel([red, green, blue]) {
  return red >= 120 && green <= 95 && blue <= 110 && red > green * 1.35 && red > blue * 1.1;
}

function isDarkLineArtPixel([red, green, blue, alpha]) {
  return alpha > 0 && red <= 55 && green <= 55 && blue <= 65;
}

function isPinkHairPixel([red, green, blue, alpha]) {
  return (
    alpha > 0
    && red >= 185
    && green >= 95
    && blue >= 120
    && red >= green
    && red >= blue - 20
    && blue >= green - 15
  );
}

function createChangeReport({ basePixels, candidatePixels, maskPixels }) {
  let changedMaskPixelCount = 0;
  let changedOutsideMaskPixelCount = 0;
  const pixelCount = basePixels.width * basePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const changed =
      basePixels.rgba[pixelOffset] !== candidatePixels.rgba[pixelOffset]
      || basePixels.rgba[pixelOffset + 1] !== candidatePixels.rgba[pixelOffset + 1]
      || basePixels.rgba[pixelOffset + 2] !== candidatePixels.rgba[pixelOffset + 2]
      || basePixels.rgba[pixelOffset + 3] !== candidatePixels.rgba[pixelOffset + 3];

    if (!changed) {
      continue;
    }

    if ((maskPixels.rgba[pixelOffset + 3] ?? 0) > 0) {
      changedMaskPixelCount += 1;
    } else {
      changedOutsideMaskPixelCount += 1;
    }
  }

  return {
    changedMaskPixelCount,
    changedOutsideMaskPixelCount,
  };
}

function encodeRgbaPng({ width, height, rgba }) {
  const ihdrChunkData = Buffer.alloc(13);
  ihdrChunkData.writeUInt32BE(width, 0);
  ihdrChunkData.writeUInt32BE(height, 4);
  ihdrChunkData[8] = PNG_BIT_DEPTH;
  ihdrChunkData[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  ihdrChunkData[10] = PNG_COMPRESSION_METHOD;
  ihdrChunkData[11] = PNG_FILTER_METHOD;
  ihdrChunkData[12] = PNG_INTERLACE_METHOD;

  const scanlineByteLength = 1 + width * RGBA_CHANNEL_COUNT;
  const rawPixels = Buffer.alloc(scanlineByteLength * height);
  for (let y = 0; y < height; y += 1) {
    rawPixels[y * scanlineByteLength] = PNG_FILTER_NONE;
    rgba.copy(rawPixels, y * scanlineByteLength + 1, y * width * RGBA_CHANNEL_COUNT, (y + 1) * width * RGBA_CHANNEL_COUNT);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk('IHDR', ihdrChunkData),
    createChunk('IDAT', deflateSync(rawPixels)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(createCrc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function createCrc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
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

function validateOutputPattern({ fieldName, outputPattern, projectRoot }) {
  const resolvedOutputRoot = path.resolve(projectRoot, CLEAN_BASE_CANDIDATE_ROOT);

  for (const pose of DEFAULT_POSES) {
    const resolvedOutputPath = resolveProjectOutputPath({
      fieldName: `outputPattern.${pose}`,
      outputPath: expandPosePattern(outputPattern, pose),
      projectRoot,
    });

    if (!isPathInsideDirectory(resolvedOutputPath, resolvedOutputRoot)) {
      throw new Error(`${fieldName} must resolve inside clean-base edit candidate audit root`);
    }
  }
}

function validateNonNegativeInteger(value, fieldName) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer`);
  }
}

function validateBoolean(value, fieldName) {
  if (typeof value !== 'boolean') {
    throw new Error(`${fieldName} must be a boolean`);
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

function resolveProjectOutputPath({ fieldName, outputPath, projectRoot }) {
  if (typeof outputPath !== 'string' || outputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  const resolvedPath = path.isAbsolute(outputPath)
    ? path.resolve(outputPath)
    : path.resolve(projectRoot, outputPath);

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
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--poses') {
      cliOptions.poses = argumentValue.split(',').map((pose) => pose.trim()).filter(Boolean);
    } else if (argumentName === '--base-image-pattern') {
      cliOptions.baseImagePattern = argumentValue;
    } else if (argumentName === '--mask-pattern') {
      cliOptions.maskPattern = argumentValue;
    } else if (argumentName === '--output-pattern') {
      cliOptions.outputPattern = argumentValue;
    } else if (argumentName === '--effective-mask-output-pattern') {
      cliOptions.effectiveMaskOutputPattern = argumentValue;
    } else if (argumentName === '--expand-connected-red-pixels') {
      cliOptions.expandConnectedRedPixels = parseBooleanCliValue(argumentValue, argumentName);
    } else if (argumentName === '--red-pixel-dilation-px') {
      cliOptions.redPixelDilationPx = Number(argumentValue);
    } else if (argumentName === '--out') {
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
  const report = await createCompanionCleanBaseLocalCandidates({
    poses: cliOptions.poses ?? DEFAULT_POSES,
    baseImagePattern: cliOptions.baseImagePattern ?? DEFAULT_BASE_IMAGE_PATTERN,
    maskPattern: cliOptions.maskPattern ?? DEFAULT_MASK_PATTERN,
    outputPattern: cliOptions.outputPattern ?? DEFAULT_OUTPUT_PATTERN,
    effectiveMaskOutputPattern: cliOptions.effectiveMaskOutputPattern ?? DEFAULT_EFFECTIVE_MASK_OUTPUT_PATTERN,
    expandConnectedRedPixels: cliOptions.expandConnectedRedPixels ?? DEFAULT_EXPAND_CONNECTED_RED_PIXELS,
    redPixelDilationPx: cliOptions.redPixelDilationPx ?? DEFAULT_RED_PIXEL_DILATION_PX,
    reportPath: cliOptions.reportPath ?? DEFAULT_REPORT_PATH,
  });

  console.log(JSON.stringify({
    status: report.status,
    poseCount: report.poseCount,
    changedMaskPixelCount: report.changedMaskPixelCount,
    changedOutsideMaskPixelCount: report.changedOutsideMaskPixelCount,
    expandConnectedRedPixels: report.expandConnectedRedPixels,
    productionCopyAllowed: report.productionCopyAllowed,
    manifestApprovalAllowed: report.manifestApprovalAllowed,
  }, null, 2));
  process.exitCode = report.status === 'completed' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

function parseBooleanCliValue(value, argumentName) {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }

  throw new Error(`${argumentName} must be true or false`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
