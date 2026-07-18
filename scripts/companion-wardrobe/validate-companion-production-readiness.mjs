import assert from 'node:assert/strict';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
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
const DEFAULT_SOURCE_PIXEL_EXTRACTION_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'source-pixel-extractions',
);
const DEFAULT_BASE_NEUTRALITY_AUDIT_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
);
const DEFAULT_CLEAN_BASE_NATIVE_EXECUTION_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-clean-base-native-imagegen-execution-current.json',
);
const DEFAULT_CLEAN_BASE_CANDIDATE_GATE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-clean-base-edit-candidate-gate-current.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness.json',
);
const DEFAULT_CURRENT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness-current.json',
);
const SOURCE_PIXEL_EXTRACTION_BATCH_FILE_NAME = 'source-pixel-extraction-batch.json';
const SOURCE_PIXEL_FULLSPLIT_SUMMARY_FILE_SUFFIX = '-fullsplit-summary.json';
const PHOTOSHOP_SOURCE_PIXEL_WORKBENCH_RELATIVE_DIRECTORY = path.join(
  'docs',
  'superpowers',
  'audits',
  'photoshop-source-pixel-workbench',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const APPROVED_FOR_PRODUCTION_COPY_STATUS = 'approved-for-production-copy';
const PASS_STATUS = 'pass';
const READY_STATUS = 'ready';
const BLOCKED_STATUS = 'blocked';
const FAIL_STATUS = 'fail';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const FAILED_HARD_GATE_STATUS = 'failed-hard-gate';
const SEMANTIC_REJECTED_BLOCKER_PREFIX = 'imagegen-candidate-semantic-rejected:';
const SOURCE_PIXEL_MISMATCH_BLOCKER_PREFIX = 'imagegen-candidate-source-pixel-mismatch:';
const SOURCE_EDIT_SEMANTIC_BLOCKER_PREFIX = 'imagegen-candidate-source-edit-semantic-failed:';
const SOURCE_PIXEL_PROOF_MISSING_BLOCKER_PREFIX = 'imagegen-candidate-source-pixel-proof-missing:';
const SOURCE_PIXEL_EXTRACTION_REJECTED_BLOCKER_PREFIX = 'source-pixel-extraction-rejected-regenerate:';
const SOURCE_PIXEL_EXTRACTION_SOURCE_ANCHOR_MISSING_BLOCKER_PREFIX = 'source-pixel-extraction-source-anchor-missing:';
const SOURCE_PIXEL_EXTRACTION_ANCHOR_COVERAGE_GATE_MISSING_BLOCKER_PREFIX = 'source-pixel-extraction-anchor-coverage-gate-missing:';
const SOURCE_PIXEL_EXTRACTION_NOT_APPROVED_BLOCKER_PREFIX = 'source-pixel-extraction-not-production-copy-approved:';
const SOURCE_PIXEL_EXTRACTION_APPROVED_MISSING_BLOCKER = 'source-pixel-extraction-approved-missing';
const BASE_NEUTRALITY_FAILED_BLOCKER_PREFIX = 'base-neutrality-failed:';
const BASE_NEUTRALITY_ITEM_MISMATCH_BLOCKER = 'base-neutrality-item-mismatch';
const BASE_NEUTRALITY_SLOT_MISMATCH_BLOCKER = 'base-neutrality-slot-mismatch';
const BASE_NEUTRALITY_AUDIT_FILE_PREFIX = 'companion-base-neutrality-';
const BASE_NEUTRALITY_AUDIT_FILE_SUFFIX = '-current.json';
const CLEAN_BASE_BLOCKER_PREFIX = 'clean-base-';
const CLEAN_BASE_NATIVE_EDIT_NOT_VALIDATED_BLOCKER = 'clean-base-native-edit-not-validated';
const CLEAN_BASE_CANDIDATE_GATE_NOT_PASSED_BLOCKER = 'clean-base-candidate-gate-not-passed';
const MANIFEST_NOT_PRODUCTION_APPROVED_BLOCKER = 'manifest-not-production-approved';
const SOURCE_EDIT_SEMANTIC_ERROR_CODES = new Set([
  'subject-removal-not-performed',
  'missing-visible-target-pixels',
  'visible-bbox-outside-allowed-bbox',
]);
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const STRICT_GATE_PASS_STATUS = 'pass';
const STRICT_GATE_FAIL_STATUS = 'fail';
const CLEAN_BASE_NATIVE_COMPLETED_STATUS = 'completed';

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
  sourcePixelExtractionBatches = [],
  photoshopDecisionRecordsByItemId = {},
  productionFilesByItemId = {},
  baseNeutralityAuditsByItemId = {},
  cleanBaseNativeExecution = null,
  cleanBaseCandidateGate = null,
}) {
  const fitItemsByItemId = createFitItemsByItemId(fitSummary);
  const visualReviewItemsByItemId = new Map((visualReview.items ?? []).map((item) => [item.itemId, item]));
  const cleanBaseReadiness = createCleanBaseReadinessState({
    cleanBaseNativeExecution,
    cleanBaseCandidateGate,
  });
  const items = (manifest.items ?? []).map((manifestItem) =>
    validateProductionReadinessItem({
      manifestItem,
      fitItem: fitItemsByItemId.get(manifestItem.id),
      visualReviewItem: visualReviewItemsByItemId.get(manifestItem.id),
      productionFiles: productionFilesByItemId[manifestItem.id] ?? {},
      imagegenCandidateReviews: imagegenCandidateReviewSummary.candidateReviews ?? [],
      sourcePixelExtractionBatches,
      photoshopDecisionRecord: photoshopDecisionRecordsByItemId[manifestItem.id],
      baseNeutralityAudit: baseNeutralityAuditsByItemId[manifestItem.id],
      cleanBaseReadiness,
    }),
  );

  return {
    generatedAt: new Date().toISOString(),
    totalItemCount: items.length,
    cleanBaseReadiness,
    readyItemIds: items.filter((item) => item.readyForProductionApproval).map((item) => item.itemId),
    blockedItemIds: items.filter((item) => !item.readyForProductionApproval).map((item) => item.itemId),
    items,
  };
}

export function createProductionReadinessOutputPaths({ outputPath } = {}) {
  if (outputPath) {
    return [resolveProjectPath(outputPath)];
  }

  return [DEFAULT_OUTPUT_PATH, DEFAULT_CURRENT_OUTPUT_PATH].map((defaultOutputPath) => resolveProjectPath(defaultOutputPath));
}

export function createProductionReadinessGateResult(report) {
  const totalItemCount = Number.isInteger(report?.totalItemCount) ? report.totalItemCount : 0;
  const readyCount = Array.isArray(report?.readyItemIds) ? report.readyItemIds.length : 0;
  const blockedCount = Array.isArray(report?.blockedItemIds) ? report.blockedItemIds.length : Math.max(totalItemCount - readyCount, 0);
  const cleanBaseReadiness = report?.cleanBaseReadiness ?? {};
  const cleanBaseStatus = normalizeStatusCode(cleanBaseReadiness.status ?? 'missing');
  const cleanBaseNativeExecutionStatus = normalizeStatusCode(cleanBaseReadiness.nativeExecutionStatus ?? 'missing');
  const cleanBaseCandidateGateStatus = normalizeStatusCode(cleanBaseReadiness.candidateGateStatus ?? 'missing');
  const blockers = [];

  if (totalItemCount <= 0) {
    blockers.push('production-readiness-empty');
  }

  if (readyCount !== totalItemCount || blockedCount > 0) {
    blockers.push('not-all-items-ready');
  }

  if (cleanBaseStatus !== READY_STATUS) {
    blockers.push('clean-base-readiness-not-ready');
  }

  if (cleanBaseNativeExecutionStatus !== CLEAN_BASE_NATIVE_COMPLETED_STATUS) {
    blockers.push('clean-base-native-edit-not-completed');
  }

  if (cleanBaseCandidateGateStatus !== PASS_STATUS) {
    blockers.push(CLEAN_BASE_CANDIDATE_GATE_NOT_PASSED_BLOCKER);
  }

  return {
    status: blockers.length === 0 ? STRICT_GATE_PASS_STATUS : STRICT_GATE_FAIL_STATUS,
    exitCode: blockers.length === 0 ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE,
    totalItemCount,
    readyCount,
    blockedCount,
    cleanBaseStatus,
    cleanBaseNativeExecutionStatus,
    cleanBaseCandidateGateStatus,
    blockers,
  };
}

export function validateProductionReadinessItem({
  manifestItem,
  fitItem,
  visualReviewItem,
  productionFiles,
  imagegenCandidateReviews = [],
  sourcePixelExtractionBatches = [],
  photoshopDecisionRecord = null,
  baseNeutralityAudit = null,
  cleanBaseReadiness = createReadyCleanBaseReadinessState(),
}) {
  const blockers = [];
  const itemId = manifestItem.id;
  const slot = manifestItem.slot;
  const normalizedCleanBaseReadiness = normalizeCleanBaseReadinessState(cleanBaseReadiness);
  const currentManifestState = {
    sourceMode: manifestItem.sourceMode,
    approvalStatus: manifestItem.approvalStatus,
    approvedForMixAndMatch: manifestItem.approvedForMixAndMatch,
    approvedForLockedOutfit: manifestItem.approvedForLockedOutfit === true,
    sourceMatchedSetId: manifestItem.sourceMatchedSetId,
  };
  const sourcePixelExtraction = createSourcePixelExtractionReadinessState({
    itemId,
    slot,
    sourcePixelExtractionBatches,
  });
  const baseNeutrality = createBaseNeutralityReadinessState({
    baseNeutralityAudit,
    itemId,
    slot,
  });

  if (!fitItem) {
    blockers.push('fit-summary-missing');
  } else if (fitItem.status !== PASS_STATUS) {
    blockers.push(`fit-status-${fitItem.status}`);
  } else if (fitItem.checkedPoseCount !== REQUIRED_POSES.length) {
    blockers.push('fit-four-pose-incomplete');
  }

  const lockedOutfitSourceMatchedEvidence = createLockedOutfitSourceMatchedEvidenceState({
    manifestItem,
    sourcePixelExtraction,
  });
  const effectiveVisualReviewStatus = lockedOutfitSourceMatchedEvidence.status === PASS_STATUS
    ? PASS_STATUS
    : visualReviewItem?.status;
  const effectiveVisualReviewItem = effectiveVisualReviewStatus
    ? {
        ...(visualReviewItem ?? {}),
        status: effectiveVisualReviewStatus,
      }
    : visualReviewItem;

  if (!effectiveVisualReviewStatus) {
    blockers.push('visual-review-missing');
  } else if (effectiveVisualReviewStatus !== PASS_STATUS) {
    blockers.push(`visual-review-${effectiveVisualReviewStatus}`);
  }

  if (lockedOutfitSourceMatchedEvidence.status === BLOCKED_STATUS && lockedOutfitSourceMatchedEvidence.blocker) {
    blockers.push(lockedOutfitSourceMatchedEvidence.blocker);
  }

  blockers.push(...createPhotoshopComparisonBlockers({
    visualReviewItem,
    photoshopDecisionRecord,
  }));
  blockers.push(...normalizedCleanBaseReadiness.blockers);
  blockers.push(...createBaseNeutralityBlockers({ baseNeutrality }));

  const missingProductionPoses = REQUIRED_POSES.filter((pose) => !productionFiles[pose]);
  if (missingProductionPoses.length > 0) {
    blockers.push(`production-png-missing:${missingProductionPoses.join(',')}`);
  }

  if (!isManifestProductionApproved(manifestItem)) {
    blockers.push(MANIFEST_NOT_PRODUCTION_APPROVED_BLOCKER);
  }

  if (!isSourcePixelExtractionReadinessProductionCopyApproved(sourcePixelExtraction)) {
    blockers.push(...createImagegenCandidateReviewBlockers({
      itemId,
      slot,
      imagegenCandidateReviews,
      requireCompleteReviews:
        fitItem?.status === PASS_STATUS &&
        visualReviewItem?.status === PASS_STATUS &&
        !hasBlockerPrefix(blockers, 'photoshop-comparison-') &&
        sourcePixelExtraction.status === 'missing',
    }));
  }
  blockers.push(...createSourcePixelExtractionBatchBlockers({
    requireProductionCopyApproved: hasNoBlockersExceptManifestApproval(blockers),
    sourcePixelExtraction,
  }));

  const readyForProductionApproval = blockers.length === 0;

  return {
    itemId,
    slot,
    status: readyForProductionApproval ? READY_STATUS : BLOCKED_STATUS,
    readyForProductionApproval,
    nextState: resolveNextState({ blockers, fitItem, visualReviewItem: effectiveVisualReviewItem, productionFiles }),
    blockers,
    currentManifestState,
    fitGateStatus: resolveReportedFitStatus({ fitItem, visualReviewItem: effectiveVisualReviewItem }),
    pixelFitGateStatus: fitItem?.status ?? 'missing',
    fitStatus: resolveReportedFitStatus({ fitItem, visualReviewItem: effectiveVisualReviewItem }),
    visualReviewStatus: effectiveVisualReviewStatus ?? 'missing',
    photoshopComparisonStatus: resolvePhotoshopComparisonStatus({ visualReviewItem, blockers }),
    cleanBaseReadiness: normalizedCleanBaseReadiness,
    baseNeutrality,
    sourcePixelExtraction,
    lockedOutfitSourceMatchedEvidence,
    productionFiles,
  };
}

export async function createPhotoshopDecisionRecordsByItemId({ visualReview, projectRoot = PROJECT_ROOT }) {
  const photoshopDecisionRecordsByItemId = {};

  for (const visualReviewItem of visualReview.items ?? []) {
    const decisionPath = visualReviewItem?.evidence?.photoshopDecisionPath;
    if (typeof decisionPath !== 'string' || decisionPath.trim().length === 0) {
      continue;
    }

    photoshopDecisionRecordsByItemId[visualReviewItem.itemId] = await createPhotoshopDecisionRecord({
      decisionPath,
      projectRoot,
    });
  }

  return photoshopDecisionRecordsByItemId;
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

  if (
    hasBlockerPrefix(blockers, 'imagegen-candidate-failed-hard-gate:')
    || hasBlockerPrefix(blockers, SEMANTIC_REJECTED_BLOCKER_PREFIX)
    || hasBlockerPrefix(blockers, SOURCE_PIXEL_MISMATCH_BLOCKER_PREFIX)
    || hasBlockerPrefix(blockers, SOURCE_EDIT_SEMANTIC_BLOCKER_PREFIX)
    || hasBlockerPrefix(blockers, SOURCE_PIXEL_EXTRACTION_REJECTED_BLOCKER_PREFIX)
    || hasBlockerPrefix(blockers, SOURCE_PIXEL_EXTRACTION_SOURCE_ANCHOR_MISSING_BLOCKER_PREFIX)
    || hasBlockerPrefix(blockers, BASE_NEUTRALITY_FAILED_BLOCKER_PREFIX)
    || blockers.includes(BASE_NEUTRALITY_ITEM_MISMATCH_BLOCKER)
    || blockers.includes(BASE_NEUTRALITY_SLOT_MISMATCH_BLOCKER)
  ) {
    return 'rejected-regenerate';
  }

  if (hasBlockerPrefix(blockers, CLEAN_BASE_BLOCKER_PREFIX)) {
    return 'clean-base-required';
  }

  if (
    hasBlockerPrefix(blockers, 'photoshop-comparison-decision-rejected-regenerate')
    || hasBlockerPrefix(blockers, 'photoshop-comparison-fit-')
    || hasBlockerPrefix(blockers, 'photoshop-comparison-blocking-findings:')
  ) {
    return 'rejected-regenerate';
  }

  if (!visualReviewItem || visualReviewItem.status !== PASS_STATUS) {
    return 'visually-reviewed-required';
  }

  if (hasBlockerPrefix(blockers, 'photoshop-comparison-')) {
    return 'photoshop-comparison-required';
  }

  if (hasBlockerPrefix(blockers, 'imagegen-candidate-production-copy-blocked:')) {
    return 'visually-reviewed-required';
  }

  if (
    blockers.includes(SOURCE_PIXEL_EXTRACTION_APPROVED_MISSING_BLOCKER) ||
    hasBlockerPrefix(blockers, SOURCE_PIXEL_EXTRACTION_ANCHOR_COVERAGE_GATE_MISSING_BLOCKER_PREFIX) ||
    hasBlockerPrefix(blockers, SOURCE_PIXEL_EXTRACTION_NOT_APPROVED_BLOCKER_PREFIX)
  ) {
    return 'source-pixel-extraction-required';
  }

  if (REQUIRED_POSES.some((pose) => !productionFiles[pose])) {
    return 'production-copy-required';
  }

  if (blockers.includes(MANIFEST_NOT_PRODUCTION_APPROVED_BLOCKER)) {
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

function createImagegenCandidateReviewBlockers({
  itemId,
  slot,
  imagegenCandidateReviews,
  requireCompleteReviews = false,
}) {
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

    if (hasSemanticRejection(candidateReview)) {
      blockers.push(`${SEMANTIC_REJECTED_BLOCKER_PREFIX}${pose}`);
      for (const semanticErrorCode of normalizeSemanticErrorCodes(candidateReview.semanticErrorCodes)) {
        blockers.push(`${SEMANTIC_REJECTED_BLOCKER_PREFIX}${pose}:${semanticErrorCode}`);
      }
    }

    if (Array.isArray(candidateReview.errorCodes) && candidateReview.errorCodes.includes('source-pixel-mismatch')) {
      blockers.push(`${SOURCE_PIXEL_MISMATCH_BLOCKER_PREFIX}${pose}`);
    }

    for (const errorCode of candidateReview.errorCodes ?? []) {
      if (SOURCE_EDIT_SEMANTIC_ERROR_CODES.has(errorCode)) {
        blockers.push(`${SOURCE_EDIT_SEMANTIC_BLOCKER_PREFIX}${pose}:${errorCode}`);
      }
    }

    if (candidateReview.sourcePixelMatchRequired !== true || !candidateReview.sourcePixelMatch) {
      blockers.push(`${SOURCE_PIXEL_PROOF_MISSING_BLOCKER_PREFIX}${pose}`);
    } else if (candidateReview.sourcePixelMatch.status !== PASS_STATUS) {
      blockers.push(`${SOURCE_PIXEL_MISMATCH_BLOCKER_PREFIX}${pose}`);
    }

    if (candidateReview.productionCopyAllowed !== true) {
      blockers.push(`imagegen-candidate-production-copy-blocked:${pose}`);
    }
  }

  if (requireCompleteReviews) {
    for (const pose of REQUIRED_POSES) {
      if (!latestReviewsByPose.has(pose)) {
        blockers.push(`imagegen-candidate-production-allowed-missing:${pose}`);
      }
    }
  }

  return blockers;
}

function createSourcePixelExtractionBatchBlockers({
  requireProductionCopyApproved = false,
  sourcePixelExtraction,
}) {
  if (sourcePixelExtraction.status === 'missing') {
    return requireProductionCopyApproved ? [SOURCE_PIXEL_EXTRACTION_APPROVED_MISSING_BLOCKER] : [];
  }

  if (sourcePixelExtraction.status === REJECTED_REGENERATE_STATUS) {
    return [`${SOURCE_PIXEL_EXTRACTION_REJECTED_BLOCKER_PREFIX}${sourcePixelExtraction.batchId}`];
  }

  if (sourcePixelExtraction.sourcePixelAnchorCoverageGateStatus === FAIL_STATUS) {
    return [`${SOURCE_PIXEL_EXTRACTION_SOURCE_ANCHOR_MISSING_BLOCKER_PREFIX}${sourcePixelExtraction.batchId}`];
  }

  if (sourcePixelExtraction.sourcePixelAnchorCoverageGateStatus === 'missing') {
    return [`${SOURCE_PIXEL_EXTRACTION_ANCHOR_COVERAGE_GATE_MISSING_BLOCKER_PREFIX}${sourcePixelExtraction.batchId}`];
  }

  if (requireProductionCopyApproved && sourcePixelExtraction.productionCopyApproved !== true) {
    return [`${SOURCE_PIXEL_EXTRACTION_NOT_APPROVED_BLOCKER_PREFIX}${sourcePixelExtraction.batchId}`];
  }

  return [];
}

function createBaseNeutralityBlockers({ baseNeutrality }) {
  if (baseNeutrality.auditStatus === 'missing') {
    return [];
  }

  const blockers = [];

  if (baseNeutrality.auditItemIdMatches === false) {
    blockers.push(BASE_NEUTRALITY_ITEM_MISMATCH_BLOCKER);
  }

  if (baseNeutrality.auditSlotMatches === false) {
    blockers.push(BASE_NEUTRALITY_SLOT_MISMATCH_BLOCKER);
  }

  if (baseNeutrality.auditStatus === FAIL_STATUS || baseNeutrality.productionApprovalAllowed === false) {
    const failedPoseSuffix = baseNeutrality.failedPoseIds.length > 0
      ? baseNeutrality.failedPoseIds.join(',')
      : 'unknown';
    blockers.push(`${BASE_NEUTRALITY_FAILED_BLOCKER_PREFIX}${failedPoseSuffix}`);
  }

  return blockers;
}

function createCleanBaseReadinessState({ cleanBaseNativeExecution, cleanBaseCandidateGate }) {
  const nativeExecutionStatus = normalizeStatusCode(cleanBaseNativeExecution?.status ?? 'missing');
  const candidateGateStatus = normalizeStatusCode(cleanBaseCandidateGate?.status ?? 'missing');
  const blockers = [];

  if (nativeExecutionStatus !== 'completed') {
    blockers.push(CLEAN_BASE_NATIVE_EDIT_NOT_VALIDATED_BLOCKER);
  }

  if (candidateGateStatus !== PASS_STATUS) {
    blockers.push(CLEAN_BASE_CANDIDATE_GATE_NOT_PASSED_BLOCKER);
  }

  return {
    status: blockers.length === 0 ? READY_STATUS : BLOCKED_STATUS,
    nativeExecutionStatus,
    candidateGateStatus,
    dryRun: cleanBaseNativeExecution?.dryRun === true,
    taskCount: Number.isInteger(cleanBaseNativeExecution?.taskCount) ? cleanBaseNativeExecution.taskCount : 0,
    failedPoseCount: Number.isInteger(cleanBaseCandidateGate?.failedPoseCount)
      ? cleanBaseCandidateGate.failedPoseCount
      : 0,
    blockers,
  };
}

function createReadyCleanBaseReadinessState() {
  return {
    status: READY_STATUS,
    nativeExecutionStatus: 'not-required',
    candidateGateStatus: 'not-required',
    dryRun: false,
    taskCount: 0,
    failedPoseCount: 0,
    blockers: [],
  };
}

function normalizeCleanBaseReadinessState(cleanBaseReadiness) {
  if (!cleanBaseReadiness || typeof cleanBaseReadiness !== 'object') {
    return createReadyCleanBaseReadinessState();
  }

  const blockers = Array.isArray(cleanBaseReadiness.blockers)
    ? cleanBaseReadiness.blockers.filter((blocker) => typeof blocker === 'string' && blocker.trim().length > 0)
    : [];

  return {
    ...cleanBaseReadiness,
    status: blockers.length > 0 ? BLOCKED_STATUS : normalizeStatusCode(cleanBaseReadiness.status ?? READY_STATUS),
    blockers,
  };
}

function createBaseNeutralityReadinessState({ baseNeutralityAudit, itemId, slot }) {
  if (!baseNeutralityAudit) {
    return {
      auditStatus: 'missing',
      productionApprovalAllowed: false,
      failedPoseIds: [],
    };
  }

  return {
    auditStatus: normalizeStatusCode(baseNeutralityAudit.status ?? 'missing'),
    productionApprovalAllowed: baseNeutralityAudit.productionApprovalAllowed === true,
    failedPoseIds: normalizePoseIds(baseNeutralityAudit.failedPoseIds),
    auditItemId: baseNeutralityAudit.itemId,
    auditSlot: baseNeutralityAudit.slot,
    auditItemIdMatches: baseNeutralityAudit.itemId === itemId,
    auditSlotMatches: baseNeutralityAudit.slot === slot,
  };
}

function createSourcePixelExtractionReadinessState({
  itemId,
  slot,
  sourcePixelExtractionBatches,
}) {
  const latestBatch = createLatestSourcePixelExtractionBatch({
    itemId,
    slot,
    sourcePixelExtractionBatches,
  });

  if (!latestBatch) {
    return {
      status: 'missing',
      productionCopyAllowed: false,
      productionCopyApproved: false,
    };
  }

  return {
    batchId: latestBatch.batchId,
    ...(latestBatch.sourceMatchedSetId ? { sourceMatchedSetId: latestBatch.sourceMatchedSetId } : {}),
    ...(latestBatch.sourcePixelFullsplitSummaryPath
      ? { sourcePixelFullsplitSummaryPath: latestBatch.sourcePixelFullsplitSummaryPath }
      : {}),
    ...(latestBatch.photoshopSourcePixelValidation
      ? { photoshopSourcePixelValidationStatus: latestBatch.photoshopSourcePixelValidation.status ?? 'missing' }
      : {}),
    fitStatus: latestBatch.fitResult?.status ?? 'missing',
    productionCopyAllowed: latestBatch.productionCopyAllowed === true,
    productionCopyApproved: isSourcePixelExtractionBatchProductionCopyApproved(latestBatch),
    reviewDecisionStatus: latestBatch.reviewGate?.decision?.status ?? 'missing',
    reviewProductionCopyAllowed: latestBatch.reviewGate?.productionCopyAllowed === true,
    reviewStatus: latestBatch.reviewGate?.status ?? 'missing',
    semanticStatus: latestBatch.semanticGate?.status ?? 'missing',
    sourcePixelAnchorCoverageGateStatus: latestBatch.sourcePixelAnchorCoverageGate?.status ?? 'missing',
    sourcePixelDeletionGateStatus: latestBatch.sourcePixelDeletionGate?.status ?? 'missing',
    status: latestBatch.status ?? 'missing',
  };
}

function createLockedOutfitSourceMatchedEvidenceState({
  manifestItem,
  sourcePixelExtraction,
}) {
  if (manifestItem.approvedForLockedOutfit !== true) {
    return {
      status: 'not-required',
    };
  }

  if (!isNonEmptyString(manifestItem.sourceMatchedSetId)) {
    return {
      status: BLOCKED_STATUS,
      blocker: 'locked-outfit-source-matched-set-missing',
    };
  }

  if (sourcePixelExtraction.sourceMatchedSetId !== manifestItem.sourceMatchedSetId) {
    return {
      status: BLOCKED_STATUS,
      blocker: 'locked-outfit-source-matched-evidence-missing',
    };
  }

  if (!isSourcePixelExtractionReadinessProductionCopyApproved(sourcePixelExtraction)) {
    return {
      status: BLOCKED_STATUS,
      blocker: 'locked-outfit-source-matched-evidence-not-approved',
    };
  }

  if (sourcePixelExtraction.photoshopSourcePixelValidationStatus !== PASS_STATUS) {
    return {
      status: BLOCKED_STATUS,
      blocker: 'locked-outfit-photoshop-source-pixel-validation-missing',
    };
  }

  return {
    status: PASS_STATUS,
    sourceMatchedSetId: sourcePixelExtraction.sourceMatchedSetId,
    sourcePixelFullsplitSummaryPath: sourcePixelExtraction.sourcePixelFullsplitSummaryPath,
    photoshopSourcePixelValidationStatus: sourcePixelExtraction.photoshopSourcePixelValidationStatus,
  };
}

function hasNoBlockersExceptManifestApproval(blockers) {
  return blockers.every((blocker) => blocker === MANIFEST_NOT_PRODUCTION_APPROVED_BLOCKER);
}

function isSourcePixelExtractionBatchProductionCopyApproved(batch) {
  return (
    batch.status === PASS_STATUS &&
    batch.productionCopyAllowed === true &&
    batch.fitResult?.status === PASS_STATUS &&
    batch.semanticGate?.status === PASS_STATUS &&
    batch.sourcePixelAnchorCoverageGate?.status === PASS_STATUS &&
    batch.sourcePixelDeletionGate?.status === PASS_STATUS &&
    batch.reviewGate?.status === PASS_STATUS &&
    batch.reviewGate?.productionCopyAllowed === true &&
    batch.reviewGate?.decision?.status === APPROVED_FOR_PRODUCTION_COPY_STATUS
  );
}

function isSourcePixelExtractionReadinessProductionCopyApproved(sourcePixelExtraction) {
  return (
    sourcePixelExtraction.status === PASS_STATUS &&
    sourcePixelExtraction.productionCopyApproved === true
  );
}

function hasSemanticRejection(candidateReview) {
  return typeof candidateReview.semanticRejectionPath === 'string'
    && candidateReview.semanticRejectionPath.trim().length > 0;
}

function normalizeSemanticErrorCodes(rawSemanticErrorCodes) {
  if (!Array.isArray(rawSemanticErrorCodes)) {
    return [];
  }

  return rawSemanticErrorCodes
    .filter((semanticErrorCode) => typeof semanticErrorCode === 'string')
    .map((semanticErrorCode) => semanticErrorCode.trim().toLowerCase().replace(/[^a-z0-9-]+/gu, '-').replace(/^-|-$/gu, ''))
    .filter((semanticErrorCode) => semanticErrorCode.length > 0);
}

function normalizePoseIds(rawPoseIds) {
  if (!Array.isArray(rawPoseIds)) {
    return [];
  }

  return rawPoseIds
    .filter((poseId) => typeof poseId === 'string')
    .map((poseId) => poseId.trim())
    .filter((poseId) => poseId.length > 0);
}

function createPhotoshopComparisonBlockers({ visualReviewItem, photoshopDecisionRecord }) {
  if (visualReviewItem?.status !== PASS_STATUS) {
    return [];
  }

  if (hasSourcePixelVisualReviewEvidence(visualReviewItem)) {
    return hasSourcePixelPhotoshopValidationEvidence(visualReviewItem)
      ? []
      : ['photoshop-comparison-source-pixel-validation-missing'];
  }

  const blockers = [];
  const photoshopDecisionPath = visualReviewItem?.evidence?.photoshopDecisionPath;

  if (typeof photoshopDecisionPath !== 'string' || photoshopDecisionPath.trim().length === 0) {
    blockers.push('photoshop-comparison-decision-missing');
    return blockers;
  }

  if (!photoshopDecisionRecord) {
    blockers.push('photoshop-comparison-decision-record-missing');
    return blockers;
  }

  if (photoshopDecisionRecord.status !== PASS_STATUS) {
    blockers.push(`photoshop-comparison-${photoshopDecisionRecord.status}`);
    return blockers;
  }

  const decision = photoshopDecisionRecord.decision;
  const decisionStatus = normalizeStatusCode(decision?.decision ?? 'missing');
  const fitGateStatus = normalizeStatusCode(decision?.fitGateStatus ?? 'missing');

  if (decisionStatus !== PASS_STATUS) {
    blockers.push(`photoshop-comparison-decision-${decisionStatus}`);
  }

  if (fitGateStatus !== PASS_STATUS) {
    blockers.push(`photoshop-comparison-fit-${fitGateStatus}`);
  }

  const blockingFindingCount = Array.isArray(decision?.blockingFindings)
    ? decision.blockingFindings.length
    : 0;
  if (blockingFindingCount > 0) {
    blockers.push(`photoshop-comparison-blocking-findings:${blockingFindingCount}`);
  }

  if (photoshopDecisionRecord.missingReviewEvidencePoses.length > 0) {
    blockers.push(`photoshop-comparison-overlay-missing:${photoshopDecisionRecord.missingReviewEvidencePoses.join(',')}`);
  }

  if (photoshopDecisionRecord.invalidReviewEvidencePoses.length > 0) {
    blockers.push(`photoshop-comparison-overlay-path-invalid:${photoshopDecisionRecord.invalidReviewEvidencePoses.join(',')}`);
  }

  if (photoshopDecisionRecord.processedLayerDirectoryStatus === 'outside-workbench') {
    blockers.push('photoshop-comparison-processed-layer-directory-outside-workbench');
  } else if (photoshopDecisionRecord.processedLayerDirectoryStatus === 'runtime-public') {
    blockers.push('photoshop-comparison-processed-layer-directory-runtime-public');
  }

  return blockers;
}

async function createPhotoshopDecisionRecord({ decisionPath, projectRoot }) {
  const resolvedDecisionPath = tryResolveProjectPath(decisionPath, projectRoot);
  const photoshopWorkbenchRoot = resolvePhotoshopWorkbenchRoot(projectRoot);

  if (!resolvedDecisionPath || !isPathInsideDirectory(resolvedDecisionPath, photoshopWorkbenchRoot)) {
    return {
      status: 'decision-path-outside-workbench',
      decisionPath,
    };
  }

  const decision = await loadJsonFileIfExists(resolvedDecisionPath, null);
  if (!decision) {
    return {
      status: 'decision-record-missing',
      decisionPath: normalizeProjectRelativePath(resolvedDecisionPath),
    };
  }

  return {
    status: PASS_STATUS,
    decisionPath: normalizeProjectRelativePath(resolvedDecisionPath),
    decision,
    missingReviewEvidencePoses: await findMissingReviewEvidencePoses({ decision, projectRoot }),
    invalidReviewEvidencePoses: findInvalidReviewEvidencePoses({ decision, projectRoot }),
    processedLayerDirectoryStatus: resolveProcessedLayerDirectoryStatus({ decision, projectRoot }),
  };
}

async function findMissingReviewEvidencePoses({ decision, projectRoot }) {
  const missingReviewEvidencePoses = [];
  const photoshopWorkbenchRoot = resolvePhotoshopWorkbenchRoot(projectRoot);

  for (const pose of REQUIRED_POSES) {
    const reviewEvidencePath = decision?.reviewEvidence?.[pose];
    const resolvedReviewEvidencePath = tryResolveProjectPath(reviewEvidencePath, projectRoot);

    if (
      typeof reviewEvidencePath !== 'string'
      || reviewEvidencePath.trim().length === 0
      || !resolvedReviewEvidencePath
      || !isPathInsideDirectory(resolvedReviewEvidencePath, photoshopWorkbenchRoot)
      || path.extname(resolvedReviewEvidencePath).toLowerCase() !== '.png'
      || !(await fileExists(resolvedReviewEvidencePath))
    ) {
      missingReviewEvidencePoses.push(pose);
    }
  }

  return missingReviewEvidencePoses;
}

function findInvalidReviewEvidencePoses({ decision, projectRoot }) {
  const invalidReviewEvidencePoses = [];
  const photoshopWorkbenchRoot = resolvePhotoshopWorkbenchRoot(projectRoot);

  for (const pose of REQUIRED_POSES) {
    const reviewEvidencePath = decision?.reviewEvidence?.[pose];
    if (typeof reviewEvidencePath !== 'string' || reviewEvidencePath.trim().length === 0) {
      continue;
    }

    const resolvedReviewEvidencePath = tryResolveProjectPath(reviewEvidencePath, projectRoot);
    if (
      !resolvedReviewEvidencePath
      || !isPathInsideDirectory(resolvedReviewEvidencePath, photoshopWorkbenchRoot)
      || path.extname(resolvedReviewEvidencePath).toLowerCase() !== '.png'
    ) {
      invalidReviewEvidencePoses.push(pose);
    }
  }

  return invalidReviewEvidencePoses;
}

function resolveProcessedLayerDirectoryStatus({ decision, projectRoot }) {
  if (typeof decision?.processedLayerDirectory !== 'string' || decision.processedLayerDirectory.trim().length === 0) {
    return 'not-provided';
  }

  const resolvedProcessedLayerDirectory = tryResolveProjectPath(decision.processedLayerDirectory, projectRoot);
  const photoshopWorkbenchRoot = resolvePhotoshopWorkbenchRoot(projectRoot);
  if (!resolvedProcessedLayerDirectory || !isPathInsideDirectory(resolvedProcessedLayerDirectory, photoshopWorkbenchRoot)) {
    return 'outside-workbench';
  }

  if (isPathInsideDirectory(resolvedProcessedLayerDirectory, path.join(projectRoot, 'apps', 'web', 'public'))) {
    return 'runtime-public';
  }

  return PASS_STATUS;
}

function resolvePhotoshopComparisonStatus({ visualReviewItem, blockers }) {
  if (visualReviewItem?.status !== PASS_STATUS) {
    return 'not-required';
  }

  if (hasSourcePixelVisualReviewEvidence(visualReviewItem) && hasSourcePixelPhotoshopValidationEvidence(visualReviewItem)) {
    return 'not-required';
  }

  return hasBlockerPrefix(blockers, 'photoshop-comparison-') ? 'missing-or-failed' : PASS_STATUS;
}

function hasSourcePixelVisualReviewEvidence(visualReviewItem) {
  const evidence = visualReviewItem?.evidence;

  return (
    isNonEmptyString(evidence?.sourcePixelBatchPath) &&
    isNonEmptyString(evidence?.sourcePixelReviewPath) &&
    isNonEmptyString(evidence?.fitResultPath)
  );
}

function hasSourcePixelPhotoshopValidationEvidence(visualReviewItem) {
  return isNonEmptyString(visualReviewItem?.evidence?.photoshopSourcePixelValidationPath);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function createLatestSourcePixelExtractionBatch({
  itemId,
  slot,
  sourcePixelExtractionBatches,
}) {
  let latestBatch = null;

  for (const batch of sourcePixelExtractionBatches ?? []) {
    if (!batch || batch.itemId !== itemId || batch.slot !== slot || typeof batch.batchId !== 'string') {
      continue;
    }

    if (!latestBatch || compareSourcePixelExtractionBatchFreshness(latestBatch, batch) < 0) {
      latestBatch = batch;
    }
  }

  return latestBatch;
}

function compareSourcePixelExtractionBatchFreshness(leftBatch, rightBatch) {
  const generatedAtComparison = String(leftBatch.generatedAt ?? '').localeCompare(String(rightBatch.generatedAt ?? ''));

  if (generatedAtComparison !== 0) {
    return generatedAtComparison;
  }

  return String(leftBatch.batchId ?? '').localeCompare(String(rightBatch.batchId ?? ''));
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

async function discoverSourcePixelExtractionBatches({
  sourcePixelExtractionDirectory = DEFAULT_SOURCE_PIXEL_EXTRACTION_DIRECTORY,
} = {}) {
  const batches = [];

  if (!(await fileExists(sourcePixelExtractionDirectory))) {
    return batches;
  }

  const directoriesToScan = [sourcePixelExtractionDirectory];

  while (directoriesToScan.length > 0) {
    const currentDirectory = directoriesToScan.pop();
    const directoryEntries = await readdir(currentDirectory, { withFileTypes: true });

    for (const directoryEntry of directoryEntries) {
      const entryPath = path.join(currentDirectory, directoryEntry.name);

      if (directoryEntry.isDirectory()) {
        directoriesToScan.push(entryPath);
        continue;
      }

      if (!directoryEntry.isFile()) {
        continue;
      }

      if (directoryEntry.name === SOURCE_PIXEL_EXTRACTION_BATCH_FILE_NAME) {
        const batch = await loadJsonFileIfExists(entryPath, null);
        if (batch) {
          batches.push(batch);
        }
        continue;
      }

      if (directoryEntry.name.endsWith(SOURCE_PIXEL_FULLSPLIT_SUMMARY_FILE_SUFFIX)) {
        const fullsplitSummary = await loadJsonFileIfExists(entryPath, null);
        if (fullsplitSummary) {
          batches.push(...await createSourcePixelExtractionBatchesFromFullsplitSummary({
            fullsplitSummary,
            summaryPath: entryPath,
          }));
        }
      }
    }
  }

  return batches;
}

async function createSourcePixelExtractionBatchesFromFullsplitSummary({
  fullsplitSummary,
  summaryPath,
}) {
  if (
    !fullsplitSummary ||
    typeof fullsplitSummary.batchId !== 'string' ||
    !fullsplitSummary.slots ||
    typeof fullsplitSummary.slots !== 'object'
  ) {
    return [];
  }

  const batches = [];
  for (const slotSummary of Object.values(fullsplitSummary.slots)) {
    const productionCopyApproved = await isFullsplitSlotProductionCopyApproved(slotSummary);
    if (!productionCopyApproved) {
      continue;
    }

    const photoshopValidation = await loadFullsplitPhotoshopValidation(slotSummary);
    batches.push({
      batchId: `${fullsplitSummary.batchId}:${slotSummary.itemId}`,
      sourceMatchedSetId: fullsplitSummary.batchId,
      sourcePixelFullsplitSummaryPath: normalizeProjectRelativePath(summaryPath),
      generatedAt: fullsplitSummary.generatedAt,
      itemId: slotSummary.itemId,
      slot: slotSummary.slot,
      status: PASS_STATUS,
      productionCopyAllowed: true,
      photoshopSourcePixelValidation: photoshopValidation,
      fitResult: {
        status: PASS_STATUS,
      },
      semanticGate: {
        status: PASS_STATUS,
      },
      sourcePixelAnchorCoverageGate: {
        status: PASS_STATUS,
      },
      sourcePixelDeletionGate: {
        status: PASS_STATUS,
      },
      reviewGate: {
        status: PASS_STATUS,
        productionCopyAllowed: true,
        decision: {
          status: APPROVED_FOR_PRODUCTION_COPY_STATUS,
        },
      },
    });
  }

  return batches;
}

async function isFullsplitSlotProductionCopyApproved(slotSummary) {
  if (
    !slotSummary ||
    slotSummary.sourcePixelPreserving !== true ||
    !slotSummary.reports ||
    typeof slotSummary.reports !== 'object'
  ) {
    return false;
  }

  for (const pose of REQUIRED_POSES) {
    const reportPath = slotSummary.reports[pose];
    if (!isNonEmptyString(reportPath)) {
      return false;
    }
    const report = await loadJsonFileIfExists(resolveProjectPath(reportPath), null);

    if (!isFullsplitPoseReportProductionCopyApproved(report, slotSummary, pose)) {
      return false;
    }
  }

  const photoshopValidation = await loadFullsplitPhotoshopValidation(slotSummary);
  return photoshopValidation.status === PASS_STATUS;
}

function isFullsplitPoseReportProductionCopyApproved(report, slotSummary, pose) {
  return (
    report?.itemId === slotSummary.itemId &&
    report?.slot === slotSummary.slot &&
    report?.pose === pose &&
    report?.canvas?.canonical === true &&
    report?.visibleAlphaPixels > 0 &&
    report?.sourcePixelPreserving === true &&
    report?.repaintAllowed === false &&
    report?.resizeAllowed === false &&
    report?.coordinateShiftAllowed === false &&
    report?.productionCopyAllowed === true
  );
}

async function loadFullsplitPhotoshopValidation(slotSummary) {
  if (!isNonEmptyString(slotSummary?.outputDirectory)) {
    return {
      status: 'missing',
    };
  }

  const workbenchDirectoryName = path.basename(slotSummary.outputDirectory);
  const validationPath = path.join(
    PROJECT_ROOT,
    PHOTOSHOP_SOURCE_PIXEL_WORKBENCH_RELATIVE_DIRECTORY,
    workbenchDirectoryName,
    'photoshop-source-pixel-workbench-validation.json',
  );
  const validation = await loadJsonFileIfExists(validationPath, null);

  if (
    validation?.status !== PASS_STATUS ||
    validation?.taskCount !== REQUIRED_POSES.length ||
    (Array.isArray(validation?.errors) && validation.errors.length > 0)
  ) {
    return {
      status: 'missing-or-failed',
      path: normalizeProjectRelativePath(validationPath),
    };
  }

  return {
    status: PASS_STATUS,
    path: normalizeProjectRelativePath(validationPath),
  };
}

export async function discoverBaseNeutralityAuditsByItemId({
  auditDirectory = DEFAULT_BASE_NEUTRALITY_AUDIT_DIRECTORY,
} = {}) {
  const auditsByItemId = {};

  if (!(await fileExists(auditDirectory))) {
    return auditsByItemId;
  }

  const directoryEntries = await readdir(auditDirectory, { withFileTypes: true });

  for (const directoryEntry of directoryEntries) {
    if (
      !directoryEntry.isFile()
      || !directoryEntry.name.startsWith(BASE_NEUTRALITY_AUDIT_FILE_PREFIX)
      || !directoryEntry.name.endsWith(BASE_NEUTRALITY_AUDIT_FILE_SUFFIX)
    ) {
      continue;
    }

    const auditPath = path.join(auditDirectory, directoryEntry.name);
    const audit = await loadJsonFileIfExists(auditPath, null);
    if (!audit || typeof audit.itemId !== 'string' || audit.itemId.trim().length === 0) {
      continue;
    }

    const currentAudit = auditsByItemId[audit.itemId];
    if (!currentAudit || String(currentAudit.generatedAt ?? '').localeCompare(String(audit.generatedAt ?? '')) < 0) {
      auditsByItemId[audit.itemId] = audit;
    }
  }

  return auditsByItemId;
}

function normalizeStatusCode(value) {
  return String(value).trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'missing';
}

function resolvePhotoshopWorkbenchRoot(projectRoot = PROJECT_ROOT) {
  return path.join(projectRoot, 'docs', 'superpowers', 'audits', 'photoshop-fit-workbench');
}

function hasBlockerPrefix(blockers, blockerPrefix) {
  return blockers.some((blocker) => blocker.startsWith(blockerPrefix));
}

function isManifestProductionApproved(manifestItem) {
  return (
    manifestItem.sourceMode === PRODUCTION_SOURCE_MODE &&
    manifestItem.approvalStatus === APPROVED_STATUS &&
    (manifestItem.approvedForMixAndMatch === true || manifestItem.approvedForLockedOutfit === true)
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
  const photoshopDecisionRecordsByItemId = await createPhotoshopDecisionRecordsByItemId({ visualReview });
  const productionFilesByItemId = await discoverProductionFilesByItemId({ manifest });
  const sourcePixelExtractionBatches = await discoverSourcePixelExtractionBatches();
  const baseNeutralityAuditsByItemId = await discoverBaseNeutralityAuditsByItemId({
    auditDirectory: resolveProjectPath(cliOptions.baseNeutralityAuditDirectory ?? DEFAULT_BASE_NEUTRALITY_AUDIT_DIRECTORY),
  });
  const cleanBaseNativeExecution = await loadJsonFileIfExists(
    resolveProjectPath(cliOptions.cleanBaseNativeExecutionPath ?? DEFAULT_CLEAN_BASE_NATIVE_EXECUTION_PATH),
    null,
  );
  const cleanBaseCandidateGate = await loadJsonFileIfExists(
    resolveProjectPath(cliOptions.cleanBaseCandidateGatePath ?? DEFAULT_CLEAN_BASE_CANDIDATE_GATE_PATH),
    null,
  );
  const report = createCompanionProductionReadinessReport({
    manifest,
    fitSummary,
    visualReview,
    imagegenCandidateReviewSummary,
    sourcePixelExtractionBatches,
    photoshopDecisionRecordsByItemId,
    productionFilesByItemId,
    baseNeutralityAuditsByItemId,
    cleanBaseNativeExecution,
    cleanBaseCandidateGate,
  });
  const outputPaths = createProductionReadinessOutputPaths({ outputPath: cliOptions.outputPath });

  for (const outputPath of outputPaths) {
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
  const productionReadinessGateResult = cliOptions.requireAllReady
    ? createProductionReadinessGateResult(report)
    : null;
  console.log(JSON.stringify({
    totalItemCount: report.totalItemCount,
    readyCount: report.readyItemIds.length,
    blockedCount: report.blockedItemIds.length,
    cleanBaseStatus: report.cleanBaseReadiness.status,
    ...(productionReadinessGateResult
      ? {
          productionReadinessGate: productionReadinessGateResult.status,
          productionReadinessGateBlockers: productionReadinessGateResult.blockers,
        }
      : {}),
    outputPath: normalizeProjectRelativePath(outputPaths[0]),
    ...(outputPaths.length > 1
      ? { syncedOutputPaths: outputPaths.slice(1).map((outputPath) => normalizeProjectRelativePath(outputPath)) }
      : {}),
  }, null, 2));
  process.exitCode = productionReadinessGateResult?.exitCode ?? SUCCESS_EXIT_CODE;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (argumentName === '--require-all-ready') {
      cliOptions.requireAllReady = true;
      continue;
    }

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
    } else if (argumentName === '--base-neutrality-audits') {
      cliOptions.baseNeutralityAuditDirectory = argumentValue;
    } else if (argumentName === '--clean-base-native-execution') {
      cliOptions.cleanBaseNativeExecutionPath = argumentValue;
    } else if (argumentName === '--clean-base-candidate-gate') {
      cliOptions.cleanBaseCandidateGatePath = argumentValue;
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

function tryResolveProjectPath(inputPath, projectRoot = PROJECT_ROOT) {
  if (typeof inputPath !== 'string' || inputPath.trim().length === 0) {
    return null;
  }

  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(resolvedProjectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, resolvedProjectRoot)) {
    return null;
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
