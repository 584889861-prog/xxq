import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_EXISTING_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-queue.json',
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
  'companion-dressup-photoshop-regeneration-queue.json',
);
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const BODY_ACTION_FIT_ERROR_CODE = 'body-action-fit-failed';
const GARMENT_PROPORTION_ERROR_CODE = 'garment-proportion-mismatch';
const PHOTOSHOP_VISUAL_RETRY_ACTION = 'source-image-edit-with-photoshop-visual-rejection-evidence';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionPhotoshopRegenerationQueue({
  existingQueue,
  evidence,
  projectRoot = PROJECT_ROOT,
}) {
  const retryItems = [];

  for (const evidenceItem of evidence.items ?? []) {
    if (evidenceItem.finalDecision !== REJECTED_REGENERATE_STATUS || !evidenceItem.photoshopDecisionPath) {
      continue;
    }

    const photoshopDecision = await readJsonFile(resolveProjectPath(evidenceItem.photoshopDecisionPath, projectRoot));
    retryItems.push(createRetryItemFromPhotoshopDecision({
      evidenceItem,
      photoshopDecision,
    }));
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceEvidenceGeneratedAt: evidence.generatedAt ?? null,
    stateMachine: existingQueue.stateMachine ?? [
      'candidate',
      'generated',
      'alpha-cleaned',
      'fit-checked',
      'visually-reviewed',
      'production-approved',
      'rejected-regenerate',
    ],
    generatorModeStatus: existingQueue.generatorModeStatus ?? {},
    authorizedGeneratorMode: existingQueue.authorizedGeneratorMode ?? null,
    totalRetryCount: retryItems.length,
    retryItems,
  };
}

function createRetryItemFromPhotoshopDecision({ evidenceItem, photoshopDecision }) {
  const errorsByPose = Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, []]));

  for (const finding of photoshopDecision.blockingFindings ?? []) {
    const errorCodes = classifyPhotoshopFinding(finding.finding);
    const pose = REQUIRED_POSES.includes(finding.pose) ? finding.pose : null;

    if (pose) {
      errorsByPose[pose].push(...errorCodes);
    } else {
      for (const requiredPose of REQUIRED_POSES) {
        errorsByPose[requiredPose].push(...errorCodes);
      }
    }
  }

  const fallbackChecks = evidenceItem.checks ?? {};
  if (Object.values(errorsByPose).every((errorCodes) => errorCodes.length === 0)) {
    const fallbackErrorCode = fallbackChecks[findBodyActionCheckName(fallbackChecks)] === 'fail'
      ? BODY_ACTION_FIT_ERROR_CODE
      : GARMENT_PROPORTION_ERROR_CODE;
    for (const pose of REQUIRED_POSES) {
      errorsByPose[pose].push(fallbackErrorCode);
    }
  }

  const dedupedErrorsByPose = Object.fromEntries(
    Object.entries(errorsByPose).map(([pose, errorCodes]) => [pose, [...new Set(errorCodes)]]),
  );
  const errorCodes = [...new Set(Object.values(dedupedErrorsByPose).flat())].sort();

  return {
    slot: photoshopDecision.slot,
    itemId: photoshopDecision.itemId,
    sourceFitFile: photoshopDecision.fitAfterPath ?? evidenceItem.photoshopFitAfterPath ?? evidenceItem.photoshopDecisionPath,
    sourceReviewFile: evidenceItem.photoshopDecisionPath,
    sourceEvidenceFile: 'docs/superpowers/audits/companion-dressup-visual-review-evidence.json',
    errorCodes,
    errorsByPose: dedupedErrorsByPose,
    nextState: REJECTED_REGENERATE_STATUS,
    retryAction: PHOTOSHOP_VISUAL_RETRY_ACTION,
    rejectionReasons: evidenceItem.rejectionReasons ?? [],
  };
}

function classifyPhotoshopFinding(findingText) {
  const normalizedFindingText = String(findingText);
  const errorCodes = [];

  if (/arm|sleeve|cuff|neckline|pose|action|detached|drift|float/iu.test(normalizedFindingText)) {
    errorCodes.push(BODY_ACTION_FIT_ERROR_CODE);
  }

  if (/oversized|proportion|bulky|volume|width|adult catalog|loose silhouette/iu.test(normalizedFindingText)) {
    errorCodes.push(GARMENT_PROPORTION_ERROR_CODE);
  }

  return errorCodes.length > 0 ? [...new Set(errorCodes)] : [GARMENT_PROPORTION_ERROR_CODE];
}

function findBodyActionCheckName(checks) {
  return Object.keys(checks).find((checkName) => checkName.startsWith('body-action-fit'));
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

    if (argumentName === '--existing-queue') {
      cliOptions.existingQueuePath = argumentValue;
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

function resolveProjectPath(inputPath, projectRoot = PROJECT_ROOT) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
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

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const existingQueuePath = resolveProjectPath(cliOptions.existingQueuePath ?? DEFAULT_EXISTING_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const outputPath = resolveProjectPath(cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH);
  const queue = await createCompanionPhotoshopRegenerationQueue({
    existingQueue: await readJsonFile(existingQueuePath),
    evidence: await readJsonFile(evidencePath),
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(queue, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    totalRetryCount: queue.totalRetryCount,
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
