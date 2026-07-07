import assert from 'node:assert/strict';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyWardrobeFitBatch } from './verify-companion-wardrobe-fit.mjs';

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
const DEFAULT_APPROVAL_LOG_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-manifest-approval-log.md',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const MANIFEST_APPROVED_REQUIRED_STATE = 'manifest-approved-required';
const MANIFEST_APPROVAL_BLOCKER = 'manifest-not-production-approved';
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const PUBLIC_ASSET_PREFIX = '/live2d/study-companion/';
const PRODUCTION_LAYER_SEGMENT = '/layers-production/';
const POSE_TOKEN = '{pose}';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REMOTE_ASSET_URL_PATTERN = /^[a-z][a-z\d+.-]*:\/\//iu;
const FORBIDDEN_PUBLIC_PATH_CHARACTER_PATTERN = /[:\s?#]/u;

export function createManifestApprovalPlan({
  manifest,
  readinessReport,
  itemId,
}) {
  const manifestItem = (manifest.items ?? []).find((item) => item.id === itemId);
  if (!manifestItem) {
    throw new Error(`item not found in manifest: ${itemId}`);
  }

  const readinessItem = (readinessReport.items ?? []).find((item) => item.itemId === itemId);
  if (!readinessItem) {
    throw new Error(`item not found in production readiness: ${itemId}`);
  }

  if (readinessItem.nextState !== MANIFEST_APPROVED_REQUIRED_STATE) {
    throw new Error(`item "${itemId}" must be in manifest-approved-required, got ${readinessItem.nextState}`);
  }

  assertOnlyManifestApprovalBlocks({ itemId, blockers: readinessItem.blockers ?? [] });
  assertSourcePixelProductionCopyApprovalEvidence({ itemId, sourcePixelExtraction: readinessItem.sourcePixelExtraction });
  assertProductionReadyManifestItem(manifestItem);
  const productionFiles = assertCompleteProductionFiles({
    itemId,
    productionFiles: readinessItem.productionFiles ?? {},
  });

  return {
    itemId: manifestItem.id,
    slot: manifestItem.slot,
    label: manifestItem.label,
    previousApprovalStatus: manifestItem.approvalStatus,
    nextApprovalStatus: APPROVED_STATUS,
    requiredProductionPoses: [...REQUIRED_POSES],
    productionFiles,
  };
}

export function applyManifestApproval({
  manifest,
  itemId,
}) {
  let itemWasUpdated = false;

  const items = (manifest.items ?? []).map((item) => {
    if (item.id !== itemId) {
      return item;
    }

    itemWasUpdated = true;
    const { blockedReason, ...itemWithoutBlockedReason } = item;

    return {
      ...itemWithoutBlockedReason,
      sourceMode: PRODUCTION_SOURCE_MODE,
      approvalStatus: APPROVED_STATUS,
      approvedForMixAndMatch: true,
    };
  });

  if (!itemWasUpdated) {
    throw new Error(`item not found in manifest: ${itemId}`);
  }

  return {
    ...manifest,
    items,
  };
}

export async function approveCompanionProductionManifest({
  manifestPath = DEFAULT_MANIFEST_PATH,
  readinessPath = DEFAULT_READINESS_PATH,
  approvalLogPath = DEFAULT_APPROVAL_LOG_PATH,
  anchorsPath,
  itemId,
  projectRoot = PROJECT_ROOT,
}) {
  const resolvedManifestPath = resolveProjectInputPath({ projectRoot, inputPath: manifestPath });
  const resolvedReadinessPath = resolveProjectInputPath({ projectRoot, inputPath: readinessPath });
  const resolvedApprovalLogPath = resolveProjectInputPath({ projectRoot, inputPath: approvalLogPath });
  const manifest = JSON.parse(await readFile(resolvedManifestPath, 'utf8'));
  const readinessReport = JSON.parse(await readFile(resolvedReadinessPath, 'utf8'));
  const templateAnchors = anchorsPath
    ? await loadTemplateAnchorsOverride({
        anchorsPath,
        projectRoot,
      })
    : undefined;
  const plan = createManifestApprovalPlan({
    manifest,
    readinessReport,
    itemId,
  });
  await assertCurrentProductionFilesExist({
    productionFiles: plan.productionFiles,
    projectRoot,
  });
  await assertCurrentProductionFitPasses({
    manifest,
    plan,
    projectRoot,
    templateAnchors,
  });
  const updatedManifest = applyManifestApproval({
    manifest,
    itemId,
  });

  await writeFile(resolvedManifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`, 'utf8');
  await appendManifestApprovalLog({
    approvalLogPath: resolvedApprovalLogPath,
    plan,
  });

  return plan;
}

async function assertCurrentProductionFilesExist({ productionFiles, projectRoot }) {
  for (const pose of REQUIRED_POSES) {
    const productionFilePath = publicPathToFilePath({
      projectRoot,
      publicPath: productionFiles[pose],
    });

    try {
      await readFile(productionFilePath);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        throw new Error(`missing current production PNG file for ${pose}: ${productionFiles[pose]}`);
      }

      throw error;
    }
  }
}

async function assertCurrentProductionFitPasses({ manifest, plan, projectRoot, templateAnchors }) {
  const imagePaths = Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      publicPathToFilePath({
        projectRoot,
        publicPath: plan.productionFiles[pose],
      }),
    ]),
  );
  const fitResult = await verifyWardrobeFitBatch({
    manifest,
    slot: plan.slot,
    imagePaths,
    projectRoot,
    templateAnchors,
  });

  if (fitResult.status !== 'pass') {
    const errorCodes = fitResult.errors
      .map((error) => error.code)
      .filter(Boolean)
      .join(', ');
    throw new Error(`current production fit gate failed for "${plan.itemId}": ${errorCodes || fitResult.status}`);
  }
}

function assertOnlyManifestApprovalBlocks({ itemId, blockers }) {
  if (!blockers.includes(MANIFEST_APPROVAL_BLOCKER)) {
    throw new Error(`item "${itemId}" is missing manifest approval blocker evidence`);
  }

  const unresolvedBlockers = blockers.filter((blocker) => blocker !== MANIFEST_APPROVAL_BLOCKER);
  if (unresolvedBlockers.length > 0) {
    throw new Error(`item "${itemId}" has unresolved blockers: ${unresolvedBlockers.join(', ')}`);
  }
}

function assertSourcePixelProductionCopyApprovalEvidence({ itemId, sourcePixelExtraction }) {
  if (
    sourcePixelExtraction?.status !== 'pass' ||
    sourcePixelExtraction?.productionCopyApproved !== true ||
    typeof sourcePixelExtraction?.batchId !== 'string' ||
    sourcePixelExtraction.batchId.length === 0
  ) {
    throw new Error(`item "${itemId}" is missing source-pixel production-copy approval evidence`);
  }
}

function assertProductionReadyManifestItem(manifestItem) {
  if (manifestItem.sourceMode !== PRODUCTION_SOURCE_MODE) {
    throw new Error(`item "${manifestItem.id}" must already use production-png sourceMode`);
  }

  const imagePatterns = (manifestItem.parts ?? [])
    .map((part) => part.imagePattern)
    .filter((imagePattern) => typeof imagePattern === 'string');
  if (imagePatterns.length === 0) {
    throw new Error(`item "${manifestItem.id}" has no production imagePattern`);
  }

  for (const imagePattern of imagePatterns) {
    validateProductionPublicPath(imagePattern);
    for (const pose of REQUIRED_POSES) {
      validateProductionPublicPath(imagePattern.replace(POSE_TOKEN, pose));
    }
  }
}

function assertCompleteProductionFiles({ itemId, productionFiles }) {
  const missingPoses = REQUIRED_POSES.filter((pose) => typeof productionFiles[pose] !== 'string');
  if (missingPoses.length > 0) {
    throw new Error(`item "${itemId}" is missing production PNG evidence: ${missingPoses.join(', ')}`);
  }

  const normalizedProductionFiles = {};
  for (const pose of REQUIRED_POSES) {
    const publicPath = productionFiles[pose];
    validateProductionPublicPath(publicPath);
    normalizedProductionFiles[pose] = publicPath;
  }

  return normalizedProductionFiles;
}

function validateProductionPublicPath(publicPath) {
  const decodedPublicPath = decodeURIComponent(publicPath);
  if (
    typeof publicPath !== 'string'
    || publicPath.length === 0
    || !publicPath.startsWith(PUBLIC_ASSET_PREFIX)
    || !publicPath.includes(PRODUCTION_LAYER_SEGMENT)
    || publicPath.startsWith('//')
    || REMOTE_ASSET_URL_PATTERN.test(publicPath)
    || decodedPublicPath.includes('..')
    || decodedPublicPath.includes('\\')
    || FORBIDDEN_PUBLIC_PATH_CHARACTER_PATTERN.test(decodedPublicPath)
  ) {
    throw new Error(`unsafe production asset path: ${publicPath}`);
  }
}

function resolveProjectInputPath({ projectRoot, inputPath }) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(resolvedProjectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, resolvedProjectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function publicPathToFilePath({ projectRoot, publicPath }) {
  validateProductionPublicPath(publicPath);
  return path.join(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\/+/u, ''));
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

async function appendManifestApprovalLog({ approvalLogPath, plan }) {
  await mkdir(path.dirname(approvalLogPath), { recursive: true });
  const productionRows = REQUIRED_POSES
    .map((pose) => `| ${pose} | ${plan.productionFiles[pose]} |`)
    .join('\n');
  const logEntry = [
    `\n## ${new Date().toISOString()} ${plan.slot}/${plan.itemId}`,
    '',
    `- Previous approval status: ${plan.previousApprovalStatus}`,
    `- Next approval status: ${plan.nextApprovalStatus}`,
    '',
    '| pose | production PNG |',
    '| --- | --- |',
    productionRows,
    '',
  ].join('\n');

  await appendFile(approvalLogPath, logEntry, 'utf8');
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--item') {
      options.itemId = argumentValue;
    } else if (argumentName === '--manifest') {
      options.manifestPath = argumentValue;
    } else if (argumentName === '--readiness') {
      options.readinessPath = argumentValue;
    } else if (argumentName === '--approval-log') {
      options.approvalLogPath = argumentValue;
    } else if (argumentName === '--anchors') {
      options.anchorsPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!options.itemId) {
    throw new Error('--item is required');
  }

  return options;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const plan = await approveCompanionProductionManifest({
    itemId: cliOptions.itemId,
    manifestPath: cliOptions.manifestPath,
    readinessPath: cliOptions.readinessPath,
    approvalLogPath: cliOptions.approvalLogPath,
    anchorsPath: cliOptions.anchorsPath,
  });

  console.log(JSON.stringify({
    status: 'approved',
    itemId: plan.itemId,
    slot: plan.slot,
    requiredProductionPoses: plan.requiredProductionPoses,
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

async function loadTemplateAnchorsOverride({ anchorsPath, projectRoot }) {
  const resolvedAnchorsPath = resolveProjectInputPath({ projectRoot, inputPath: anchorsPath });
  const anchorsDocument = JSON.parse(await readFile(resolvedAnchorsPath, 'utf8'));

  if (isPlainObject(anchorsDocument.templateAnchors)) {
    return anchorsDocument.templateAnchors;
  }

  throw new Error('--anchors must point to a JSON file with templateAnchors');
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
