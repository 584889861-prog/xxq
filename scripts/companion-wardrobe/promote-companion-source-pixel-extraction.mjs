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
const DEFAULT_COPY_LOG_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-source-pixel-production-copy-log.md',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const APPROVED_FOR_PRODUCTION_COPY_STATUS = 'approved-for-production-copy';
const PASS_STATUS = 'pass';
const PRODUCTION_SOURCE_MODE = 'production-png';
const BLOCKED_STATUS = 'blocked';
const APPROVED_STATUS = 'approved';
const MANIFEST_APPROVAL_REQUIRED_REASON = 'manifest-approval-required';
const PUBLIC_ASSET_PREFIX = '/live2d/study-companion/';
const PRODUCTION_LAYER_SEGMENT = '/layers-production/';
const SOURCE_PIXEL_EXTRACTION_PREFIX = 'docs/superpowers/audits/source-pixel-extractions/';
const SHA256_PREFIX = 'sha256:';
const POSE_TOKEN = '{pose}';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export function createSourcePixelPromotionPlan({
  manifest,
  sourcePixelBatch,
}) {
  validateApprovedSourcePixelBatch(sourcePixelBatch);
  const manifestItem = (manifest.items ?? []).find((item) => item.id === sourcePixelBatch.itemId);

  if (!manifestItem) {
    throw new Error(`item not found in manifest: ${sourcePixelBatch.itemId}`);
  }

  if (manifestItem.slot !== sourcePixelBatch.slot) {
    throw new Error(`manifest item slot mismatch for "${sourcePixelBatch.itemId}": ${manifestItem.slot} !== ${sourcePixelBatch.slot}`);
  }

  const productionImagePattern = createProductionImagePattern({
    itemId: sourcePixelBatch.itemId,
    slot: sourcePixelBatch.slot,
  });
  const outputLayers = sourcePixelBatch.outputLayers ?? {};
  const copyOperations = REQUIRED_POSES.map((pose) => {
    const sourceRelativePath = outputLayers[pose];
    validateSourceLayerRelativePath(sourceRelativePath);

    return {
      pose,
      sourceRelativePath,
      targetPublicPath: productionImagePattern.replace(POSE_TOKEN, pose),
    };
  });

  return {
    batchId: sourcePixelBatch.batchId,
    itemId: sourcePixelBatch.itemId,
    slot: sourcePixelBatch.slot,
    partRole: sourcePixelBatch.partRole ?? null,
    productionImagePattern,
    canReplaceExistingProductionFiles: canReplaceExistingProductionFiles(manifestItem),
    copyOperations,
  };
}

export function applySourcePixelPromotionToManifest({
  manifest,
  itemId,
  productionImagePattern,
  contentHashesByPose,
}) {
  let itemWasUpdated = false;

  const items = (manifest.items ?? []).map((item) => {
    if (item.id !== itemId) {
      return item;
    }

    itemWasUpdated = true;
    return {
      ...item,
      sourceMode: PRODUCTION_SOURCE_MODE,
      approvalStatus: BLOCKED_STATUS,
      approvedForMixAndMatch: false,
      blockedReason: MANIFEST_APPROVAL_REQUIRED_REASON,
      parts: updatePrimaryImagePatternPart({
        contentHashesByPose,
        parts: item.parts ?? [],
        productionImagePattern,
      }),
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

export async function promoteCompanionSourcePixelExtraction({
  batchPath,
  manifestPath = DEFAULT_MANIFEST_PATH,
  copyLogPath = DEFAULT_COPY_LOG_PATH,
  projectRoot = PROJECT_ROOT,
}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedBatchPath = resolveProjectInputPath({
    inputPath: batchPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedManifestPath = resolveProjectInputPath({
    inputPath: manifestPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedCopyLogPath = resolveProjectInputPath({
    inputPath: copyLogPath,
    projectRoot: resolvedProjectRoot,
  });
  const sourcePixelBatch = JSON.parse(await readFile(resolvedBatchPath, 'utf8'));
  const manifest = JSON.parse(await readFile(resolvedManifestPath, 'utf8'));
  const plan = createSourcePixelPromotionPlan({
    manifest,
    sourcePixelBatch,
  });
  const contentHashesByPose = await copySourcePixelPromotionAssets({
    plan,
    projectRoot: resolvedProjectRoot,
  });
  const updatedManifest = applySourcePixelPromotionToManifest({
    manifest,
    itemId: plan.itemId,
    productionImagePattern: plan.productionImagePattern,
    contentHashesByPose,
  });

  await writeFile(resolvedManifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`, 'utf8');
  await appendSourcePixelPromotionCopyLog({
    contentHashesByPose,
    copyLogPath: resolvedCopyLogPath,
    plan,
  });

  return {
    itemId: plan.itemId,
    slot: plan.slot,
    batchId: plan.batchId,
    productionImagePattern: plan.productionImagePattern,
    contentHashesByPose,
  };
}

function validateApprovedSourcePixelBatch(sourcePixelBatch) {
  if (!isPlainObject(sourcePixelBatch)) {
    throw new Error('source-pixel batch must be a JSON object');
  }

  for (const fieldName of ['batchId', 'slot', 'itemId']) {
    if (typeof sourcePixelBatch[fieldName] !== 'string' || sourcePixelBatch[fieldName].length === 0) {
      throw new Error(`source-pixel batch ${fieldName} must be a non-empty string`);
    }
  }

  if (
    sourcePixelBatch.status !== PASS_STATUS ||
    sourcePixelBatch.productionCopyAllowed !== true ||
    sourcePixelBatch.fitResult?.status !== PASS_STATUS ||
    sourcePixelBatch.semanticGate?.status !== PASS_STATUS ||
    sourcePixelBatch.reviewGate?.status !== PASS_STATUS ||
    sourcePixelBatch.reviewGate?.productionCopyAllowed !== true ||
    sourcePixelBatch.reviewGate?.decision?.status !== APPROVED_FOR_PRODUCTION_COPY_STATUS
  ) {
    throw new Error('source-pixel batch must be production-copy approved before promotion');
  }

  const sourcePixelDeletionGate = sourcePixelBatch.sourcePixelDeletionGate;
  if (
    !isPlainObject(sourcePixelDeletionGate) ||
    sourcePixelDeletionGate.status !== PASS_STATUS ||
    sourcePixelDeletionGate.mismatchedPixelCount !== 0 ||
    sourcePixelDeletionGate.visibleWhereSourceTransparentPixelCount !== 0
  ) {
    throw new Error('source-pixel batch must have a passing source-pixel deletion gate before promotion');
  }

  if (!isPlainObject(sourcePixelBatch.outputLayers)) {
    throw new Error('source-pixel batch outputLayers must be an object');
  }

  const sourcePixelAnchorCoverageGate = sourcePixelBatch.sourcePixelAnchorCoverageGate;
  if (
    !isPlainObject(sourcePixelAnchorCoverageGate) ||
    sourcePixelAnchorCoverageGate.status !== PASS_STATUS ||
    sourcePixelAnchorCoverageGate.missingAnchorCount !== 0
  ) {
    throw new Error('source-pixel batch must have a passing source-pixel anchor coverage gate before promotion');
  }
}

async function copySourcePixelPromotionAssets({
  plan,
  projectRoot,
}) {
  const contentHashesByPose = {};

  for (const copyOperation of plan.copyOperations) {
    const sourcePath = resolveProjectInputPath({
      inputPath: copyOperation.sourceRelativePath,
      projectRoot,
    });
    const targetPath = publicPathToFilePath({
      projectRoot,
      publicPath: copyOperation.targetPublicPath,
    });
    const sourceContent = await readFile(sourcePath);
    const sourceHash = createSha256Hash(sourceContent);

    await mkdir(path.dirname(targetPath), { recursive: true });
    if (await fileExists(targetPath)) {
      const targetHash = createSha256Hash(await readFile(targetPath));
      if (targetHash !== sourceHash && !plan.canReplaceExistingProductionFiles) {
        throw new Error(`target production file already exists with different content: ${copyOperation.targetPublicPath}`);
      }

      if (targetHash !== sourceHash) {
        await writeFile(targetPath, sourceContent);
      }
    } else {
      await copyFile(sourcePath, targetPath);
    }

    contentHashesByPose[copyOperation.pose] = sourceHash;
  }

  return contentHashesByPose;
}

function updatePrimaryImagePatternPart({
  contentHashesByPose,
  parts,
  productionImagePattern,
}) {
  const primaryImagePatternPartIndex = parts.findIndex((part) => typeof part.imagePattern === 'string');

  if (primaryImagePatternPartIndex < 0) {
    throw new Error('manifest item has no imagePattern part to promote');
  }

  return parts.map((part, partIndex) => {
    if (partIndex !== primaryImagePatternPartIndex) {
      return part;
    }

    return {
      ...part,
      imagePattern: productionImagePattern,
      contentHash: createCombinedContentHash(contentHashesByPose),
      poseContentHashes: { ...contentHashesByPose },
    };
  });
}

async function appendSourcePixelPromotionCopyLog({
  contentHashesByPose,
  copyLogPath,
  plan,
}) {
  await mkdir(path.dirname(copyLogPath), { recursive: true });
  const copiedRows = plan.copyOperations
    .map((copyOperation) =>
      `| ${copyOperation.pose} | ${copyOperation.sourceRelativePath} | ${copyOperation.targetPublicPath} | ${contentHashesByPose[copyOperation.pose]} |`,
    )
    .join('\n');
  const logEntry = [
    `\n## ${new Date().toISOString()} source-pixel ${plan.slot}/${plan.itemId}`,
    '',
    '| pose | source | target | checksum |',
    '| --- | --- | --- | --- |',
    copiedRows,
    '',
  ].join('\n');

  await appendFile(copyLogPath, logEntry, 'utf8');
}

function createProductionImagePattern({ itemId, slot }) {
  return `/live2d/study-companion/layers-production/${assertSafePathSegment(slot, 'slot')}/${assertSafePathSegment(itemId, 'item')}/q-companion-{pose}.png`;
}

function canReplaceExistingProductionFiles(manifestItem) {
  return (
    manifestItem.sourceMode === PRODUCTION_SOURCE_MODE &&
    manifestItem.approvalStatus !== APPROVED_STATUS &&
    manifestItem.approvedForMixAndMatch !== true
  );
}

function assertSafePathSegment(value, fieldName) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/u.test(value ?? '')) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }

  return value;
}

function validateSourceLayerRelativePath(sourceRelativePath) {
  if (
    typeof sourceRelativePath !== 'string' ||
    sourceRelativePath.length === 0 ||
    path.isAbsolute(sourceRelativePath) ||
    /^[A-Za-z]:/u.test(sourceRelativePath) ||
    sourceRelativePath.includes('\\') ||
    sourceRelativePath.includes('..') ||
    sourceRelativePath.includes('?') ||
    sourceRelativePath.includes('#') ||
    !sourceRelativePath.startsWith(SOURCE_PIXEL_EXTRACTION_PREFIX) ||
    !sourceRelativePath.includes('/layers/') ||
    !sourceRelativePath.endsWith('.png')
  ) {
    throw new Error(`source layer must stay inside ${SOURCE_PIXEL_EXTRACTION_PREFIX}layers: ${sourceRelativePath}`);
  }
}

function publicPathToFilePath({ projectRoot, publicPath }) {
  validateProductionPublicPath(publicPath);
  const filePath = path.resolve(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\/+/u, ''));
  const studyCompanionPublicRoot = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion');

  if (!isPathInsideDirectory(filePath, studyCompanionPublicRoot)) {
    throw new Error(`production public path escapes study companion root: ${publicPath}`);
  }

  return filePath;
}

function validateProductionPublicPath(publicPath) {
  if (
    typeof publicPath !== 'string' ||
    !publicPath.startsWith(PUBLIC_ASSET_PREFIX) ||
    !publicPath.includes(PRODUCTION_LAYER_SEGMENT) ||
    publicPath.includes('..') ||
    publicPath.includes('\\') ||
    publicPath.includes('//') ||
    publicPath.includes('?') ||
    publicPath.includes('#') ||
    !publicPath.endsWith('.png')
  ) {
    throw new Error(`unsafe production asset path: ${publicPath}`);
  }
}

function resolveProjectInputPath({
  inputPath,
  projectRoot,
}) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error('input path must be a non-empty string');
  }

  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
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

function createCombinedContentHash(contentHashesByPose) {
  return createSha256Hash(Buffer.from(JSON.stringify(contentHashesByPose)));
}

function createSha256Hash(content) {
  return `${SHA256_PREFIX}${createHash('sha256').update(content).digest('hex')}`;
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--batch') {
      cliOptions.batchPath = argumentValue;
    } else if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--copy-log') {
      cliOptions.copyLogPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.batchPath) {
    throw new Error('--batch requires a value');
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const result = await promoteCompanionSourcePixelExtraction({
    batchPath: cliOptions.batchPath,
    manifestPath: cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH,
    copyLogPath: cliOptions.copyLogPath ?? DEFAULT_COPY_LOG_PATH,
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
