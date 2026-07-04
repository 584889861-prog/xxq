import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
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
const DEFAULT_DECISIONS_ROOT = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'photoshop-fit-workbench',
);
const PHOTOSHOP_DECISION_FILE_NAME = 'photoshop-visual-decision.json';
const REJECTED_REGENERATE_DECISION = 'rejected-regenerate';
const PASS_DECISION = 'pass';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function importPhotoshopVisualDecisions({
  queue,
  evidence,
  decisionsRoot,
  projectRoot = PROJECT_ROOT,
}) {
  const queueItemsByItemId = new Map((queue.items ?? []).map((queueItem) => [queueItem.itemId, queueItem]));
  const evidenceItemsByItemId = new Map((evidence.items ?? []).map((evidenceItem) => [evidenceItem.itemId, evidenceItem]));
  const decisionPaths = await collectPhotoshopDecisionPaths(decisionsRoot);
  const decisions = [];

  for (const decisionPath of decisionPaths) {
    const decision = JSON.parse(await readFile(decisionPath, 'utf8'));
    const queueItem = queueItemsByItemId.get(decision.itemId)
      ?? createQueueItemFromEvidenceItem(evidenceItemsByItemId.get(decision.itemId));

    if (!queueItem) {
      continue;
    }

    decisions.push({
      decisionPath,
      evidenceItem: createEvidenceItemFromPhotoshopDecision({
        decision,
        decisionPath,
        projectRoot,
        queueItem,
      }),
    });
  }

  for (const { evidenceItem } of decisions) {
    evidenceItemsByItemId.set(evidenceItem.itemId, evidenceItem);
  }

  const items = [...evidenceItemsByItemId.values()].sort((leftItem, rightItem) =>
    `${leftItem.itemId}`.localeCompare(`${rightItem.itemId}`),
  );

  return {
    ...evidence,
    generatedAt: new Date().toISOString(),
    status: resolveEvidenceStatus(items),
    totalEvidenceItemCount: items.length,
    items,
    importedPhotoshopDecisionCount: decisions.length,
    importedPhotoshopDecisionPaths: decisions.map(({ decisionPath }) => normalizeProjectRelativePath(projectRoot, decisionPath)),
  };
}

function createQueueItemFromEvidenceItem(evidenceItem) {
  if (!evidenceItem || typeof evidenceItem.itemId !== 'string') {
    return null;
  }

  return {
    itemId: evidenceItem.itemId,
    slot: evidenceItem.slot ?? null,
    checks: normalizeEvidenceCheckNames(evidenceItem.checks),
  };
}

function normalizeEvidenceCheckNames(checks) {
  if (Array.isArray(checks)) {
    return checks.filter((checkName) => typeof checkName === 'string' && checkName.length > 0);
  }

  if (checks && typeof checks === 'object') {
    return Object.keys(checks);
  }

  return [];
}

function createEvidenceItemFromPhotoshopDecision({
  decision,
  decisionPath,
  projectRoot,
  queueItem,
}) {
  const finalDecision = normalizeFinalDecision(decision.decision);
  const checks = createChecksFromDecision({ decision, finalDecision, queueItem });

  return {
    itemId: decision.itemId,
    finalDecision,
    reviewer: 'Codex Photoshop Workbench',
    reviewedAt: decision.generatedAt,
    contactSheet: resolveContactSheet(decision),
    browserScreenshots: {},
    checks,
    rejectionReasons: finalDecision === REJECTED_REGENERATE_DECISION
      ? createRejectionReasons(decision)
      : [],
    notes: createDecisionNotes(decision),
    photoshopDecisionPath: normalizeProjectRelativePath(projectRoot, decisionPath),
    photoshopFitAfterPath: decision.fitAfterPath ?? null,
    photoshopProcessedLayerDirectory: decision.processedLayerDirectory ?? null,
  };
}

function createChecksFromDecision({ decision, finalDecision, queueItem }) {
  const checks = {};

  for (const checkName of queueItem.checks ?? []) {
    if (finalDecision === PASS_DECISION) {
      checks[checkName] = 'pass';
    } else if (checkName.startsWith('body-action-fit')) {
      checks[checkName] = 'fail';
    } else if (checkName.startsWith('layering-fit') && decision.fitGateStatus === PASS_DECISION) {
      checks[checkName] = 'pass';
    } else if (checkName.startsWith('alpha-edge-clean') && decision.fitGateStatus === PASS_DECISION) {
      checks[checkName] = 'pass';
    } else {
      checks[checkName] = 'not-reviewed-after-rejection';
    }
  }

  return checks;
}

function createRejectionReasons(decision) {
  const findings = decision.blockingFindings ?? [];
  const reasons = findings.map((finding) => {
    const posePrefix = typeof finding.pose === 'string' && finding.pose.length > 0
      ? `${finding.pose}:`
      : '';
    return `${posePrefix}${finding.finding}`;
  });

  return reasons.length > 0 ? reasons : ['photoshop-visual-review-rejected'];
}

function createDecisionNotes(decision) {
  const findingLines = (decision.blockingFindings ?? []).map((finding) =>
    `${finding.severity ?? 'P2'} ${finding.pose ?? 'all'}: ${finding.finding}`,
  );

  return [
    `Photoshop workbench decision: ${decision.decision}; fit gate: ${decision.fitGateStatus}.`,
    ...findingLines,
  ].join('\n');
}

function resolveContactSheet(decision) {
  const reviewEvidence = decision.reviewEvidence ?? {};
  return reviewEvidence.cheer
    ?? reviewEvidence.idle
    ?? Object.values(reviewEvidence).find((value) => typeof value === 'string' && value.length > 0)
    ?? decision.photoshopResultPath
    ?? decision.fitAfterPath
    ?? null;
}

function normalizeFinalDecision(decision) {
  if (decision === PASS_DECISION) {
    return PASS_DECISION;
  }

  return REJECTED_REGENERATE_DECISION;
}

async function collectPhotoshopDecisionPaths(decisionsRoot) {
  const entries = await readdir(decisionsRoot, { withFileTypes: true });
  const decisionPaths = [];

  for (const entry of entries) {
    const entryPath = path.join(decisionsRoot, entry.name);
    if (entry.isDirectory()) {
      decisionPaths.push(...await collectPhotoshopDecisionPaths(entryPath));
    } else if (entry.isFile() && entry.name === PHOTOSHOP_DECISION_FILE_NAME) {
      decisionPaths.push(entryPath);
    }
  }

  return decisionPaths;
}

function resolveEvidenceStatus(items) {
  if (items.some((item) => item.finalDecision === REJECTED_REGENERATE_DECISION)) {
    return REJECTED_REGENERATE_DECISION;
  }

  if (items.every((item) => item.finalDecision === PASS_DECISION)) {
    return PASS_DECISION;
  }

  return 'draft';
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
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
    } else if (argumentName === '--decisions-root') {
      cliOptions.decisionsRoot = argumentValue;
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

function normalizeProjectRelativePath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const decisionsRoot = resolveProjectPath(cliOptions.decisionsRoot ?? DEFAULT_DECISIONS_ROOT);
  const outputPath = resolveProjectPath(cliOptions.outputPath ?? evidencePath);
  const report = await importPhotoshopVisualDecisions({
    queue: await readJsonFile(queuePath),
    evidence: await readJsonFile(evidencePath),
    decisionsRoot,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    status: report.status,
    importedPhotoshopDecisionCount: report.importedPhotoshopDecisionCount,
    totalEvidenceItemCount: report.totalEvidenceItemCount,
    outputPath: normalizeProjectRelativePath(PROJECT_ROOT, outputPath),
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
