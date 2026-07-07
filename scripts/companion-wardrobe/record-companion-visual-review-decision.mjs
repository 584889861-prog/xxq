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
const DEFAULT_CANDIDATE_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-candidate-visual-evidence.json',
);
const DEFAULT_VISUAL_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const PASS_STATUS = 'pass';
const PENDING_STATUS = 'pending';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const VALID_DECISIONS = new Set([PASS_STATUS, REJECTED_REGENERATE_STATUS]);
const DEFAULT_REVIEWER = 'Codex visual review';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export function createVisualDecisionEvidenceEntry({
  queue,
  candidateEvidence,
  existingEvidence = { items: [] },
  itemId,
  finalDecision,
  reviewer = DEFAULT_REVIEWER,
  reviewedAt = new Date().toISOString(),
  psLayerComparison = null,
  photoshopDecisionPath = null,
  photoshopFitAfterPath = null,
  photoshopProcessedLayerDirectory = null,
  rejectionReasons = [],
}) {
  if (!VALID_DECISIONS.has(finalDecision)) {
    throw new Error(`finalDecision must be one of: ${[...VALID_DECISIONS].join(', ')}`);
  }

  const candidateEvidenceItem = findVisualEvidenceSourceItem({
    candidateEvidence,
    existingEvidence,
    itemId,
  });
  if (!candidateEvidenceItem) {
    throw new Error(`candidate evidence item not found: ${itemId}`);
  }

  const queueItem = (queue.items ?? []).find((item) => item.itemId === itemId)
    ?? createQueueItemFromEvidenceItem(candidateEvidenceItem);
  if (!queueItem) {
    throw new Error(`visual review queue item not found: ${itemId}`);
  }

  if (finalDecision === REJECTED_REGENERATE_STATUS && rejectionReasons.length === 0) {
    throw new Error('at least one rejection reason is required for rejected-regenerate decisions');
  }

  if (finalDecision === PASS_STATUS && !isNonEmptyString(photoshopDecisionPath)) {
    throw new Error('photoshopDecisionPath is required for pass decisions');
  }

  const checks = finalDecision === PASS_STATUS
    ? Object.fromEntries((queueItem.checks ?? []).map((checkName) => [checkName, PASS_STATUS]))
    : createRejectedChecks({ checks: queueItem.checks ?? [], rejectionReasons });

  return {
    itemId,
    slot: candidateEvidenceItem.slot ?? queueItem.slot ?? null,
    reviewId: candidateEvidenceItem.reviewId ?? queueItem.reviewId ?? null,
    label: candidateEvidenceItem.label ?? queueItem.label ?? null,
    finalDecision,
    reviewer,
    reviewedAt,
    contactSheet: candidateEvidenceItem.contactSheet,
    browserScreenshots: { ...(candidateEvidenceItem.browserScreenshots ?? {}) },
    checks,
    psLayerComparison: finalDecision === PASS_STATUS && isNonEmptyString(psLayerComparison) ? psLayerComparison : null,
    photoshopDecisionPath: finalDecision === PASS_STATUS ? photoshopDecisionPath : null,
    photoshopFitAfterPath: finalDecision === PASS_STATUS ? photoshopFitAfterPath : null,
    photoshopProcessedLayerDirectory: finalDecision === PASS_STATUS ? photoshopProcessedLayerDirectory : null,
    rejectionReasons: finalDecision === REJECTED_REGENERATE_STATUS ? [...rejectionReasons] : [],
    notes: createDecisionNotes({ finalDecision, rejectionReasons }),
  };
}

function findVisualEvidenceSourceItem({ candidateEvidence, existingEvidence, itemId }) {
  const candidateEvidenceItem = (candidateEvidence.items ?? []).find((item) => item.itemId === itemId);
  if (candidateEvidenceItem) {
    return normalizeEvidenceSourceItem(candidateEvidenceItem);
  }

  const existingEvidenceItem = (existingEvidence.items ?? []).find((item) => item.itemId === itemId);
  if (existingEvidenceItem) {
    return normalizeEvidenceSourceItem(existingEvidenceItem);
  }

  return null;
}

function normalizeEvidenceSourceItem(evidenceItem) {
  return {
    ...evidenceItem,
    contactSheet: evidenceItem.contactSheet ?? evidenceItem.evidence?.contactSheet ?? null,
    browserScreenshots: evidenceItem.browserScreenshots ?? evidenceItem.evidence?.browserScreenshots ?? {},
    checks: evidenceItem.checks ?? evidenceItem.evidence?.checks ?? {},
  };
}

function createQueueItemFromEvidenceItem(evidenceItem) {
  const checks = normalizeEvidenceCheckNames(evidenceItem.checks);

  if (checks.length === 0) {
    return null;
  }

  return {
    itemId: evidenceItem.itemId,
    slot: evidenceItem.slot ?? null,
    reviewId: evidenceItem.reviewId ?? null,
    label: evidenceItem.label ?? evidenceItem.itemId,
    checks,
  };
}

function normalizeEvidenceCheckNames(checks) {
  if (Array.isArray(checks)) {
    return checks.filter((checkName) => isNonEmptyString(checkName));
  }

  if (checks && typeof checks === 'object') {
    return Object.keys(checks).filter((checkName) => isNonEmptyString(checkName));
  }

  return [];
}

export async function upsertVisualDecisionEvidenceEntry({ evidencePath, evidenceEntry }) {
  assertPassEvidenceHasPhotoshopDecision(evidenceEntry);
  const evidence = await loadJsonFileIfExists(evidencePath, { items: [] });
  const existingItems = Array.isArray(evidence.items) ? evidence.items : [];
  const updatedItems = existingItems.map((item) => (item.itemId === evidenceEntry.itemId ? evidenceEntry : item));

  if (!updatedItems.some((item) => item.itemId === evidenceEntry.itemId)) {
    updatedItems.push(evidenceEntry);
  }

  const updatedEvidence = {
    ...evidence,
    generatedAt: evidenceEntry.reviewedAt,
    status: resolveEvidenceStatus(updatedItems),
    totalEvidenceItemCount: updatedItems.length,
    items: updatedItems.sort((leftItem, rightItem) => `${leftItem.itemId}`.localeCompare(`${rightItem.itemId}`)),
  };

  await mkdir(path.dirname(evidencePath), { recursive: true });
  await writeFile(evidencePath, `${JSON.stringify(updatedEvidence, null, 2)}\n`, 'utf8');
  return updatedEvidence;
}

function assertPassEvidenceHasPhotoshopDecision(evidenceEntry) {
  if (evidenceEntry?.finalDecision !== PASS_STATUS) {
    return;
  }

  if (!isNonEmptyString(evidenceEntry.photoshopDecisionPath)) {
    throw new Error('photoshopDecisionPath is required for pass decisions');
  }
}

function createRejectedChecks({ checks, rejectionReasons }) {
  const normalizedReasons = rejectionReasons.map((reason) => String(reason).toLowerCase());

  return Object.fromEntries(checks.map((checkName) => {
    const checkKey = String(checkName).split(':')[0].toLowerCase();
    const checkStatus = normalizedReasons.some((reason) => reason.includes(checkKey))
      ? 'fail'
      : 'not-reviewed-after-rejection';
    return [checkName, checkStatus];
  }));
}

function createDecisionNotes({ finalDecision, rejectionReasons }) {
  if (finalDecision === PASS_STATUS) {
    return 'Candidate evidence reviewed and accepted for production-copy consideration. This is a visual review pass only; production approval still requires copying to layers-production, manifest approval, production evidence, and validator/readiness checks.';
  }

  return [
    'Candidate evidence reviewed and rejected for regeneration. Do not copy this item to layers-production or mark it approved.',
    ...rejectionReasons,
  ].join('\n');
}

function resolveEvidenceStatus(items) {
  if (items.some((item) => item.finalDecision === REJECTED_REGENERATE_STATUS)) {
    return REJECTED_REGENERATE_STATUS;
  }

  if (items.some((item) => item.finalDecision === PENDING_STATUS)) {
    return 'partial-visual-review';
  }

  return PASS_STATUS;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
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
  const cliOptions = {
    rejectionReasons: [],
  };

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--item') {
      cliOptions.itemId = argumentValue;
    } else if (argumentName === '--decision') {
      cliOptions.finalDecision = argumentValue;
    } else if (argumentName === '--reason') {
      cliOptions.rejectionReasons.push(argumentValue);
    } else if (argumentName === '--reviewer') {
      cliOptions.reviewer = argumentValue;
    } else if (argumentName === '--ps-layer-comparison') {
      cliOptions.psLayerComparison = argumentValue;
    } else if (argumentName === '--photoshop-decision') {
      cliOptions.photoshopDecisionPath = argumentValue;
    } else if (argumentName === '--photoshop-fit-after') {
      cliOptions.photoshopFitAfterPath = argumentValue;
    } else if (argumentName === '--photoshop-processed-layer-directory') {
      cliOptions.photoshopProcessedLayerDirectory = argumentValue;
    } else if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--candidate-evidence') {
      cliOptions.candidateEvidencePath = argumentValue;
    } else if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.itemId) {
    throw new Error('--item requires a value');
  }

  if (!cliOptions.finalDecision) {
    throw new Error('--decision requires a value');
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const candidateEvidencePath = resolveProjectPath(
    cliOptions.candidateEvidencePath ?? DEFAULT_CANDIDATE_EVIDENCE_PATH,
  );
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_VISUAL_EVIDENCE_PATH);
  const evidenceEntry = createVisualDecisionEvidenceEntry({
    queue: await loadJsonFile(queuePath),
    candidateEvidence: await loadJsonFile(candidateEvidencePath),
    existingEvidence: await loadJsonFileIfExists(evidencePath, { items: [] }),
    itemId: cliOptions.itemId,
    finalDecision: cliOptions.finalDecision,
    reviewer: cliOptions.reviewer ?? DEFAULT_REVIEWER,
    psLayerComparison: cliOptions.psLayerComparison ?? null,
    photoshopDecisionPath: cliOptions.photoshopDecisionPath ?? null,
    photoshopFitAfterPath: cliOptions.photoshopFitAfterPath ?? null,
    photoshopProcessedLayerDirectory: cliOptions.photoshopProcessedLayerDirectory ?? null,
    rejectionReasons: cliOptions.rejectionReasons,
  });
  const evidence = await upsertVisualDecisionEvidenceEntry({ evidencePath, evidenceEntry });

  console.log(JSON.stringify({
    itemId: evidenceEntry.itemId,
    finalDecision: evidenceEntry.finalDecision,
    evidenceStatus: evidence.status,
    totalEvidenceItemCount: evidence.totalEvidenceItemCount,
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
