import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_BATCH_ID = '2026-07-06-clean-base-red-side-bow-removal-v001';
const DEFAULT_OUTPUT_DIRECTORY = 'docs/superpowers/audits/clean-base-edit-request-packages';
const DEFAULT_SUMMARY_PATH = 'docs/superpowers/audits/clean-base-edit-request-packages-summary.json';
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_BASE_IMAGE_PATTERN = 'apps/web/public/live2d/study-companion/base/q-companion-base-{pose}.png';
const DEFAULT_RED_SIDE_BOW_LAYER_PATTERN =
  'apps/web/public/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png';
const DEFAULT_CANDIDATE_OUTPUT_PATTERN =
  'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-{pose}.png';
const DEFAULT_MASK_OUTPUT_PATTERN =
  'docs/superpowers/audits/clean-base-edit-request-packages/{batchId}/masks/q-companion-base-{pose}-red-side-bow-mask.png';
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const SAFE_BATCH_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const SHA256_PREFIX = 'sha256:';
const CANONICAL_CANVAS_SIZE = 1024;
const DEFAULT_MASK_DILATION_PX = 10;
const EDIT_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_GENERATION_ENDPOINT = '/v1/images/generations';
const OPERATION_TYPE = 'clean-base-red-side-bow-removal';
const GENERATION_ROLE = 'clean-neutral-base-precise-object-edit';
const OUTPUT_ROLE = 'neutral-base-candidate-with-red-side-bow-removed';
const GENERATOR_MODE_REQUIREMENT = 'native-image-edit-clean-base-red-side-bow-removal';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const PNG_RGBA_CHANNEL_COUNT = 4;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SCHEMA_VERSION = 1;

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createCompanionCleanBaseEditRequestPackage({
  batchId = DEFAULT_BATCH_ID,
  generatedAt = new Date().toISOString(),
  poses = DEFAULT_POSES,
  baseImagePattern = DEFAULT_BASE_IMAGE_PATTERN,
  redSideBowLayerPattern = DEFAULT_RED_SIDE_BOW_LAYER_PATTERN,
  candidateOutputPattern = DEFAULT_CANDIDATE_OUTPUT_PATTERN,
  maskOutputPattern = DEFAULT_MASK_OUTPUT_PATTERN,
  canvasSize = CANONICAL_CANVAS_SIZE,
  maskDilationPx = DEFAULT_MASK_DILATION_PX,
} = {}) {
  validateBatchId(batchId);
  validatePoseList(poses);
  validatePosePattern('baseImagePattern', baseImagePattern);
  validatePosePattern('redSideBowLayerPattern', redSideBowLayerPattern);
  validatePosePattern('candidateOutputPattern', candidateOutputPattern);
  validateMaskOutputPattern(maskOutputPattern);
  validatePositiveInteger(canvasSize, 'canvasSize');
  validateNonNegativeInteger(maskDilationPx, 'maskDilationPx');

  const outputHardSpec = createOutputHardSpec(canvasSize);
  const tasks = poses.map((pose) => createTask({
    batchId,
    baseImagePattern,
    canvasSize,
    candidateOutputPattern,
    maskDilationPx,
    maskOutputPattern,
    outputHardSpec,
    pose,
    redSideBowLayerPattern,
  }));
  const requestPackage = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt,
    status: 'ready',
    batchId,
    operationType: OPERATION_TYPE,
    generationRole: GENERATION_ROLE,
    generatorModeRequirement: GENERATOR_MODE_REQUIREMENT,
    outputRole: OUTPUT_ROLE,
    poseIds: poses,
    imageSize: `${canvasSize}x${canvasSize}`,
    maskDilationPx,
    outputHardSpec,
    editEndpointContract: createEditEndpointContract(),
    safetyPolicy: createSafetyPolicy(),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks,
  };

  requestPackage.hashInputs = {
    schemaVersion: requestPackage.schemaVersion,
    batchId: requestPackage.batchId,
    operationType: requestPackage.operationType,
    poseIds: requestPackage.poseIds,
    imageSize: requestPackage.imageSize,
    maskDilationPx: requestPackage.maskDilationPx,
    outputHardSpec: requestPackage.outputHardSpec,
    tasks: requestPackage.tasks.map((task) => ({
      taskId: task.taskId,
      baseImagePath: task.baseImagePath,
      redSideBowLayerPath: task.redSideBowLayerPath,
      maskOutputPath: task.maskOutputPath,
      outputPath: task.outputPath,
      promptHash: task.promptHash,
      negativePromptHash: task.negativePromptHash,
    })),
  };
  requestPackage.packageHash = createSha256(JSON.stringify(requestPackage.hashInputs));

  return requestPackage;
}

export async function writeCompanionCleanBaseEditRequestPackage({
  projectRoot = PROJECT_ROOT,
  outputDirectory = DEFAULT_OUTPUT_DIRECTORY,
  summaryPath = DEFAULT_SUMMARY_PATH,
  ...packageOptions
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const requestPackage = createCompanionCleanBaseEditRequestPackage(packageOptions);
  const resolvedOutputDirectory = resolveProjectInputPath({
    fieldName: 'outputDirectory',
    inputPath: outputDirectory,
    projectRoot: resolvedProjectRoot,
  });
  const packageDirectory = path.join(resolvedOutputDirectory, requestPackage.batchId);
  const promptDirectory = path.join(packageDirectory, 'prompts');
  const maskDirectory = path.join(packageDirectory, 'masks');
  const packagePath = path.join(packageDirectory, 'request-package.json');
  const requestJsonlPath = path.join(packageDirectory, 'requests.jsonl');
  const resolvedSummaryPath = resolveProjectInputPath({
    fieldName: 'summaryPath',
    inputPath: summaryPath,
    projectRoot: resolvedProjectRoot,
  });

  await mkdir(promptDirectory, { recursive: true });
  await mkdir(maskDirectory, { recursive: true });
  await mkdir(path.dirname(resolvedSummaryPath), { recursive: true });

  for (const task of requestPackage.tasks) {
    await writeFile(path.join(promptDirectory, `${task.pose}.positive.txt`), `${task.positivePrompt}\n`, 'utf8');
    await writeFile(path.join(promptDirectory, `${task.pose}.negative.txt`), `${task.negativePrompt}\n`, 'utf8');
    await writeMaskPngForTask({
      projectRoot: resolvedProjectRoot,
      task,
    });
  }

  await writeFile(packagePath, `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(
    requestJsonlPath,
    `${requestPackage.tasks.map((task) => JSON.stringify(createJsonlRequest(task))).join('\n')}\n`,
    'utf8',
  );

  const summaryDocument = createSummaryDocument({
    packagePath,
    requestJsonlPath,
    requestPackage,
    resolvedProjectRoot,
  });

  await writeFile(resolvedSummaryPath, `${JSON.stringify(summaryDocument, null, 2)}\n`, 'utf8');

  return summaryDocument;
}

function createTask({
  batchId,
  baseImagePattern,
  canvasSize,
  candidateOutputPattern,
  maskDilationPx,
  maskOutputPattern,
  outputHardSpec,
  pose,
  redSideBowLayerPattern,
}) {
  const baseImagePath = expandPosePattern(baseImagePattern, pose);
  const redSideBowLayerPath = expandPosePattern(redSideBowLayerPattern, pose);
  const outputPath = expandPosePattern(candidateOutputPattern, pose);
  const maskOutputPath = expandPosePattern(maskOutputPattern.replaceAll('{batchId}', batchId), pose);
  const positivePrompt = createPositivePrompt({
    baseImagePath,
    maskOutputPath,
    outputPath,
    pose,
    redSideBowLayerPath,
  });
  const negativePrompt = createNegativePrompt();

  return {
    taskId: `${batchId}-${pose}`,
    pose,
    method: 'POST',
    url: EDIT_ENDPOINT,
    operationType: OPERATION_TYPE,
    generationRole: GENERATION_ROLE,
    generatorModeRequirement: GENERATOR_MODE_REQUIREMENT,
    outputRole: OUTPUT_ROLE,
    imageSize: `${canvasSize}x${canvasSize}`,
    transparentOutputRequired: true,
    baseImagePath,
    currentBaseImagePath: baseImagePath,
    redSideBowLayerPath,
    maskOutputPath,
    outputPath,
    candidateOutputPath: outputPath,
    inputImages: [
      {
        role: 'edit-target-current-base',
        path: baseImagePath,
        editTarget: true,
        required: true,
        directImageEditTarget: true,
        geometryAuthority: true,
        pixelAuthority: true,
        pixelPreservationOutsideMaskRequired: true,
      },
      {
        role: 'same-coordinate-red-side-bow-alpha-mask-source',
        path: redSideBowLayerPath,
        editTarget: false,
        maskSource: true,
        alphaAuthority: true,
        sameCoordinateOnly: true,
      },
    ],
    maskContract: {
      sourceLayerPath: redSideBowLayerPath,
      sourceChannel: 'alpha',
      maskOutputPath,
      dilationPx: maskDilationPx,
      sameCoordinateMaskRequired: true,
      editInsideMaskOnly: true,
      preserveOutsideMaskPixelIdentical: true,
    },
    editEndpointContract: createEditEndpointContract(),
    outputHardSpec: structuredClone(outputHardSpec),
    safetyPolicy: createSafetyPolicy(),
    positivePrompt,
    negativePrompt,
    promptHash: createSha256(positivePrompt),
    negativePromptHash: createSha256(negativePrompt),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    postGenerationGate: {
      nextStep: 'discover-neutral-base-candidate-and-visual-review',
      requiredChecks: [
        'run discover-companion-neutral-base-candidates.mjs against the candidate output',
        'run validate-companion-base-neutrality.mjs for hairAccessory/red-side-bow',
        'manual visual review must confirm no eye, glasses, face, or hair smear contamination',
      ],
      productionCopyAllowedBeforeGatePass: false,
      manifestApprovalAllowedBeforeGatePass: false,
    },
  };
}

function createPositivePrompt({
  baseImagePath,
  maskOutputPath,
  outputPath,
  pose,
  redSideBowLayerPath,
}) {
  return [
    'Use case: precise-object-edit',
    'Asset type: study companion neutral base cleanup candidate',
    `Pose: ${pose}.`,
    `Input images: Image 1: edit target current base (${baseImagePath}); Image 2: same-coordinate alpha mask source layer (${redSideBowLayerPath}); mask file (${maskOutputPath}).`,
    'Primary request: remove only the red side bow / red hair accessory from Image 1.',
    'This is a masked edit only: edit only pixels covered by the supplied mask, and outside the mask must remain pixel-identical to Image 1.',
    'inside the mask reconstruct matching pink hair only, following the existing bangs, side hair, highlights, line art, and soft anime shading from the surrounding hair.',
    'preserve face, eyes, glasses, mouth, expression, head size, hair outside the mask, and ahoge.',
    'preserve body, pose, clothing, hands, legs, shoes, alpha edges, and all existing coordinates.',
    'Output the full canvas as 1024x1024 transparent PNG RGBA sRGB.',
    `Draft output path: ${outputPath}.`,
    'do not crop, trim, resize, scale, rotate, or shift the character or canvas.',
    'do not redraw the outfit, do not generate a new character; keep the full character subject visible and keep this as a full-base image, never a clothing-only or accessory-only layer.',
    'Safety: no nude, undressed, underwear-only, anatomy, or skin-detail body generation. Keep the existing opaque dressed/base character exactly as the edit target except for the masked bow removal.',
  ].join('\n');
}

function createNegativePrompt() {
  return [
    'red bow',
    'red hair accessory',
    'bow fragment',
    'ribbon remnant',
    'changed eyes',
    'changed glasses',
    'changed face',
    'changed mouth',
    'changed expression',
    'body change',
    'pose drift',
    'clothing change',
    'outfit redraw',
    'hair outside mask changed',
    'blocky smear',
    'face contamination',
    'glasses contamination',
    'new accessory',
    'crop',
    'resize',
    'coordinate shift',
    'opaque background',
    'checkerboard background',
    'shadow',
    'watermark',
    'nude body',
    'undressed body',
    'skin-detail body generation',
  ].join(', ');
}

async function writeMaskPngForTask({ projectRoot, task }) {
  const sourceLayerPath = resolveProjectInputPath({
    fieldName: `task.${task.taskId}.redSideBowLayerPath`,
    inputPath: task.redSideBowLayerPath,
    projectRoot,
  });
  const maskOutputPath = resolveProjectInputPath({
    fieldName: `task.${task.taskId}.maskOutputPath`,
    inputPath: task.maskOutputPath,
    projectRoot,
  });
  const sourcePixels = await readPngRgbaPixels(sourceLayerPath);
  const maskBuffer = createDilatedMaskPng({
    sourcePixels,
    dilationPx: task.maskContract.dilationPx,
  });

  await mkdir(path.dirname(maskOutputPath), { recursive: true });
  await writeFile(maskOutputPath, maskBuffer);
}

function createDilatedMaskPng({ sourcePixels, dilationPx }) {
  const { width, height, rgba } = sourcePixels;
  const maskAlpha = new Uint8Array(width * height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelOffset = (y * width + x) * PNG_RGBA_CHANNEL_COUNT;
      const alpha = rgba[pixelOffset + 3] ?? 0;

      if (alpha <= 0) {
        continue;
      }

      for (let maskY = Math.max(0, y - dilationPx); maskY <= Math.min(height - 1, y + dilationPx); maskY += 1) {
        for (let maskX = Math.max(0, x - dilationPx); maskX <= Math.min(width - 1, x + dilationPx); maskX += 1) {
          const deltaX = maskX - x;
          const deltaY = maskY - y;
          if ((deltaX * deltaX) + (deltaY * deltaY) <= dilationPx * dilationPx) {
            maskAlpha[maskY * width + maskX] = 255;
          }
        }
      }
    }
  }

  return createRgbaPng({
    width,
    height,
    createPixel({ x, y }) {
      const alpha = maskAlpha[y * width + x];
      return [255, 255, 255, alpha];
    },
  });
}

function createRgbaPng({ width, height, createPixel }) {
  const scanlineByteLength = 1 + width * PNG_RGBA_CHANNEL_COUNT;
  const rawPixels = Buffer.alloc(scanlineByteLength * height);

  for (let y = 0; y < height; y += 1) {
    rawPixels[y * scanlineByteLength] = PNG_FILTER_NONE;

    for (let x = 0; x < width; x += 1) {
      const pixelOffset = y * scanlineByteLength + 1 + x * PNG_RGBA_CHANNEL_COUNT;
      const rgba = createPixel({ x, y });
      rawPixels[pixelOffset] = rgba[0];
      rawPixels[pixelOffset + 1] = rgba[1];
      rawPixels[pixelOffset + 2] = rgba[2];
      rawPixels[pixelOffset + 3] = rgba[3];
    }
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createPngChunk('IHDR', createIhdrChunkData({ width, height })),
    createPngChunk('IDAT', deflateSync(rawPixels)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIhdrChunkData({ width, height }) {
  const ihdrChunkData = Buffer.alloc(13);
  ihdrChunkData.writeUInt32BE(width, 0);
  ihdrChunkData.writeUInt32BE(height, 4);
  ihdrChunkData[8] = PNG_BIT_DEPTH;
  ihdrChunkData[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  ihdrChunkData[10] = PNG_COMPRESSION_METHOD;
  ihdrChunkData[11] = PNG_FILTER_METHOD;
  ihdrChunkData[12] = PNG_INTERLACE_METHOD;

  return ihdrChunkData;
}

function createPngChunk(type, data) {
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);

  crcBuffer.writeUInt32BE(calculateCrc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function calculateCrc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function createJsonlRequest(task) {
  return {
    custom_id: task.taskId,
    method: 'POST',
    url: task.url,
    body: {
      operationType: task.operationType,
      generationRole: task.generationRole,
      generatorModeRequirement: task.generatorModeRequirement,
      prompt: task.positivePrompt,
      negativePrompt: task.negativePrompt,
      size: task.imageSize,
      transparentBackground: task.transparentOutputRequired,
      inputImages: task.inputImages,
      image: task.baseImagePath,
      mask: task.maskOutputPath,
      outputPath: task.outputPath,
      outputHardSpec: task.outputHardSpec,
      editEndpointContract: task.editEndpointContract,
      maskContract: task.maskContract,
      safetyPolicy: task.safetyPolicy,
    },
  };
}

function createSummaryDocument({ packagePath, requestJsonlPath, requestPackage, resolvedProjectRoot }) {
  return {
    generatedAt: requestPackage.generatedAt,
    schemaVersion: requestPackage.schemaVersion,
    status: requestPackage.status,
    batchId: requestPackage.batchId,
    operationType: requestPackage.operationType,
    totalTaskCount: requestPackage.tasks.length,
    poseIds: requestPackage.poseIds,
    packagePath: normalizeProjectRelativePath(packagePath, resolvedProjectRoot),
    requestJsonlPath: normalizeProjectRelativePath(requestJsonlPath, resolvedProjectRoot),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks: requestPackage.tasks.map((task) => ({
      taskId: task.taskId,
      pose: task.pose,
      baseImagePath: task.baseImagePath,
      maskOutputPath: task.maskOutputPath,
      outputPath: task.outputPath,
      url: task.url,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    })),
  };
}

function createOutputHardSpec(canvasSize) {
  return {
    width: canvasSize,
    height: canvasSize,
    pngMode: 'RGBA',
    colorSpace: 'sRGB',
    background: 'transparent',
    noTrim: true,
    noCrop: true,
    noResize: true,
    noCoordinateShift: true,
  };
}

function createEditEndpointContract() {
  return {
    requiredEndpoint: EDIT_ENDPOINT,
    forbiddenEndpoint: FORBIDDEN_GENERATION_ENDPOINT,
    requiredInputImageCount: 1,
    editTargetRole: 'edit-target-current-base',
    maskRequired: true,
    sameCoordinateMaskRequired: true,
    outputFormat: 'png',
    transparentBackgroundRequired: true,
    nativeTransparentRgbaRequired: true,
    rejectWhenEndpointUnavailable: true,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}

function createSafetyPolicy() {
  return {
    policyId: 'clean-base-red-side-bow-removal-v1',
    outputBoundary: 'draft neutral base candidate only',
    allowedEdit: 'remove red side bow and reconstruct masked pink hair only',
    editTargetRequired: true,
    sameCoordinateMaskRequired: true,
    preserveOutsideMaskPixelIdentical: true,
    preserveFaceEyesGlassesBodyPoseClothingRequired: true,
    wardrobeLayerOutputAllowed: false,
    characterRemovalAllowed: false,
    nudeOrUndressedBaseGenerationAllowed: false,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}

function validatePoseList(poses) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new Error('poses must be a non-empty array');
  }

  for (const pose of poses) {
    validateSafePathSegment(pose, 'pose');
  }
}

function validateBatchId(batchId) {
  if (typeof batchId !== 'string' || !SAFE_BATCH_ID_PATTERN.test(batchId) || batchId.includes('..')) {
    throw new Error('batchId must be a safe path segment');
  }
}

function validatePosePattern(fieldName, pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0 || !pattern.includes('{pose}')) {
    throw new Error(`${fieldName} must be a non-empty pattern containing {pose}`);
  }
}

function validateMaskOutputPattern(pattern) {
  validatePosePattern('maskOutputPattern', pattern);
  if (!pattern.includes('{batchId}')) {
    throw new Error('maskOutputPattern must include {batchId}');
  }
}

function validateSafePathSegment(value, fieldName) {
  if (typeof value !== 'string' || !SAFE_PATH_SEGMENT_PATTERN.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function validatePositiveInteger(value, fieldName) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }
}

function validateNonNegativeInteger(value, fieldName) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer`);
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

function createSha256(value) {
  return `${SHA256_PREFIX}${createHash('sha256').update(value).digest('hex')}`;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--project-root') {
      cliOptions.projectRoot = argumentValue;
    } else if (argumentName === '--batch-id') {
      cliOptions.batchId = argumentValue;
    } else if (argumentName === '--poses') {
      cliOptions.poses = argumentValue.split(',').map((pose) => pose.trim()).filter(Boolean);
    } else if (argumentName === '--base-image-pattern') {
      cliOptions.baseImagePattern = argumentValue;
    } else if (argumentName === '--red-side-bow-layer-pattern') {
      cliOptions.redSideBowLayerPattern = argumentValue;
    } else if (argumentName === '--candidate-output-pattern') {
      cliOptions.candidateOutputPattern = argumentValue;
    } else if (argumentName === '--mask-output-pattern') {
      cliOptions.maskOutputPattern = argumentValue;
    } else if (argumentName === '--output-directory') {
      cliOptions.outputDirectory = argumentValue;
    } else if (argumentName === '--summary-path') {
      cliOptions.summaryPath = argumentValue;
    } else if (argumentName === '--canvas-size') {
      cliOptions.canvasSize = Number(argumentValue);
    } else if (argumentName === '--mask-dilation-px') {
      cliOptions.maskDilationPx = Number(argumentValue);
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const summaryDocument = await writeCompanionCleanBaseEditRequestPackage(cliOptions);

  console.log(JSON.stringify({
    status: summaryDocument.status,
    totalTaskCount: summaryDocument.totalTaskCount,
    packagePath: summaryDocument.packagePath,
    requestJsonlPath: summaryDocument.requestJsonlPath,
    productionCopyAllowed: summaryDocument.productionCopyAllowed,
    manifestApprovalAllowed: summaryDocument.manifestApprovalAllowed,
  }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().then(() => {
    process.exitCode = SUCCESS_EXIT_CODE;
  }).catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
