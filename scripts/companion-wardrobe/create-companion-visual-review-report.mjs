import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-queue.json',
);
const DEFAULT_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review.json',
);
const PASS_STATUS = 'pass';
const PENDING_STATUS = 'pending';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const VALID_FINAL_DECISIONS = new Set([PASS_STATUS, REJECTED_REGENERATE_STATUS]);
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

export function createCompanionVisualReviewReport({ queue, evidence = { items: [] } }) {
  validateQueue(queue);
  validateEvidence(evidence);
  const evidenceItemsByItemId = new Map((evidence.items ?? []).map((evidenceItem) => [evidenceItem.itemId, evidenceItem]));
  const queueItemIds = new Set((queue.items ?? []).map((queueItem) => queueItem.itemId));
  const queueItems = queue.items.map((queueItem) => createVisualReviewReportItem({
    queue,
    queueItem,
    evidenceItem: evidenceItemsByItemId.get(queueItem.itemId),
  }));
  const evidenceOnlyItems = (evidence.items ?? [])
    .filter((evidenceItem) => !queueItemIds.has(evidenceItem.itemId))
    .map(createEvidenceOnlyVisualReviewReportItem);
  const items = [...queueItems, ...evidenceOnlyItems].sort((leftItem, rightItem) =>
    `${leftItem.itemId}`.localeCompare(`${rightItem.itemId}`),
  );

  return {
    generatedAt: new Date().toISOString(),
    sourceQueueGeneratedAt: queue.generatedAt ?? null,
    status: resolveReportStatus(items),
    totalReviewItemCount: items.length,
    passItemCount: items.filter((item) => item.status === PASS_STATUS).length,
    rejectedRegenerateItemCount: items.filter((item) => item.status === REJECTED_REGENERATE_STATUS).length,
    pendingItemCount: items.filter((item) => item.status === PENDING_STATUS).length,
    productionApprovalAllowed: false,
    items,
  };
}

function createEvidenceOnlyVisualReviewReportItem(evidenceItem) {
  const blockers = createEvidenceOnlyBlockers(evidenceItem);

  if (blockers.length > 0) {
    return {
      ...createEvidenceOnlyBaseReportItem(evidenceItem),
      status: PENDING_STATUS,
      finalDecision: evidenceItem.finalDecision ?? PENDING_STATUS,
      blockers,
      productionApprovalAllowed: false,
    };
  }

  if (evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS) {
    return {
      ...createEvidenceOnlyBaseReportItem(evidenceItem),
      status: REJECTED_REGENERATE_STATUS,
      finalDecision: evidenceItem.finalDecision,
      blockers: [...(evidenceItem.rejectionReasons ?? ['visual-review-rejected'])],
      productionApprovalAllowed: false,
    };
  }

  return {
    ...createEvidenceOnlyBaseReportItem(evidenceItem),
    status: PASS_STATUS,
    finalDecision: evidenceItem.finalDecision,
    blockers: [],
    productionApprovalAllowed: false,
  };
}

function createVisualReviewReportItem({ queue, queueItem, evidenceItem }) {
  if (!evidenceItem) {
    return createPendingItem({
      queueItem,
      blockers: ['visual-review-evidence-missing'],
    });
  }

  const blockers = createEvidenceBlockers({ queue, queueItem, evidenceItem });

  if (blockers.length > 0) {
    return createPendingItem({ queueItem, evidenceItem, blockers });
  }

  if (evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS) {
    return {
      ...createBaseReportItem({ queueItem, evidenceItem }),
      status: REJECTED_REGENERATE_STATUS,
      finalDecision: evidenceItem.finalDecision,
      blockers: [...(evidenceItem.rejectionReasons ?? ['visual-review-rejected'])],
      productionApprovalAllowed: false,
    };
  }

  return {
    ...createBaseReportItem({ queueItem, evidenceItem }),
    status: PASS_STATUS,
    finalDecision: evidenceItem.finalDecision,
    blockers: [],
    productionApprovalAllowed: false,
  };
}

function createPendingItem({ queueItem, evidenceItem = null, blockers }) {
  return {
    ...createBaseReportItem({ queueItem, evidenceItem }),
    status: PENDING_STATUS,
    finalDecision: evidenceItem?.finalDecision ?? PENDING_STATUS,
    blockers,
    productionApprovalAllowed: false,
  };
}

function createBaseReportItem({ queueItem, evidenceItem }) {
  return {
    itemId: queueItem.itemId,
    slot: queueItem.slot,
    reviewId: queueItem.reviewId,
    label: queueItem.label,
    reviewer: evidenceItem?.reviewer ?? null,
    reviewedAt: evidenceItem?.reviewedAt ?? null,
    evidence: evidenceItem
      ? {
          contactSheet: evidenceItem.contactSheet ?? null,
          browserScreenshots: evidenceItem.browserScreenshots ?? {},
          checks: evidenceItem.checks ?? {},
          notes: evidenceItem.notes ?? null,
          psLayerComparison: evidenceItem.psLayerComparison ?? null,
          photoshopDecisionPath: evidenceItem.photoshopDecisionPath ?? null,
          photoshopSourcePixelValidationPath: evidenceItem.photoshopSourcePixelValidationPath ?? null,
          sourcePixelBatchPath: evidenceItem.sourcePixelBatchPath ?? null,
          sourcePixelReviewPath: evidenceItem.sourcePixelReviewPath ?? null,
          fitResultPath: evidenceItem.fitResultPath ?? evidenceItem.sourcePixelFitPath ?? null,
        }
      : null,
  };
}

function createEvidenceOnlyBaseReportItem(evidenceItem) {
  return {
    itemId: evidenceItem.itemId,
    slot: evidenceItem.slot ?? null,
    reviewId: evidenceItem.reviewId ?? null,
    label: evidenceItem.label ?? evidenceItem.itemId,
    reviewer: evidenceItem.reviewer ?? null,
    reviewedAt: evidenceItem.reviewedAt ?? null,
    evidence: {
      contactSheet: evidenceItem.contactSheet ?? null,
      browserScreenshots: evidenceItem.browserScreenshots ?? {},
      checks: evidenceItem.checks ?? {},
      notes: evidenceItem.notes ?? null,
      psLayerComparison: evidenceItem.psLayerComparison ?? null,
      photoshopDecisionPath: evidenceItem.photoshopDecisionPath ?? null,
      photoshopSourcePixelValidationPath: evidenceItem.photoshopSourcePixelValidationPath ?? null,
      sourcePixelBatchPath: evidenceItem.sourcePixelBatchPath ?? null,
      sourcePixelReviewPath: evidenceItem.sourcePixelReviewPath ?? null,
      fitResultPath: evidenceItem.fitResultPath ?? evidenceItem.sourcePixelFitPath ?? null,
    },
  };
}

function createEvidenceBlockers({ queue, queueItem, evidenceItem }) {
  const blockers = [];

  if (!VALID_FINAL_DECISIONS.has(evidenceItem.finalDecision)) {
    blockers.push('final-decision-missing-or-invalid');
  }

  if (!isNonEmptyString(evidenceItem.reviewer)) {
    blockers.push('reviewer-missing');
  }

  if (!isNonEmptyString(evidenceItem.reviewedAt)) {
    blockers.push('reviewed-at-missing');
  }

  if (!isNonEmptyString(evidenceItem.contactSheet)) {
    blockers.push('contact-sheet-missing');
  }

  if (evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS) {
    if (!Array.isArray(evidenceItem.rejectionReasons) || evidenceItem.rejectionReasons.length === 0) {
      blockers.push('rejection-reasons-missing');
    }

    return blockers;
  }

  if (!hasPassComparisonEvidence(evidenceItem)) {
    blockers.push('photoshop-decision-missing');
  }

  const sourcePixelReviewEvidence = hasSourcePixelReviewEvidence(evidenceItem);
  if (!sourcePixelReviewEvidence) {
    const browserScreenshots = evidenceItem.browserScreenshots ?? {};
    for (const viewport of queue.requiredViewports ?? []) {
      if (!isNonEmptyString(browserScreenshots[viewport])) {
        blockers.push(`browser-screenshot-missing:${viewport}`);
      }
    }
  }

  const checks = evidenceItem.checks ?? {};
  for (const checkName of queueItem.checks ?? []) {
    if (!isVisualCheckPass({ checkName, checkStatus: checks[checkName], sourcePixelReviewEvidence })) {
      blockers.push(`visual-check-not-pass:${checkName}`);
    }
  }

  return blockers;
}

function createEvidenceOnlyBlockers(evidenceItem) {
  const blockers = [];

  if (!VALID_FINAL_DECISIONS.has(evidenceItem.finalDecision)) {
    blockers.push('final-decision-missing-or-invalid');
  }

  if (!isNonEmptyString(evidenceItem.reviewer)) {
    blockers.push('reviewer-missing');
  }

  if (!isNonEmptyString(evidenceItem.reviewedAt)) {
    blockers.push('reviewed-at-missing');
  }

  if (!isNonEmptyString(evidenceItem.contactSheet)) {
    blockers.push('contact-sheet-missing');
  }

  if (
    evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS
    && (!Array.isArray(evidenceItem.rejectionReasons) || evidenceItem.rejectionReasons.length === 0)
  ) {
    blockers.push('rejection-reasons-missing');
  }

  if (evidenceItem.finalDecision === PASS_STATUS && !hasPassComparisonEvidence(evidenceItem)) {
    blockers.push('photoshop-decision-missing');
  }

  return blockers;
}

function hasPassComparisonEvidence(evidenceItem) {
  return hasPhotoshopDecisionEvidence(evidenceItem) || hasSourcePixelReviewEvidence(evidenceItem);
}

function hasPhotoshopDecisionEvidence(evidenceItem) {
  return isNonEmptyString(evidenceItem.photoshopDecisionPath);
}

function hasSourcePixelReviewEvidence(evidenceItem) {
  return (
    isNonEmptyString(evidenceItem.sourcePixelBatchPath) &&
    isNonEmptyString(evidenceItem.sourcePixelReviewPath) &&
    (isNonEmptyString(evidenceItem.fitResultPath) || isNonEmptyString(evidenceItem.sourcePixelFitPath))
  );
}

function isVisualCheckPass({ checkName, checkStatus, sourcePixelReviewEvidence }) {
  if (checkStatus === PASS_STATUS) {
    return true;
  }

  return (
    sourcePixelReviewEvidence &&
    checkStatus === 'not-browser-reviewed' &&
    typeof checkName === 'string' &&
    checkName.startsWith('viewport-readiness:')
  );
}

function resolveReportStatus(items) {
  if (items.some((item) => item.status === REJECTED_REGENERATE_STATUS)) {
    return REJECTED_REGENERATE_STATUS;
  }

  if (items.some((item) => item.status === PENDING_STATUS)) {
    return PENDING_STATUS;
  }

  return PASS_STATUS;
}

function validateQueue(queue) {
  if (!isPlainObject(queue) || !Array.isArray(queue.items)) {
    throw new Error('queue.items must be an array');
  }

  if (!Array.isArray(queue.requiredViewports)) {
    throw new Error('queue.requiredViewports must be an array');
  }
}

function validateEvidence(evidence) {
  if (!isPlainObject(evidence) || !Array.isArray(evidence.items)) {
    throw new Error('evidence.items must be an array');
  }
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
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

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const outputPath = resolveProjectPath(cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH);
  const queue = await loadJsonFileIfExists(queuePath, { requiredViewports: [], items: [] });
  const evidence = await loadJsonFileIfExists(evidencePath, { items: [] });
  const report = createCompanionVisualReviewReport({ queue, evidence });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    status: report.status,
    totalReviewItemCount: report.totalReviewItemCount,
    passItemCount: report.passItemCount,
    rejectedRegenerateItemCount: report.rejectedRegenerateItemCount,
    pendingItemCount: report.pendingItemCount,
    outputPath: normalizeProjectRelativePath(outputPath),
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
