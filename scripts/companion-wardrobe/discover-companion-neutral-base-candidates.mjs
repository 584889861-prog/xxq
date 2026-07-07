import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_SCAN_ROOTS = [
  'apps/web/public/live2d/study-companion/base',
  'apps/web/public/live2d/study-companion/outfits',
  'apps/web/public/live2d/study-companion/ai-beauty',
  'apps/web/public/live2d/study-companion/ai-beauty-rig',
  'docs/superpowers/audits/base-neutrality-red-side-bow-neutralized',
  'docs/superpowers/audits/base-neutrality-red-side-bow-neutralized-v002',
  'docs/superpowers/audits/base-neutrality-red-side-bow-neutralized-v003',
  'docs/superpowers/audits/base-neutrality-red-side-bow-photoshop-content-aware-v001',
  'docs/superpowers/audits/source-pose-regeneration-candidates',
  'docs/superpowers/audits/source-pose-imagegen-candidate-reviews',
];
const DEFAULT_REFERENCE_BASE_PATTERN = 'apps/web/public/live2d/study-companion/base/q-companion-base-{pose}.png';
const DEFAULT_LAYER_PATTERN = 'apps/web/public/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png';
const DEFAULT_CANVAS_SIZE = 1024;
const DEFAULT_MAXIMUM_BBOX_DRIFT_PX = 24;
const DEFAULT_MAXIMUM_OVERLAP_RATIO = 0.002;
const DEFAULT_COLOR_DISTANCE_THRESHOLD = 42;
const RGBA_CHANNEL_COUNT = 4;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const DISCOVERY_SCHEMA_VERSION = 1;
const SIBLING_VISUAL_DECISION_FILENAME = 'base-neutrality-visual-decision.json';
const VISUAL_DECISION_APPROVED_STATUSES = new Set([
  'approved',
  'approved-for-production',
  'pass',
  'production-approved',
]);

export async function discoverCompanionNeutralBaseCandidates({
  projectRoot = PROJECT_ROOT,
  poses = DEFAULT_POSES,
  scanRoots = DEFAULT_SCAN_ROOTS,
  referenceBasePaths = createPosePatternMap({
    fieldName: 'reference-base-pattern',
    pattern: DEFAULT_REFERENCE_BASE_PATTERN,
    poses,
  }),
  layerImagePaths = createPosePatternMap({
    fieldName: 'layer-pattern',
    pattern: DEFAULT_LAYER_PATTERN,
    poses,
  }),
  canvasSize = DEFAULT_CANVAS_SIZE,
  maximumBBoxDriftPx = DEFAULT_MAXIMUM_BBOX_DRIFT_PX,
  maximumOverlapRatio = DEFAULT_MAXIMUM_OVERLAP_RATIO,
  colorDistanceThreshold = DEFAULT_COLOR_DISTANCE_THRESHOLD,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  validatePoseList(poses);
  validatePositiveInteger('canvasSize', canvasSize);
  validateNonNegativeNumber('maximumBBoxDriftPx', maximumBBoxDriftPx);
  validateRatio(maximumOverlapRatio);
  validateNonNegativeNumber('colorDistanceThreshold', colorDistanceThreshold);

  const resolvedScanRoots = scanRoots.map((scanRoot, index) => resolveProjectPath({
    fieldName: `scanRoots.${index}`,
    inputPath: scanRoot,
    projectRoot: resolvedProjectRoot,
  }));
  const resolvedReferenceBasePaths = resolvePosePathMap({
    fieldName: 'referenceBasePaths',
    pathMap: referenceBasePaths,
    poses,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedLayerImagePaths = resolvePosePathMap({
    fieldName: 'layerImagePaths',
    pathMap: layerImagePaths,
    poses,
    projectRoot: resolvedProjectRoot,
  });

  const referenceAnalyses = await createReferenceAnalyses({
    poses,
    referenceBasePaths: resolvedReferenceBasePaths,
  });
  const layerPixelsByPose = await createLayerPixelsByPose({
    poses,
    layerImagePaths: resolvedLayerImagePaths,
  });
  const allCandidatePaths = await collectCandidatePngPaths(resolvedScanRoots);
  const poseCandidatePaths = groupCandidatePathsByPose({ candidatePaths: allCandidatePaths, poses });
  const poseReports = {};
  let candidateCount = 0;
  let numericPassCandidateCount = 0;

  for (const pose of poses) {
    const candidateReports = [];

    for (const candidatePath of poseCandidatePaths[pose] ?? []) {
      candidateCount += 1;
      const candidateReport = await createCandidateReport({
        candidatePath,
        canvasSize,
        colorDistanceThreshold,
        layerPixels: layerPixelsByPose[pose],
        maximumBBoxDriftPx,
        maximumOverlapRatio,
        projectRoot: resolvedProjectRoot,
        referenceAnalysis: referenceAnalyses[pose],
      });

      if (candidateReport.status === 'numeric-pass-review-required') {
        numericPassCandidateCount += 1;
      }
      candidateReports.push(candidateReport);
    }

    candidateReports.sort(compareCandidateReports);
    poseReports[pose] = {
      candidateCount: candidateReports.length,
      numericPassCandidateCount: candidateReports.filter((candidate) => candidate.status === 'numeric-pass-review-required').length,
      promotionCandidateCount: 0,
      candidates: candidateReports,
    };
  }

  return {
    schemaVersion: DISCOVERY_SCHEMA_VERSION,
    generatedAt,
    status: 'fail',
    productionPromotionAllowed: false,
    manifestApprovalAllowed: false,
    reason: 'neutral-base-candidate-discovery-is-audit-only',
    poseIds: poses,
    scanRoots: resolvedScanRoots.map((scanRoot) => normalizeProjectRelativePath(scanRoot, resolvedProjectRoot)),
    referenceBasePaths: normalizePosePathMap(resolvedReferenceBasePaths, resolvedProjectRoot),
    layerImagePaths: normalizePosePathMap(resolvedLayerImagePaths, resolvedProjectRoot),
    canvasSize,
    maximumBBoxDriftPx,
    maximumOverlapRatio,
    colorDistanceThreshold,
    candidateCount,
    numericPassCandidateCount,
    promotionCandidateCount: 0,
    poses: poseReports,
  };
}

async function createReferenceAnalyses({ poses, referenceBasePaths }) {
  const referenceAnalyses = {};

  for (const pose of poses) {
    const referencePixels = await readPngRgbaPixels(referenceBasePaths[pose]);
    referenceAnalyses[pose] = analyzeVisiblePixels(referencePixels);
  }

  return referenceAnalyses;
}

async function createLayerPixelsByPose({ poses, layerImagePaths }) {
  const layerPixelsByPose = {};

  for (const pose of poses) {
    layerPixelsByPose[pose] = await readPngRgbaPixels(layerImagePaths[pose]);
  }

  return layerPixelsByPose;
}

async function collectCandidatePngPaths(scanRoots) {
  const candidatePaths = [];

  for (const scanRoot of scanRoots) {
    if (!(await pathExists(scanRoot))) {
      continue;
    }

    const scanRootStats = await stat(scanRoot);
    if (scanRootStats.isFile()) {
      if (scanRoot.toLowerCase().endsWith('.png')) {
        candidatePaths.push(scanRoot);
      }
      continue;
    }

    await collectCandidatePngPathsFromDirectory({ candidatePaths, directoryPath: scanRoot });
  }

  return candidatePaths;
}

async function collectCandidatePngPathsFromDirectory({ candidatePaths, directoryPath }) {
  const directoryEntries = await readdir(directoryPath, { withFileTypes: true });

  for (const directoryEntry of directoryEntries) {
    const entryPath = path.join(directoryPath, directoryEntry.name);

    if (directoryEntry.isDirectory()) {
      await collectCandidatePngPathsFromDirectory({ candidatePaths, directoryPath: entryPath });
    } else if (directoryEntry.isFile() && directoryEntry.name.toLowerCase().endsWith('.png')) {
      candidatePaths.push(entryPath);
    }
  }
}

function groupCandidatePathsByPose({ candidatePaths, poses }) {
  const groupedCandidatePaths = Object.fromEntries(poses.map((pose) => [pose, []]));

  for (const candidatePath of candidatePaths) {
    const pose = inferPoseFromPath({ candidatePath, poses });
    if (pose) {
      groupedCandidatePaths[pose].push(candidatePath);
    }
  }

  return groupedCandidatePaths;
}

function inferPoseFromPath({ candidatePath, poses }) {
  const normalizedCandidatePath = candidatePath.replace(/\\/gu, '/').toLowerCase();

  return poses.find((pose) => {
    const normalizedPose = pose.toLowerCase();
    return normalizedCandidatePath.includes(`-${normalizedPose}.png`)
      || normalizedCandidatePath.includes(`-${normalizedPose}-`)
      || normalizedCandidatePath.includes(`_${normalizedPose}.png`)
      || normalizedCandidatePath.includes(`_${normalizedPose}_`);
  }) ?? null;
}

async function createCandidateReport({
  candidatePath,
  canvasSize,
  colorDistanceThreshold,
  layerPixels,
  maximumBBoxDriftPx,
  maximumOverlapRatio,
  projectRoot,
  referenceAnalysis,
}) {
  try {
    const candidatePixels = await readPngRgbaPixels(candidatePath);
    const candidateAnalysis = analyzeVisiblePixels(candidatePixels);
    const dimensionMatches = candidatePixels.width === canvasSize && candidatePixels.height === canvasSize;
    const bboxDriftPx = createBBoxDrift({
      candidateBBox: candidateAnalysis.visibleBBox,
      referenceBBox: referenceAnalysis.visibleBBox,
    });
    const maximumObservedBBoxDriftPx = Math.max(...Object.values(bboxDriftPx));
    const bowOverlap = calculateLayerOverlap({
      basePixels: candidatePixels,
      colorDistanceThreshold,
      layerPixels,
    });
    const visualDecision = await readSiblingVisualDecision({
      candidatePath,
      projectRoot,
    });
    const blockers = [];

    if (!dimensionMatches) {
      blockers.push('canvas-size-mismatch');
    }
    if (!candidatePixels.hasAlpha) {
      blockers.push('missing-alpha-channel');
    }
    if (!candidateAnalysis.visibleBBox) {
      blockers.push('empty-alpha');
    }
    if (maximumObservedBBoxDriftPx > maximumBBoxDriftPx) {
      blockers.push('bbox-drift');
    }
    if (bowOverlap.overlapRatio > maximumOverlapRatio) {
      blockers.push('red-side-bow-overlap');
    }
    if (blockers.length === 0 && visualDecision && !visualDecision.productionPromotionAllowed) {
      blockers.push('visual-decision-rejected');
    }

    const status = createCandidateStatus({ blockers, visualDecision });

    return {
      path: normalizeProjectRelativePath(candidatePath, projectRoot),
      status,
      blockers,
      visualDecision,
      width: candidatePixels.width,
      height: candidatePixels.height,
      hasAlpha: candidatePixels.hasAlpha,
      visibleAlphaPixelCount: candidateAnalysis.visibleAlphaPixels,
      visibleBBox: candidateAnalysis.visibleBBox,
      referenceVisibleBBox: referenceAnalysis.visibleBBox,
      bboxDriftPx,
      maximumObservedBBoxDriftPx,
      bowVisiblePixelCount: bowOverlap.layerVisiblePixelCount,
      bowOverlapPixelCount: bowOverlap.baseOverlapPixelCount,
      bowOverlapRatio: bowOverlap.overlapRatio,
    };
  } catch (error) {
    assert(error instanceof Error);

    return {
      path: normalizeProjectRelativePath(candidatePath, projectRoot),
      status: 'blocked',
      blockers: ['read-error'],
      errorMessage: error.message,
    };
  }
}

async function readSiblingVisualDecision({ candidatePath, projectRoot }) {
  const visualDecisionPath = path.join(path.dirname(candidatePath), SIBLING_VISUAL_DECISION_FILENAME);

  if (!(await pathExists(visualDecisionPath))) {
    return null;
  }

  const visualDecisionDocument = JSON.parse(await readFile(visualDecisionPath, 'utf8'));
  const status = typeof visualDecisionDocument.status === 'string'
    ? visualDecisionDocument.status
    : 'missing-status';
  const productionPromotionAllowed = visualDecisionDocument.productionPromotionAllowed === true
    || (
      visualDecisionDocument.productionPromotionAllowed === undefined
      && VISUAL_DECISION_APPROVED_STATUSES.has(status)
    );
  const rejectionReasons = Array.isArray(visualDecisionDocument.rejectionReasons)
    ? visualDecisionDocument.rejectionReasons.filter((reason) => typeof reason === 'string' && reason.length > 0)
    : [];

  return {
    status,
    decisionPath: normalizeProjectRelativePath(visualDecisionPath, projectRoot),
    productionPromotionAllowed,
    rejectionReasons,
  };
}

function createCandidateStatus({ blockers, visualDecision }) {
  if (blockers.length === 0) {
    return 'numeric-pass-review-required';
  }

  if (
    blockers.length === 1
    && blockers[0] === 'visual-decision-rejected'
    && visualDecision
    && !visualDecision.productionPromotionAllowed
  ) {
    return 'visual-decision-rejected';
  }

  return 'blocked';
}

function analyzeVisiblePixels({ width, height, rgba }) {
  let visibleAlphaPixels = 0;
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelOffset = (y * width + x) * RGBA_CHANNEL_COUNT;
      const alpha = rgba[pixelOffset + 3] ?? 0;

      if (alpha <= 0) {
        continue;
      }

      visibleAlphaPixels += 1;
      minimumX = Math.min(minimumX, x);
      minimumY = Math.min(minimumY, y);
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    }
  }

  return {
    visibleAlphaPixels,
    visibleBBox: visibleAlphaPixels > 0
      ? { minimumX, minimumY, maximumX, maximumY }
      : null,
  };
}

function createBBoxDrift({ candidateBBox, referenceBBox }) {
  if (!candidateBBox || !referenceBBox) {
    return {
      minimumX: Number.POSITIVE_INFINITY,
      minimumY: Number.POSITIVE_INFINITY,
      maximumX: Number.POSITIVE_INFINITY,
      maximumY: Number.POSITIVE_INFINITY,
    };
  }

  return {
    minimumX: Math.abs(candidateBBox.minimumX - referenceBBox.minimumX),
    minimumY: Math.abs(candidateBBox.minimumY - referenceBBox.minimumY),
    maximumX: Math.abs(candidateBBox.maximumX - referenceBBox.maximumX),
    maximumY: Math.abs(candidateBBox.maximumY - referenceBBox.maximumY),
  };
}

function calculateLayerOverlap({ basePixels, colorDistanceThreshold, layerPixels }) {
  if (basePixels.width !== layerPixels.width || basePixels.height !== layerPixels.height) {
    return {
      layerVisiblePixelCount: 0,
      baseOverlapPixelCount: 0,
      overlapRatio: 1,
    };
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

  return {
    layerVisiblePixelCount,
    baseOverlapPixelCount,
    overlapRatio: layerVisiblePixelCount > 0
      ? Number((baseOverlapPixelCount / layerVisiblePixelCount).toFixed(6))
      : 0,
  };
}

function compareCandidateReports(leftCandidate, rightCandidate) {
  if (leftCandidate.status !== rightCandidate.status) {
    return createCandidateStatusRank(leftCandidate.status) - createCandidateStatusRank(rightCandidate.status);
  }

  const leftDrift = Number.isFinite(leftCandidate.maximumObservedBBoxDriftPx)
    ? leftCandidate.maximumObservedBBoxDriftPx
    : Number.MAX_SAFE_INTEGER;
  const rightDrift = Number.isFinite(rightCandidate.maximumObservedBBoxDriftPx)
    ? rightCandidate.maximumObservedBBoxDriftPx
    : Number.MAX_SAFE_INTEGER;

  return leftCandidate.bowOverlapRatio - rightCandidate.bowOverlapRatio
    || leftDrift - rightDrift
    || leftCandidate.path.localeCompare(rightCandidate.path);
}

function createCandidateStatusRank(status) {
  if (status === 'numeric-pass-review-required') {
    return 0;
  }

  if (status === 'visual-decision-rejected') {
    return 1;
  }

  return 2;
}

function validatePoseList(poses) {
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new Error('poses must be a non-empty array');
  }

  for (const pose of poses) {
    validateSafePathSegment('pose', pose);
  }
}

function validateSafePathSegment(fieldName, value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]+$/u.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function validatePositiveInteger(fieldName, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }
}

function validateNonNegativeNumber(fieldName, value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative number`);
  }
}

function validateRatio(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error('maximumOverlapRatio must be between 0 and 1');
  }
}

function resolvePosePathMap({ fieldName, pathMap, poses, projectRoot }) {
  return Object.fromEntries(
    poses.map((pose) => {
      if (typeof pathMap?.[pose] !== 'string' || pathMap[pose].length === 0) {
        throw new Error(`${fieldName}.${pose} must be a non-empty path`);
      }

      return [pose, resolveProjectPath({
        fieldName: `${fieldName}.${pose}`,
        inputPath: pathMap[pose],
        projectRoot,
      })];
    }),
  );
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

function normalizePosePathMap(pathMap, projectRoot) {
  return Object.fromEntries(
    Object.entries(pathMap).map(([pose, filePath]) => [pose, normalizeProjectRelativePath(filePath, projectRoot)]),
  );
}

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).replace(/\\/gu, '/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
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
    } else if (argumentName === '--scan-roots') {
      options.scanRoots = argumentValue.split(',').map((scanRoot) => scanRoot.trim()).filter(Boolean);
    } else if (argumentName === '--reference-base-pattern') {
      options.referenceBasePattern = argumentValue;
    } else if (argumentName === '--layer-pattern') {
      options.layerPattern = argumentValue;
    } else if (argumentName === '--canvas-size') {
      options.canvasSize = Number(argumentValue);
    } else if (argumentName === '--maximum-bbox-drift-px') {
      options.maximumBBoxDriftPx = Number(argumentValue);
    } else if (argumentName === '--maximum-overlap-ratio') {
      options.maximumOverlapRatio = Number(argumentValue);
    } else if (argumentName === '--color-distance-threshold') {
      options.colorDistanceThreshold = Number(argumentValue);
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!options.outputPath) {
    throw new Error('--out is required');
  }

  return options;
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

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(options.projectRoot ?? PROJECT_ROOT);
  const poses = options.poses ?? DEFAULT_POSES;
  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses,
    scanRoots: options.scanRoots ?? DEFAULT_SCAN_ROOTS,
    referenceBasePaths: createPosePatternMap({
      fieldName: 'reference-base-pattern',
      pattern: options.referenceBasePattern ?? DEFAULT_REFERENCE_BASE_PATTERN,
      poses,
    }),
    layerImagePaths: createPosePatternMap({
      fieldName: 'layer-pattern',
      pattern: options.layerPattern ?? DEFAULT_LAYER_PATTERN,
      poses,
    }),
    canvasSize: options.canvasSize ?? DEFAULT_CANVAS_SIZE,
    maximumBBoxDriftPx: options.maximumBBoxDriftPx ?? DEFAULT_MAXIMUM_BBOX_DRIFT_PX,
    maximumOverlapRatio: options.maximumOverlapRatio ?? DEFAULT_MAXIMUM_OVERLAP_RATIO,
    colorDistanceThreshold: options.colorDistanceThreshold ?? DEFAULT_COLOR_DISTANCE_THRESHOLD,
  });
  const outputPath = resolveProjectPath({
    fieldName: 'out',
    inputPath: options.outputPath,
    projectRoot,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: report.status,
    productionPromotionAllowed: report.productionPromotionAllowed,
    manifestApprovalAllowed: report.manifestApprovalAllowed,
    candidateCount: report.candidateCount,
    numericPassCandidateCount: report.numericPassCandidateCount,
    promotionCandidateCount: report.promotionCandidateCount,
    outputPath: normalizeProjectRelativePath(outputPath, projectRoot),
  }, null, 2));
  process.exitCode = report.productionPromotionAllowed ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
