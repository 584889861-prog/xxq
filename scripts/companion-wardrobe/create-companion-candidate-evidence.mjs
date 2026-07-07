import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadJsonFile,
  writeProductionEvidenceImages,
} from './create-companion-production-evidence.mjs';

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
  'companion-dressup-candidate-visual-evidence.json',
);
const AUDIT_CANDIDATE_EVIDENCE_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'candidate-evidence',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_VIEWPORTS = ['1920x1080', '1366x768', '390x844', '414x896'];
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const PENDING_STATUS = 'pending';
const APPROVAL_INTENT = 'visual-review-only';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export function createCandidateEvidencePlan({ manifest, queue, itemId }) {
  const item = (manifest.items ?? []).find((candidateItem) => candidateItem.id === itemId);
  if (!item) {
    throw new Error(`item not found: ${itemId}`);
  }

  if (isProductionApprovedItem(item)) {
    throw new Error(`item "${itemId}" is already production approved; use production evidence instead`);
  }

  const queueItem = (queue.items ?? []).find((candidateQueueItem) => candidateQueueItem.itemId === itemId);
  if (!queueItem) {
    throw new Error(`visual review queue item not found: ${itemId}`);
  }

  const slug = `${item.slot}-${item.id}`;
  const viewports = queue.requiredViewports?.length ? queue.requiredViewports : DEFAULT_VIEWPORTS;

  return {
    itemId: item.id,
    slot: item.slot,
    label: item.label,
    slug,
    poses: resolvePoses(manifest),
    checks: [...(queueItem.checks ?? [])],
    item,
    approvalIntent: APPROVAL_INTENT,
    contactSheetPath: normalizeProjectRelativePath(
      path.join(AUDIT_CANDIDATE_EVIDENCE_DIRECTORY, `companion-dressup-${slug}-candidate-contact-sheet.png`),
    ),
    viewportPaths: Object.fromEntries(
      viewports.map((viewport) => [
        viewport,
        normalizeProjectRelativePath(
          path.join(AUDIT_CANDIDATE_EVIDENCE_DIRECTORY, `companion-dressup-${slug}-candidate-viewport-${viewport}.png`),
        ),
      ]),
    ),
  };
}

export function createCandidateEvidenceEntry({ plan, generatedAt = new Date().toISOString() }) {
  return {
    itemId: plan.itemId,
    finalDecision: PENDING_STATUS,
    reviewer: null,
    reviewedAt: null,
    generatedAt,
    contactSheet: plan.contactSheetPath,
    browserScreenshots: { ...plan.viewportPaths },
    checks: Object.fromEntries(plan.checks.map((checkName) => [checkName, PENDING_STATUS])),
    approvalIntent: APPROVAL_INTENT,
    notes:
      'Candidate visual review only. This item is not production approved, is not copied to layers-production, and must remain pending until a reviewer records pass or rejected-regenerate after checking the generated evidence.',
  };
}

export async function upsertCandidateEvidenceEntry({ evidencePath, evidenceEntry }) {
  const evidence = await loadJsonFileIfExists(evidencePath, { items: [] });
  const existingItems = Array.isArray(evidence.items) ? evidence.items : [];
  const updatedItems = existingItems.map((item) => (item.itemId === evidenceEntry.itemId ? evidenceEntry : item));

  if (!updatedItems.some((item) => item.itemId === evidenceEntry.itemId)) {
    updatedItems.push(evidenceEntry);
  }

  const updatedEvidence = {
    ...evidence,
    generatedAt: evidenceEntry.generatedAt,
    status: 'candidate-evidence-generated',
    totalEvidenceItemCount: updatedItems.length,
    items: updatedItems.sort((leftItem, rightItem) => `${leftItem.itemId}`.localeCompare(`${rightItem.itemId}`)),
  };

  await mkdir(path.dirname(evidencePath), { recursive: true });
  await writeFile(evidencePath, `${JSON.stringify(updatedEvidence, null, 2)}\n`, 'utf8');
  return updatedEvidence;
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

function resolvePoses(manifest) {
  const manifestPoses = Array.isArray(manifest.poses) ? manifest.poses : [];
  const poses = REQUIRED_POSES.filter((pose) => manifestPoses.includes(pose));
  return poses.length === REQUIRED_POSES.length ? poses : REQUIRED_POSES;
}

function isProductionApprovedItem(item) {
  return (
    item?.sourceMode === PRODUCTION_SOURCE_MODE &&
    item?.approvalStatus === APPROVED_STATUS &&
    item?.approvedForMixAndMatch === true
  );
}

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, path.resolve(filePath)).split(path.sep).join('/');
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
    } else if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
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

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifestPath = resolveProjectPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const manifest = await loadJsonFile(manifestPath);
  const queue = await loadJsonFile(queuePath);
  const plan = createCandidateEvidencePlan({ manifest, queue, itemId: cliOptions.itemId });
  const evidenceEntry = createCandidateEvidenceEntry({ plan });

  await writeProductionEvidenceImages({ plan });
  await upsertCandidateEvidenceEntry({ evidencePath, evidenceEntry });

  console.log(JSON.stringify({
    itemId: plan.itemId,
    approvalIntent: plan.approvalIntent,
    contactSheetPath: plan.contactSheetPath,
    viewportPaths: plan.viewportPaths,
    evidenceHash: createHash('sha256').update(JSON.stringify(evidenceEntry)).digest('hex'),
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
