import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_SOURCE_PIXEL_EXTRACTION_ROOT = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'source-pixel-extractions',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pixel-progress-current.json',
);
const BATCH_FILE_NAME = 'source-pixel-extraction-batch.json';
const REVIEW_FILE_NAME = 'source-pixel-extraction-review.json';
const APPROVED_FOR_PRODUCTION_COPY_STATUS = 'approved-for-production-copy';
const SOURCE_VISIBLE_FRAGMENT_PASS_STATUS = 'source-visible-fragment-pass';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const MISSING_STATUS = 'missing';
const PASS_STATUS = 'pass';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const CLI_OPTION_NAMES = new Set(['--out', '--project-root', '--root']);
const SOURCE_POSE_BLOCKER_PATTERN = /source[- ]pose/iu;
const PASS_GATE_STATUS = 'pass';
const ACTION_CREATE_PHOTOSHOP_SOURCE_PIXEL_REVIEW_DECISION = 'create-photoshop-source-pixel-review-decision';

async function createCompanionSourcePixelProgressReport({
  generatedAt = new Date().toISOString(),
  projectRoot = PROJECT_ROOT,
  sourcePixelExtractionRoot = DEFAULT_SOURCE_PIXEL_EXTRACTION_ROOT,
} = {}) {
  const resolvedProjectRoot = resolveProjectRoot(projectRoot);
  const resolvedSourcePixelExtractionRoot = resolveProjectPath({
    fieldName: 'sourcePixelExtractionRoot',
    inputPath: sourcePixelExtractionRoot,
    projectRoot: resolvedProjectRoot,
  });
  const batchDirectories = await readBatchDirectories(resolvedSourcePixelExtractionRoot);
  const items = [];

  for (const batchDirectory of batchDirectories) {
    const batchPath = path.join(batchDirectory.path, BATCH_FILE_NAME);
    const batch = await readJsonFile(batchPath);
    const review = await readJsonFileIfExists(path.join(batchDirectory.path, REVIEW_FILE_NAME), null);

    items.push(createProgressItem({
      batch,
      batchDirectory,
      projectRoot: resolvedProjectRoot,
      review,
    }));
  }

  items.sort((leftItem, rightItem) => leftItem.batchId.localeCompare(rightItem.batchId));

  const slots = createSlotSummary(items);
  const summary = createSummary(items, slots);

  return {
    schemaVersion: 1,
    generatedAt,
    sourcePixelExtractionRoot: normalizeProjectRelativePath({
      filePath: resolvedSourcePixelExtractionRoot,
      projectRoot: resolvedProjectRoot,
    }),
    summary,
    slots,
    items,
  };
}

async function readBatchDirectories(sourcePixelExtractionRoot) {
  const directoryEntries = await readdir(sourcePixelExtractionRoot, { withFileTypes: true });
  const batchDirectories = [];

  for (const directoryEntry of directoryEntries) {
    if (!directoryEntry.isDirectory()) {
      continue;
    }

    const directoryPath = path.join(sourcePixelExtractionRoot, directoryEntry.name);
    if (await fileExists(path.join(directoryPath, BATCH_FILE_NAME))) {
      batchDirectories.push({
        name: directoryEntry.name,
        path: directoryPath,
      });
    }
  }

  return batchDirectories.sort((leftDirectory, rightDirectory) =>
    leftDirectory.name.localeCompare(rightDirectory.name),
  );
}

function createProgressItem({
  batch,
  batchDirectory,
  projectRoot,
  review,
}) {
  const reviewStatus = review?.status ?? MISSING_STATUS;
  const blockerCodes = readBlockerCodes({ batch, review });
  const itemStatus = classifyItemStatus({ batch, blockerCodes, reviewStatus });
  const gateStatuses = createGateStatuses(batch);
  const reviewPath = resolveReviewPath({
    batch,
    batchDirectory,
    projectRoot,
  });
  const readyForPhotoshopSourcePixelReview = isReadyForPhotoshopSourcePixelReview({
    batch,
    gateStatuses,
    reviewStatus,
  });
  const blockedBySourcePose = blockerCodes.some((blockerCode) => SOURCE_POSE_BLOCKER_PATTERN.test(blockerCode));

  return {
    batchDirectory: normalizeProjectRelativePath({
      filePath: batchDirectory.path,
      projectRoot,
    }),
    batchId: readOptionalString(batch.batchId, batchDirectory.name),
    slot: readOptionalString(batch.slot, 'unknown'),
    itemId: readOptionalString(batch.itemId, 'unknown'),
    status: itemStatus,
    batchStatus: readOptionalString(batch.status, 'unknown'),
    reviewStatus,
    productionCopyAllowed: batch.productionCopyAllowed === true,
    reviewProductionCopyAllowed: review?.productionCopyAllowed === true,
    reviewPath,
    reviewedContactSheetPath: review?.reviewedContactSheetPath ?? batch.reviewGate?.decision?.reviewedContactSheetPath ?? null,
    gateStatuses,
    readyForPhotoshopSourcePixelReview,
    nextAction: chooseNextAction({
      batch,
      blockedBySourcePose,
      itemStatus,
      readyForPhotoshopSourcePixelReview,
      reviewStatus,
    }),
    sourcePattern: readOptionalString(batch.sourcePattern, null),
    outputDirectory: readOptionalString(batch.outputDirectory, null),
    outputLayerCount: countObjectValues(batch.outputLayers),
    blockerCodes,
    blockedBySourcePose,
  };
}

function createGateStatuses(batch) {
  return {
    fit: readGateStatus(batch.fitResult),
    review: readGateStatus(batch.reviewGate),
    semantic: readGateStatus(batch.semanticGate),
    sourcePixelAnchorCoverage: readGateStatus(batch.sourcePixelAnchorCoverageGate),
    sourcePixelDeletion: readGateStatus(batch.sourcePixelDeletionGate),
    sourceVisibleFragment: readGateStatus(batch.sourceVisibleFragmentGate),
  };
}

function readGateStatus(gate) {
  return readOptionalString(gate?.status, MISSING_STATUS);
}

function resolveReviewPath({
  batch,
  batchDirectory,
  projectRoot,
}) {
  const defaultReviewPath = normalizeProjectRelativePath({
    filePath: path.join(batchDirectory.path, REVIEW_FILE_NAME),
    projectRoot,
  });

  return readOptionalString(batch.reviewGate?.reviewPath, defaultReviewPath);
}

function isReadyForPhotoshopSourcePixelReview({
  batch,
  gateStatuses,
  reviewStatus,
}) {
  return (
    reviewStatus === MISSING_STATUS &&
    batch.status === PASS_STATUS &&
    gateStatuses.fit === PASS_GATE_STATUS &&
    gateStatuses.semantic === PASS_GATE_STATUS &&
    gateStatuses.sourcePixelAnchorCoverage === PASS_GATE_STATUS &&
    gateStatuses.sourcePixelDeletion === PASS_GATE_STATUS
  );
}

function chooseNextAction({
  batch,
  blockedBySourcePose,
  itemStatus,
  readyForPhotoshopSourcePixelReview,
  reviewStatus,
}) {
  if (itemStatus === APPROVED_FOR_PRODUCTION_COPY_STATUS) {
    return 'promote-approved-source-pixel-layer-to-production';
  }

  if (itemStatus === SOURCE_VISIBLE_FRAGMENT_PASS_STATUS) {
    return 'use-visible-fragment-as-reference-or-reextract-full-item';
  }

  if (itemStatus === REJECTED_REGENERATE_STATUS) {
    return blockedBySourcePose
      ? 'repair-source-pose-before-source-pixel-retry'
      : 'revise-source-pixel-recipe-and-rerun-extraction';
  }

  if (readyForPhotoshopSourcePixelReview) {
    return ACTION_CREATE_PHOTOSHOP_SOURCE_PIXEL_REVIEW_DECISION;
  }

  if (reviewStatus === MISSING_STATUS) {
    return 'fix-source-pixel-gates-before-review';
  }

  if (batch.status === 'fail' || itemStatus === 'fail') {
    return 'rerun-source-pixel-extraction';
  }

  if (itemStatus === 'blocked') {
    return 'fix-source-pixel-blockers';
  }

  return 'inspect-source-pixel-batch';
}

function classifyItemStatus({ batch, blockerCodes, reviewStatus }) {
  if (reviewStatus === APPROVED_FOR_PRODUCTION_COPY_STATUS && batch.productionCopyAllowed === true) {
    return APPROVED_FOR_PRODUCTION_COPY_STATUS;
  }

  if (reviewStatus === SOURCE_VISIBLE_FRAGMENT_PASS_STATUS) {
    return SOURCE_VISIBLE_FRAGMENT_PASS_STATUS;
  }

  if (reviewStatus === REJECTED_REGENERATE_STATUS || batch.status === REJECTED_REGENERATE_STATUS) {
    return REJECTED_REGENERATE_STATUS;
  }

  if (reviewStatus === MISSING_STATUS) {
    return 'missing-review';
  }

  if (blockerCodes.length > 0) {
    return 'blocked';
  }

  return batch.status === PASS_STATUS ? 'pending-review' : 'fail';
}

function readBlockerCodes({ batch, review }) {
  const blockerCodes = [];

  pushErrorCodes(blockerCodes, review?.blockingFindings);
  pushErrorCodes(blockerCodes, batch?.fitResult?.errors);
  pushErrorCodes(blockerCodes, batch?.reviewGate?.errors);
  pushErrorCodes(blockerCodes, batch?.semanticGate?.errors);
  pushErrorCodes(blockerCodes, batch?.sourceVisibleFragmentGate?.errors);
  pushErrorCodes(blockerCodes, batch?.sourcePixelAnchorCoverageGate?.errors);
  pushErrorCodes(blockerCodes, batch?.sourcePixelDeletionGate?.errors);

  return Array.from(new Set(blockerCodes)).sort((leftCode, rightCode) => leftCode.localeCompare(rightCode));
}

function pushErrorCodes(blockerCodes, errors) {
  if (!Array.isArray(errors)) {
    return;
  }

  for (const error of errors) {
    if (!error || typeof error !== 'object') {
      continue;
    }

    const rawCode = [
      error.code,
      error.reason,
      error.message,
      error.detail,
    ].find((value) => typeof value === 'string' && value.length > 0);

    if (rawCode) {
      blockerCodes.push(rawCode);
    }
  }
}

function createSlotSummary(items) {
  const slots = {};

  for (const item of items) {
    if (!slots[item.slot]) {
      slots[item.slot] = createEmptySlotSummary();
    }

    incrementSlotSummary(slots[item.slot], item);
  }

  return Object.fromEntries(
    Object.entries(slots).sort(([leftSlot], [rightSlot]) => leftSlot.localeCompare(rightSlot)),
  );
}

function createEmptySlotSummary() {
  return {
    batchCount: 0,
    productionApprovedCount: 0,
    sourceVisibleFragmentCount: 0,
    rejectedRegenerateCount: 0,
    failedCount: 0,
    missingReviewCount: 0,
    readyForPhotoshopSourcePixelReviewCount: 0,
    blockedBySourcePoseCount: 0,
  };
}

function incrementSlotSummary(slotSummary, item) {
  slotSummary.batchCount += 1;

  if (item.status === APPROVED_FOR_PRODUCTION_COPY_STATUS) {
    slotSummary.productionApprovedCount += 1;
  }
  if (item.status === SOURCE_VISIBLE_FRAGMENT_PASS_STATUS) {
    slotSummary.sourceVisibleFragmentCount += 1;
  }
  if (item.status === REJECTED_REGENERATE_STATUS) {
    slotSummary.rejectedRegenerateCount += 1;
  }
  if (item.status === 'fail' || item.status === 'missing-review' || item.status === 'blocked') {
    slotSummary.failedCount += 1;
  }
  if (item.reviewStatus === MISSING_STATUS) {
    slotSummary.missingReviewCount += 1;
  }
  if (item.readyForPhotoshopSourcePixelReview) {
    slotSummary.readyForPhotoshopSourcePixelReviewCount += 1;
  }
  if (item.blockedBySourcePose) {
    slotSummary.blockedBySourcePoseCount += 1;
  }
}

function createSummary(items, slots) {
  return {
    batchCount: items.length,
    uniqueSlotCount: Object.keys(slots).length,
    uniqueItemCount: new Set(items.map((item) => item.itemId)).size,
    productionApprovedCount: countItemsWithStatus(items, APPROVED_FOR_PRODUCTION_COPY_STATUS),
    sourceVisibleFragmentCount: countItemsWithStatus(items, SOURCE_VISIBLE_FRAGMENT_PASS_STATUS),
    rejectedRegenerateCount: countItemsWithStatus(items, REJECTED_REGENERATE_STATUS),
    failedCount: items.filter((item) =>
      item.status === 'fail' || item.status === 'missing-review' || item.status === 'blocked',
    ).length,
    missingReviewCount: items.filter((item) => item.reviewStatus === MISSING_STATUS).length,
    readyForPhotoshopSourcePixelReviewCount: items.filter((item) => item.readyForPhotoshopSourcePixelReview).length,
    productionCopyAllowedCount: items.filter((item) => item.productionCopyAllowed === true).length,
    blockedBySourcePoseCount: items.filter((item) => item.blockedBySourcePose).length,
    nextActionCounts: countItemsByField(items, 'nextAction'),
  };
}

function countItemsWithStatus(items, status) {
  return items.filter((item) => item.status === status).length;
}

function countItemsByField(items, fieldName) {
  const counts = {};

  for (const item of items) {
    const fieldValue = item[fieldName];

    if (typeof fieldValue !== 'string' || fieldValue.length === 0) {
      continue;
    }

    counts[fieldValue] = (counts[fieldValue] ?? 0) + 1;
  }

  return Object.fromEntries(
    Object.entries(counts).sort(([leftName], [rightName]) => leftName.localeCompare(rightName)),
  );
}

function countObjectValues(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 0;
  }

  return Object.keys(value).length;
}

function readOptionalString(value, fallbackValue) {
  return typeof value === 'string' && value.length > 0 ? value : fallbackValue;
}

async function readJsonFile(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`${normalizeProcessPath(filePath)} could not be read as JSON: ${formatSafeFileError(error)}`);
  }
}

async function readJsonFileIfExists(filePath, fallbackValue) {
  try {
    return await readJsonFile(filePath);
  } catch (error) {
    if (error instanceof Error && error.message.endsWith(': ENOENT')) {
      return fallbackValue;
    }

    throw error;
  }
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

function parseCliOptions(args) {
  const options = {};

  for (let argumentIndex = 0; argumentIndex < args.length; argumentIndex += 1) {
    const argumentName = args[argumentIndex];

    if (!CLI_OPTION_NAMES.has(argumentName)) {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    const argumentValue = args[argumentIndex + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    } else if (argumentName === '--root') {
      options.sourcePixelExtractionRoot = argumentValue;
    }

    argumentIndex += 1;
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = resolveProjectRoot(options.projectRoot ?? PROJECT_ROOT);
  const outputPath = resolveProjectPath({
    fieldName: 'out',
    inputPath: options.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot,
  });
  const report = await createCompanionSourcePixelProgressReport({
    projectRoot,
    sourcePixelExtractionRoot: options.sourcePixelExtractionRoot ?? DEFAULT_SOURCE_PIXEL_EXTRACTION_ROOT,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: 'pass',
    outputPath: normalizeProjectRelativePath({ filePath: outputPath, projectRoot }),
    batchCount: report.summary.batchCount,
    productionApprovedCount: report.summary.productionApprovedCount,
    rejectedRegenerateCount: report.summary.rejectedRegenerateCount,
    missingReviewCount: report.summary.missingReviewCount,
    readyForPhotoshopSourcePixelReviewCount: report.summary.readyForPhotoshopSourcePixelReviewCount,
    blockedBySourcePoseCount: report.summary.blockedBySourcePoseCount,
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

function resolveProjectRoot(projectRoot) {
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) {
    throw new Error('projectRoot must be a non-empty path');
  }

  return path.resolve(projectRoot);
}

function resolveProjectPath({
  fieldName,
  inputPath,
  projectRoot,
}) {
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

function normalizeProjectRelativePath({ filePath, projectRoot }) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function normalizeProcessPath(filePath) {
  return path.resolve(filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function formatSafeFileError(error) {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }

  return 'json-read-failed';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}

export {
  createCompanionSourcePixelProgressReport,
  parseCliOptions,
  SUCCESS_EXIT_CODE,
  FAILURE_EXIT_CODE,
};
