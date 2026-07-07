import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_MAXIMUM_OVERLAP_RATIO = 0.02;
const DEFAULT_COLOR_DISTANCE_THRESHOLD = 42;
const RGBA_CHANNEL_COUNT = 4;
const AUDIT_SCHEMA_VERSION = 1;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const VISUAL_DECISION_APPROVED_STATUSES = new Set([
  'approved',
  'approved-for-production',
  'pass',
  'production-approved',
]);

export async function createCompanionBaseNeutralityAudit({
  projectRoot = PROJECT_ROOT,
  itemId,
  slot,
  poses = DEFAULT_POSES,
  baseImagePaths = {},
  layerImagePaths = {},
  visualDecisionPath = null,
  maximumOverlapRatio = DEFAULT_MAXIMUM_OVERLAP_RATIO,
  colorDistanceThreshold = DEFAULT_COLOR_DISTANCE_THRESHOLD,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  validateSafePathSegment('itemId', itemId);
  validateSafePathSegment('slot', slot);
  validatePoseList(poses);
  validateRatio(maximumOverlapRatio);
  validateNonNegativeNumber('colorDistanceThreshold', colorDistanceThreshold);

  const poseResults = {};

  for (const pose of poses) {
    const baseImagePath = resolveProjectPath({
      fieldName: `baseImagePaths.${pose}`,
      inputPath: baseImagePaths[pose] ?? createBaseImagePath(pose),
      projectRoot: resolvedProjectRoot,
    });
    const layerImagePath = resolveProjectPath({
      fieldName: `layerImagePaths.${pose}`,
      inputPath: layerImagePaths[pose] ?? createLayerImagePath({ itemId, pose, slot }),
      projectRoot: resolvedProjectRoot,
    });

    poseResults[pose] = await createPoseNeutralityResult({
      baseImagePath,
      colorDistanceThreshold,
      layerImagePath,
      maximumOverlapRatio,
      projectRoot: resolvedProjectRoot,
    });
  }

  const failedPoseIds = Object.entries(poseResults)
    .filter(([, poseResult]) => poseResult.status === 'fail')
    .map(([pose]) => pose);
  const visualDecision = visualDecisionPath
    ? await readBaseNeutralityVisualDecision({
        itemId,
        projectRoot: resolvedProjectRoot,
        slot,
        visualDecisionPath,
      })
    : null;
  const visualDecisionBlocksProduction = Boolean(visualDecision && !visualDecision.productionPromotionAllowed);
  const productionApprovalAllowed = failedPoseIds.length === 0 && !visualDecisionBlocksProduction;

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt,
    status: productionApprovalAllowed ? 'pass' : 'fail',
    itemId,
    slot,
    productionApprovalAllowed,
    maximumOverlapRatio,
    colorDistanceThreshold,
    failedPoseIds,
    visualDecision,
    poses: poseResults,
  };
}

async function readBaseNeutralityVisualDecision({
  itemId,
  projectRoot,
  slot,
  visualDecisionPath,
}) {
  const resolvedVisualDecisionPath = resolveProjectPath({
    fieldName: 'visualDecisionPath',
    inputPath: visualDecisionPath,
    projectRoot,
  });
  const visualDecisionDocument = JSON.parse(await readFile(resolvedVisualDecisionPath, 'utf8'));

  if (!visualDecisionDocument || typeof visualDecisionDocument !== 'object' || Array.isArray(visualDecisionDocument)) {
    throw new Error('visualDecisionPath must contain a JSON object');
  }

  return createVisualDecisionReport({
    itemId,
    projectRoot,
    slot,
    visualDecisionDocument,
    visualDecisionPath: resolvedVisualDecisionPath,
  });
}

function createVisualDecisionReport({
  itemId,
  projectRoot,
  slot,
  visualDecisionDocument,
  visualDecisionPath,
}) {
  const status = typeof visualDecisionDocument.status === 'string'
    ? visualDecisionDocument.status
    : 'missing-status';
  const identityMatches = (
    (visualDecisionDocument.itemId === undefined || visualDecisionDocument.itemId === itemId)
    && (visualDecisionDocument.slot === undefined || visualDecisionDocument.slot === slot)
  );
  const productionPromotionAllowed = identityMatches && (
    visualDecisionDocument.productionPromotionAllowed === true
    || (
      visualDecisionDocument.productionPromotionAllowed === undefined
      && VISUAL_DECISION_APPROVED_STATUSES.has(status)
    )
  );
  const rejectionReasons = Array.isArray(visualDecisionDocument.rejectionReasons)
    ? visualDecisionDocument.rejectionReasons.filter((reason) => typeof reason === 'string' && reason.length > 0)
    : [];

  return {
    status: identityMatches ? status : 'identity-mismatch',
    decisionPath: normalizeProjectRelativePath(visualDecisionPath, projectRoot),
    productionPromotionAllowed,
    rejectionReasons: identityMatches
      ? rejectionReasons
      : ['visual-decision-identity-mismatch'],
  };
}

async function createPoseNeutralityResult({
  baseImagePath,
  colorDistanceThreshold,
  layerImagePath,
  maximumOverlapRatio,
  projectRoot,
}) {
  const basePixels = await readPngRgbaPixels(baseImagePath);
  const layerPixels = await readPngRgbaPixels(layerImagePath);

  if (basePixels.width !== layerPixels.width || basePixels.height !== layerPixels.height) {
    throw new Error('base and layer PNG dimensions must match');
  }

  let layerVisiblePixelCount = 0;
  let baseOverlapPixelCount = 0;

  for (let y = 0; y < layerPixels.height; y += 1) {
    for (let x = 0; x < layerPixels.width; x += 1) {
      const pixelOffset = (y * layerPixels.width + x) * RGBA_CHANNEL_COUNT;
      const layerAlpha = layerPixels.rgba[pixelOffset + 3] ?? 0;

      if (layerAlpha <= 0) {
        continue;
      }

      layerVisiblePixelCount += 1;

      const baseAlpha = basePixels.rgba[pixelOffset + 3] ?? 0;
      if (baseAlpha <= 0) {
        continue;
      }

      const colorDistance = Math.hypot(
        (basePixels.rgba[pixelOffset] ?? 0) - (layerPixels.rgba[pixelOffset] ?? 0),
        (basePixels.rgba[pixelOffset + 1] ?? 0) - (layerPixels.rgba[pixelOffset + 1] ?? 0),
        (basePixels.rgba[pixelOffset + 2] ?? 0) - (layerPixels.rgba[pixelOffset + 2] ?? 0),
      );

      if (colorDistance <= colorDistanceThreshold) {
        baseOverlapPixelCount += 1;
      }
    }
  }

  const overlapRatio = layerVisiblePixelCount > 0
    ? Number((baseOverlapPixelCount / layerVisiblePixelCount).toFixed(6))
    : 0;
  const status = overlapRatio > maximumOverlapRatio ? 'fail' : 'pass';

  return {
    status,
    baseImagePath: normalizeProjectRelativePath(baseImagePath, projectRoot),
    layerImagePath: normalizeProjectRelativePath(layerImagePath, projectRoot),
    layerVisiblePixelCount,
    baseOverlapPixelCount,
    overlapRatio,
    message: status === 'fail'
      ? `base already contains ${baseOverlapPixelCount} same-coordinate pixels from the compared wardrobe layer`
      : 'base does not contain enough same-coordinate wardrobe pixels to block this item',
  };
}

function createBaseImagePath(pose) {
  return `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`;
}

function createLayerImagePath({ itemId, pose, slot }) {
  return `apps/web/public/live2d/study-companion/layers-production/${slot}/${itemId}/q-companion-${pose}.png`;
}

function validateSafePathSegment(fieldName, value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]+$/u.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function validatePoseList(poses) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new Error('poses must be a non-empty array');
  }

  for (const pose of poses) {
    validateSafePathSegment('pose', pose);
  }
}

function validateRatio(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error('maximumOverlapRatio must be between 0 and 1');
  }
}

function validateNonNegativeNumber(fieldName, value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative number`);
  }
}

function resolveProjectPath({ fieldName, inputPath, projectRoot }) {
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
    } else if (argumentName === '--slot') {
      options.slot = argumentValue;
    } else if (argumentName === '--item') {
      options.itemId = argumentValue;
    } else if (argumentName === '--poses') {
      options.poses = argumentValue.split(',').map((pose) => pose.trim()).filter(Boolean);
    } else if (argumentName === '--base-pattern') {
      options.basePattern = argumentValue;
    } else if (argumentName === '--maximum-overlap-ratio') {
      options.maximumOverlapRatio = Number(argumentValue);
    } else if (argumentName === '--color-distance-threshold') {
      options.colorDistanceThreshold = Number(argumentValue);
    } else if (argumentName === '--visual-decision') {
      options.visualDecisionPath = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!options.slot) {
    throw new Error('--slot is required');
  }
  if (!options.itemId) {
    throw new Error('--item is required');
  }
  if (!options.outputPath) {
    throw new Error('--out is required');
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(options.projectRoot ?? PROJECT_ROOT);
  const poses = options.poses ?? DEFAULT_POSES;
  const audit = await createCompanionBaseNeutralityAudit({
    projectRoot,
    itemId: options.itemId,
    slot: options.slot,
    poses,
    baseImagePaths: options.basePattern
      ? createPosePatternMap({
          fieldName: 'base-pattern',
          pattern: options.basePattern,
          poses,
        })
      : {},
    visualDecisionPath: options.visualDecisionPath ?? null,
    maximumOverlapRatio: options.maximumOverlapRatio ?? DEFAULT_MAXIMUM_OVERLAP_RATIO,
    colorDistanceThreshold: options.colorDistanceThreshold ?? DEFAULT_COLOR_DISTANCE_THRESHOLD,
  });
  const outputPath = resolveProjectPath({
    fieldName: 'out',
    inputPath: options.outputPath,
    projectRoot,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: audit.status,
    itemId: audit.itemId,
    slot: audit.slot,
    productionApprovalAllowed: audit.productionApprovalAllowed,
    failedPoseIds: audit.failedPoseIds,
    visualDecisionStatus: audit.visualDecision?.status ?? null,
    outputPath: normalizeProjectRelativePath(outputPath, projectRoot),
  }, null, 2));
  process.exitCode = audit.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

function createPosePatternMap({ fieldName, pattern, poses }) {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    throw new Error(`${fieldName} must be a non-empty pattern`);
  }
  if (!pattern.includes('{pose}')) {
    throw new Error(`${fieldName} must include {pose}`);
  }

  return Object.fromEntries(
    poses.map((pose) => [pose, pattern.replaceAll('{pose}', pose)]),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
