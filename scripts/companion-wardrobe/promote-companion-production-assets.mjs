import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFile, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_READINESS_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness.json',
);
const DEFAULT_IMAGEGEN_CANDIDATE_REVIEW_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-imagegen-candidate-reviews-summary.json',
);
const DEFAULT_COPY_LOG_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-copy-log.md',
);
const PUBLIC_ROOT = path.join(PROJECT_ROOT, 'apps', 'web', 'public');
const PUBLIC_ASSET_PREFIX = '/live2d/study-companion/';
const IMAGEGEN_LAYER_SEGMENT = '/layers-imagegen/';
const PRODUCTION_LAYER_SEGMENT = '/layers-production/';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PRODUCTION_COPY_REQUIRED_STATE = 'production-copy-required';
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const PASSED_HARD_GATE_STATUS = 'passed-hard-gate';
const SEMANTIC_REJECTED_STATUS = 'semantic-rejected';
const SOURCE_PIXEL_PROOF_MISSING_STATUS = 'source-pixel-proof-missing';
const SOURCE_PIXEL_MISMATCH_STATUS = 'source-pixel-mismatch';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SHA256_PREFIX = 'sha256:';

export function createProductionPromotionPlan({
  manifest,
  readinessReport,
  itemId,
  candidateReviewSummary = { candidateReviews: [] },
}) {
  const manifestItem = (manifest.items ?? []).find((item) => item.id === itemId);
  if (!manifestItem) {
    throw new Error(`item not found in manifest: ${itemId}`);
  }

  const readinessItem = (readinessReport.items ?? []).find((item) => item.itemId === itemId);
  if (!readinessItem) {
    throw new Error(`item not found in production readiness: ${itemId}`);
  }

  if (readinessItem.nextState !== PRODUCTION_COPY_REQUIRED_STATE) {
    throw new Error(`item "${itemId}" must be in production-copy-required, got ${readinessItem.nextState}`);
  }

  assertCandidateReviewsAllowProductionCopy({
    itemId,
    slot: manifestItem.slot,
    candidateReviews: candidateReviewSummary.candidateReviews ?? [],
    requiredPoses: resolvePoses(manifest),
  });

  const primaryPart = (manifestItem.parts ?? []).find((part) => typeof part.imagePattern === 'string');
  if (!primaryPart) {
    throw new Error(`item "${itemId}" has no imagePattern part to promote`);
  }

  validatePublicAssetPath(primaryPart.imagePattern.replace('{pose}', 'idle'));
  const productionImagePattern = createProductionImagePattern(manifestItem);
  const poses = resolvePoses(manifest);

  return {
    itemId: manifestItem.id,
    slot: manifestItem.slot,
    label: manifestItem.label,
    sourceImagePattern: primaryPart.imagePattern,
    productionImagePattern,
    poses,
    copyOperations: poses.map((pose) => ({
      pose,
      sourcePublicPath: primaryPart.imagePattern.replace('{pose}', pose),
      targetPublicPath: productionImagePattern.replace('{pose}', pose),
    })),
  };
}

export function applyProductionPromotionToManifest({
  manifest,
  itemId,
  productionImagePattern,
  contentHashesByPose,
}) {
  return {
    ...manifest,
    items: (manifest.items ?? []).map((item) => {
      if (item.id !== itemId) {
        return item;
      }

      return {
        ...item,
        sourceMode: PRODUCTION_SOURCE_MODE,
        approvalStatus: APPROVED_STATUS,
        approvedForMixAndMatch: true,
        parts: (item.parts ?? []).map((part, partIndex) => {
          if (partIndex !== 0 && typeof part.imagePattern !== 'string') {
            return part;
          }

          return {
            ...part,
            imagePattern: productionImagePattern,
            contentHash: createCombinedContentHash(contentHashesByPose),
            poseContentHashes: { ...contentHashesByPose },
          };
        }),
      };
    }),
  };
}

export async function promoteCompanionProductionAssets({
  manifestPath,
  readinessPath,
  candidateReviewSummaryPath,
  copyLogPath,
  itemId,
  projectRoot = PROJECT_ROOT,
}) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const readinessReport = JSON.parse(await readFile(readinessPath, 'utf8'));
  const candidateReviewSummary = await loadJsonFileIfExists(
    candidateReviewSummaryPath,
    { candidateReviews: [] },
  );
  const plan = createProductionPromotionPlan({
    manifest,
    readinessReport,
    itemId,
    candidateReviewSummary,
  });
  const contentHashesByPose = await copyPromotionAssets({ plan, projectRoot });
  const updatedManifest = applyProductionPromotionToManifest({
    manifest,
    itemId,
    productionImagePattern: plan.productionImagePattern,
    contentHashesByPose,
  });

  await writeFile(manifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`, 'utf8');
  await appendPromotionCopyLog({ copyLogPath, plan, contentHashesByPose });

  return {
    itemId,
    productionImagePattern: plan.productionImagePattern,
    contentHashesByPose,
  };
}

async function loadJsonFileIfExists(filePath, fallbackValue) {
  if (!filePath) {
    return fallbackValue;
  }

  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

function assertCandidateReviewsAllowProductionCopy({ itemId, slot, candidateReviews, requiredPoses }) {
  const latestReviewsByPose = createLatestCandidateReviewsByPose({ itemId, slot, candidateReviews });
  const blockingReviews = [...latestReviewsByPose.values()]
    .map((candidateReview) => ({
      candidateReview,
      blockerStatus: resolveCandidateReviewBlockerStatus(candidateReview),
    }))
    .filter((candidateReviewResult) => candidateReviewResult.blockerStatus !== null);

  if (blockingReviews.length > 0) {
    const blockingReviewSummary = blockingReviews
      .map(({ candidateReview, blockerStatus }) => `${candidateReview.pose ?? 'unknown-pose'}:${blockerStatus}`)
      .join(', ');

    throw new Error(`imagegen candidate blocks production copy for "${itemId}": ${blockingReviewSummary}`);
  }

  const missingProductionAllowedPoses = requiredPoses.filter((pose) => !latestReviewsByPose.has(pose));

  if (missingProductionAllowedPoses.length > 0) {
    throw new Error(
      `missing production-allowed imagegen candidate reviews for "${itemId}": ${missingProductionAllowedPoses.join(', ')}`,
    );
  }
}

function resolveCandidateReviewBlockerStatus(candidateReview) {
  if (hasSemanticRejection(candidateReview)) {
    return SEMANTIC_REJECTED_STATUS;
  }

  if (Array.isArray(candidateReview.errorCodes) && candidateReview.errorCodes.includes(SOURCE_PIXEL_MISMATCH_STATUS)) {
    return SOURCE_PIXEL_MISMATCH_STATUS;
  }

  if (candidateReview.sourcePixelMatchRequired !== true || !candidateReview.sourcePixelMatch) {
    return SOURCE_PIXEL_PROOF_MISSING_STATUS;
  }

  if (candidateReview.sourcePixelMatch.status !== 'pass') {
    return candidateReview.sourcePixelMatch.status === 'fail'
      ? SOURCE_PIXEL_MISMATCH_STATUS
      : SOURCE_PIXEL_PROOF_MISSING_STATUS;
  }

  if (candidateReview.status !== PASSED_HARD_GATE_STATUS || candidateReview.productionCopyAllowed !== true) {
    return candidateReview.status ?? 'unknown-status';
  }

  return null;
}

function hasSemanticRejection(candidateReview) {
  return typeof candidateReview.semanticRejectionPath === 'string'
    && candidateReview.semanticRejectionPath.trim().length > 0;
}

function createLatestCandidateReviewsByPose({ itemId, slot, candidateReviews }) {
  const latestReviewsByPose = new Map();

  for (const candidateReview of candidateReviews ?? []) {
    if (
      candidateReview?.itemId !== itemId ||
      candidateReview?.slot !== slot ||
      typeof candidateReview.pose !== 'string'
    ) {
      continue;
    }

    const currentReview = latestReviewsByPose.get(candidateReview.pose);
    if (!currentReview || compareCandidateReviewFreshness(currentReview, candidateReview) < 0) {
      latestReviewsByPose.set(candidateReview.pose, candidateReview);
    }
  }

  return latestReviewsByPose;
}

function compareCandidateReviewFreshness(leftReview, rightReview) {
  const generatedAtComparison = String(leftReview.generatedAt ?? '').localeCompare(String(rightReview.generatedAt ?? ''));

  if (generatedAtComparison !== 0) {
    return generatedAtComparison;
  }

  return String(leftReview.reviewPath ?? '').localeCompare(String(rightReview.reviewPath ?? ''));
}

async function copyPromotionAssets({ plan, projectRoot }) {
  const contentHashesByPose = {};

  for (const copyOperation of plan.copyOperations) {
    validatePublicAssetPath(copyOperation.sourcePublicPath);
    validateProductionPublicAssetPath(copyOperation.targetPublicPath);

    const sourcePath = publicPathToFilePath({ projectRoot, publicPath: copyOperation.sourcePublicPath });
    const targetPath = publicPathToFilePath({ projectRoot, publicPath: copyOperation.targetPublicPath });
    const sourceContent = await readFile(sourcePath);
    const sourceHash = createSha256Hash(sourceContent);

    await mkdir(path.dirname(targetPath), { recursive: true });
    if (await fileExists(targetPath)) {
      const targetHash = createSha256Hash(await readFile(targetPath));
      if (targetHash !== sourceHash) {
        throw new Error(`target production file already exists with different content: ${copyOperation.targetPublicPath}`);
      }
    } else {
      await copyFile(sourcePath, targetPath);
    }

    contentHashesByPose[copyOperation.pose] = sourceHash;
  }

  return contentHashesByPose;
}

async function appendPromotionCopyLog({ copyLogPath, plan, contentHashesByPose }) {
  await mkdir(path.dirname(copyLogPath), { recursive: true });
  const copiedRows = plan.copyOperations
    .map((copyOperation) =>
      `| ${copyOperation.pose} | ${copyOperation.sourcePublicPath} | ${copyOperation.targetPublicPath} | ${contentHashesByPose[copyOperation.pose]} |`,
    )
    .join('\n');
  const logEntry = [
    `\n## ${new Date().toISOString()} ${plan.slot}/${plan.itemId}`,
    '',
    '| pose | source | target | checksum |',
    '| --- | --- | --- | --- |',
    copiedRows,
    '',
  ].join('\n');

  await appendFile(copyLogPath, logEntry, 'utf8');
}

async function fileExists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

function createProductionImagePattern(item) {
  const slotId = assertSafePathSegment(item.slot, 'slot');
  const itemId = assertSafePathSegment(item.id, 'item');
  return `/live2d/study-companion/layers-production/${slotId}/${itemId}/q-companion-{pose}.png`;
}

function assertSafePathSegment(value, label) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/u.test(value ?? '')) {
    throw new Error(`invalid ${label} path segment: ${value}`);
  }

  return value;
}

function resolvePoses(manifest) {
  const manifestPoses = Array.isArray(manifest.poses) ? manifest.poses : [];
  const poses = REQUIRED_POSES.filter((pose) => manifestPoses.includes(pose));
  return poses.length === REQUIRED_POSES.length ? poses : REQUIRED_POSES;
}

function createCombinedContentHash(contentHashesByPose) {
  return createSha256Hash(Buffer.from(JSON.stringify(contentHashesByPose)));
}

function createSha256Hash(content) {
  return `${SHA256_PREFIX}${createHash('sha256').update(content).digest('hex')}`;
}

function publicPathToFilePath({ projectRoot, publicPath }) {
  validatePublicAssetPath(publicPath);
  const filePath = path.resolve(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\/+/u, ''));

  if (!isPathInsideDirectory(filePath, path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion'))) {
    throw new Error(`public asset path escapes study companion root: ${publicPath}`);
  }

  return filePath;
}

function validateProductionPublicAssetPath(publicPath) {
  validatePublicAssetPath(publicPath);
  if (!publicPath.includes(PRODUCTION_LAYER_SEGMENT)) {
    throw new Error(`production target must use ${PRODUCTION_LAYER_SEGMENT}: ${publicPath}`);
  }
}

function validatePublicAssetPath(publicPath) {
  if (typeof publicPath !== 'string' || !publicPath.startsWith(PUBLIC_ASSET_PREFIX)) {
    throw new Error(`asset path must start with ${PUBLIC_ASSET_PREFIX}: ${publicPath}`);
  }

  if (
    publicPath.includes('..') ||
    publicPath.includes('\\') ||
    publicPath.includes('//') ||
    publicPath.includes('?') ||
    publicPath.includes('#') ||
    /^https?:/iu.test(publicPath)
  ) {
    throw new Error(`unsafe asset path: ${publicPath}`);
  }

  if (!publicPath.includes(IMAGEGEN_LAYER_SEGMENT) && !publicPath.includes(PRODUCTION_LAYER_SEGMENT)) {
    throw new Error(`asset path must use a wardrobe layer root: ${publicPath}`);
  }
}

function resolveProjectPath(inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(PROJECT_ROOT, inputPath);

  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    throw new Error('path resolves outside project root');
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--item') {
      cliOptions.itemId = argumentValue;
    } else if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--readiness') {
      cliOptions.readinessPath = argumentValue;
    } else if (argumentName === '--imagegen-candidate-reviews') {
      cliOptions.imagegenCandidateReviewSummaryPath = argumentValue;
    } else if (argumentName === '--copy-log') {
      cliOptions.copyLogPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.itemId) {
    throw new Error('--item requires a value');
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const result = await promoteCompanionProductionAssets({
    manifestPath: resolveProjectPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH),
    readinessPath: resolveProjectPath(cliOptions.readinessPath ?? DEFAULT_READINESS_PATH),
    candidateReviewSummaryPath: resolveProjectPath(
      cliOptions.imagegenCandidateReviewSummaryPath ?? DEFAULT_IMAGEGEN_CANDIDATE_REVIEW_SUMMARY_PATH,
    ),
    copyLogPath: resolveProjectPath(cliOptions.copyLogPath ?? DEFAULT_COPY_LOG_PATH),
    itemId: cliOptions.itemId,
  });

  console.log(JSON.stringify(result, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
