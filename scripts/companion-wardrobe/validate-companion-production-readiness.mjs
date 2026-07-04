import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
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
const DEFAULT_FIT_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-fit-summary.json',
);
const DEFAULT_VISUAL_REVIEW_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review.json',
);
const DEFAULT_IMAGEGEN_CANDIDATE_REVIEW_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-imagegen-candidate-reviews-summary.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness.json',
);
const PUBLIC_ROOT = path.join(PROJECT_ROOT, 'apps', 'web', 'public');
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const PASS_STATUS = 'pass';
const READY_STATUS = 'ready';
const BLOCKED_STATUS = 'blocked';
const FAIL_STATUS = 'fail';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const FAILED_HARD_GATE_STATUS = 'failed-hard-gate';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function loadJsonFileIfExists(filePath, fallbackValue) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

export function createCompanionProductionReadinessReport({
  manifest,
  fitSummary,
  visualReview = { items: [] },
  imagegenCandidateReviewSummary = { candidateReviews: [] },
  productionFilesByItemId = {},
}) {
  const fitItemsByItemId = createFitItemsByItemId(fitSummary);
  const visualReviewItemsByItemId = new Map((visualReview.items ?? []).map((item) => [item.itemId, item]));
  const items = (manifest.items ?? []).map((manifestItem) =>
    validateProductionReadinessItem({
      manifestItem,
      fitItem: fitItemsByItemId.get(manifestItem.id),
      visualReviewItem: visualReviewItemsByItemId.get(manifestItem.id),
      productionFiles: productionFilesByItemId[manifestItem.id] ?? {},
      imagegenCandidateReviews: imagegenCandidateReviewSummary.candidateReviews ?? [],
    }),
  );

  return {
    generatedAt: new Date().toISOString(),
    totalItemCount: items.length,
    readyItemIds: items.filter((item) => item.readyForProductionApproval).map((item) => item.itemId),
    blockedItemIds: items.filter((item) => !item.readyForProductionApproval).map((item) => item.itemId),
    items,
  };
}

export function validateProductionReadinessItem({
  manifestItem,
  fitItem,
  visualReviewItem,
  productionFiles,
  imagegenCandidateReviews = [],
}) {
  const blockers = [];
  const itemId = manifestItem.id;
  const slot = manifestItem.slot;
  const currentManifestState = {
    sourceMode: manifestItem.sourceMode,
    approvalStatus: manifestItem.approvalStatus,
    approvedForMixAndMatch: manifestItem.approvedForMixAndMatch,
  };

  if (!fitItem) {
    blockers.push('fit-summary-missing');
  } else if (fitItem.status !== PASS_STATUS) {
    blockers.push(`fit-status-${fitItem.status}`);
  } else if (fitItem.checkedPoseCount !== REQUIRED_POSES.length) {
    blockers.push('fit-four-pose-incomplete');
  }

  if (!visualReviewItem) {
    blockers.push('visual-review-missing');
  } else if (visualReviewItem.status !== PASS_STATUS) {
    blockers.push(`visual-review-${visualReviewItem.status}`);
  }

  const missingProductionPoses = REQUIRED_POSES.filter((pose) => !productionFiles[pose]);
  if (missingProductionPoses.length > 0) {
    blockers.push(`production-png-missing:${missingProductionPoses.join(',')}`);
  }

  if (!isManifestProductionApproved(manifestItem)) {
    blockers.push('manifest-not-production-approved');
  }

  blockers.push(...createImagegenCandidateReviewBlockers({
    itemId,
    slot,
    imagegenCandidateReviews,
  }));

  const readyForProductionApproval = blockers.length === 0;

  return {
    itemId,
    slot,
    status: readyForProductionApproval ? READY_STATUS : BLOCKED_STATUS,
    readyForProductionApproval,
    nextState: resolveNextState({ blockers, fitItem, visualReviewItem, productionFiles }),
    blockers,
    currentManifestState,
    fitGateStatus: resolveReportedFitStatus({ fitItem, visualReviewItem }),
    pixelFitGateStatus: fitItem?.status ?? 'missing',
    fitStatus: resolveReportedFitStatus({ fitItem, visualReviewItem }),
    visualReviewStatus: visualReviewItem?.status ?? 'missing',
    productionFiles,
  };
}

export async function discoverProductionFilesByItemId({ manifest, projectRoot = PROJECT_ROOT }) {
  const productionFilesByItemId = {};

  for (const manifestItem of manifest.items ?? []) {
    const itemProductionFiles = {};

    for (const part of manifestItem.parts ?? []) {
      if (typeof part.imagePattern !== 'string') {
        continue;
      }

      for (const pose of REQUIRED_POSES) {
        const publicPath = part.imagePattern.replace('{pose}', pose);

        if (!publicPath.includes('/layers-production/')) {
          continue;
        }

        const filePath = path.join(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\/+/u, ''));
        if (await fileExists(filePath)) {
          itemProductionFiles[pose] = publicPath;
        }
      }
    }

    productionFilesByItemId[manifestItem.id] = itemProductionFiles;
  }

  return productionFilesByItemId;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function createFitItemsByItemId(fitSummary) {
  const fitItemsByItemId = new Map();

  for (const slotSummary of Object.values(fitSummary.slots ?? {})) {
    for (const fitItem of slotSummary.items ?? []) {
      fitItemsByItemId.set(fitItem.itemId, fitItem);
    }
  }

  return fitItemsByItemId;
}

function resolveNextState({ blockers, fitItem, visualReviewItem, productionFiles }) {
  if (!fitItem || fitItem.status !== PASS_STATUS) {
    return 'rejected-regenerate';
  }

  if (visualReviewItem?.status === FAIL_STATUS || visualReviewItem?.status === REJECTED_REGENERATE_STATUS) {
    return 'rejected-regenerate';
  }

  if (hasBlockerPrefix(blockers, 'imagegen-candidate-failed-hard-gate:')) {
    return 'rejected-regenerate';
  }

  if (!visualReviewItem || visualReviewItem.status !== PASS_STATUS) {
    return 'visually-reviewed-required';
  }

  if (hasBlockerPrefix(blockers, 'imagegen-candidate-production-copy-blocked:')) {
    return 'visually-reviewed-required';
  }

  if (REQUIRED_POSES.some((pose) => !productionFiles[pose])) {
    return 'production-copy-required';
  }

  if (blockers.includes('manifest-not-production-approved')) {
    return 'manifest-approved-required';
  }

  return 'production-approved';
}

function resolveReportedFitStatus({ fitItem, visualReviewItem }) {
  if (visualReviewItem?.status === FAIL_STATUS || visualReviewItem?.status === REJECTED_REGENERATE_STATUS) {
    return visualReviewItem.status;
  }

  return fitItem?.status ?? 'missing';
}

function createImagegenCandidateReviewBlockers({ itemId, slot, imagegenCandidateReviews }) {
  const blockers = [];
  const latestReviewsByPose = createLatestImagegenCandidateReviewsByPose({
    itemId,
    slot,
    imagegenCandidateReviews,
  });

  for (const [pose, candidateReview] of latestReviewsByPose) {
    if (candidateReview.status === FAILED_HARD_GATE_STATUS) {
      blockers.push(`imagegen-candidate-failed-hard-gate:${pose}`);
    }

    if (candidateReview.productionCopyAllowed !== true) {
      blockers.push(`imagegen-candidate-production-copy-blocked:${pose}`);
    }
  }

  return blockers;
}

function createLatestImagegenCandidateReviewsByPose({ itemId, slot, imagegenCandidateReviews }) {
  const latestReviewsByPose = new Map();

  for (const candidateReview of imagegenCandidateReviews ?? []) {
    if (
      !candidateReview ||
      candidateReview.itemId !== itemId ||
      candidateReview.slot !== slot ||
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

function hasBlockerPrefix(blockers, blockerPrefix) {
  return blockers.some((blocker) => blocker.startsWith(blockerPrefix));
}

function isManifestProductionApproved(manifestItem) {
  return (
    manifestItem.sourceMode === PRODUCTION_SOURCE_MODE &&
    manifestItem.approvalStatus === APPROVED_STATUS &&
    manifestItem.approvedForMixAndMatch === true
  );
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifest = await loadJsonFileIfExists(resolveProjectPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH), { items: [] });
  const fitSummary = await loadJsonFileIfExists(resolveProjectPath(cliOptions.fitSummaryPath ?? DEFAULT_FIT_SUMMARY_PATH), { slots: {} });
  const visualReview = await loadJsonFileIfExists(resolveProjectPath(cliOptions.visualReviewPath ?? DEFAULT_VISUAL_REVIEW_PATH), { items: [] });
  const imagegenCandidateReviewSummary = await loadJsonFileIfExists(
    resolveProjectPath(cliOptions.imagegenCandidateReviewSummaryPath ?? DEFAULT_IMAGEGEN_CANDIDATE_REVIEW_SUMMARY_PATH),
    { candidateReviews: [] },
  );
  const productionFilesByItemId = await discoverProductionFilesByItemId({ manifest });
  const report = createCompanionProductionReadinessReport({
    manifest,
    fitSummary,
    visualReview,
    imagegenCandidateReviewSummary,
    productionFilesByItemId,
  });
  const outputPath = resolveProjectPath(cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH);

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    totalItemCount: report.totalItemCount,
    readyCount: report.readyItemIds.length,
    blockedCount: report.blockedItemIds.length,
    outputPath: normalizeProjectRelativePath(outputPath),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--fit-summary') {
      cliOptions.fitSummaryPath = argumentValue;
    } else if (argumentName === '--visual-review') {
      cliOptions.visualReviewPath = argumentValue;
    } else if (argumentName === '--imagegen-candidate-reviews') {
      cliOptions.imagegenCandidateReviewSummaryPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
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

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
