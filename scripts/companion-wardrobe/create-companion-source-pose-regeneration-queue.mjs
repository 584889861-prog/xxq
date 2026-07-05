import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_SOURCE_MAP_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-outfit-extraction-source-map.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-regeneration-queue.json',
);
const AUDIT_SCHEMA_VERSION = 1;
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const DEFAULT_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REGENERATION_STATUS = 'needs-pose-matched-full-outfit-source';
const BLOCKED_EXTRACTION_ACTION = 'source-pixel-extraction';
const RETRY_ACTION = 'regenerate-pose-matched-full-outfit-source-before-layer-extraction';
const OUTPUT_HARD_SPEC = {
  width: 1024,
  height: 1024,
  pngMode: 'RGBA',
  colorSpace: 'sRGB',
  background: 'transparent',
  noTrim: true,
  noCrop: true,
  noResize: true,
  noCoordinateShift: true,
};

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createCompanionSourcePoseRegenerationQueue({
  sourceMapDocument,
  sourceMapPath = null,
  generatedAt = new Date().toISOString(),
} = {}) {
  validateSourceMapDocument(sourceMapDocument);
  const poses = resolveSourceMapPoses(sourceMapDocument);
  const groupsBySourcePose = new Map();
  const sourceOutfitIds = new Set();
  const affectedItemIds = new Set();
  let failedItemPoseCount = 0;
  let passItemPoseCount = 0;
  let notInspectedItemPoseCount = 0;
  let skippedMissingSourceOutfitItemPoseCount = 0;

  for (const sourceMapItem of sourceMapDocument.items) {
    validateSourceMapItem(sourceMapItem);

    for (const poseRecord of sourceMapItem.poses ?? []) {
      validatePoseRecord(poseRecord);
      const pose = poseRecord.pose;
      const compatibility = poseRecord.poseGeometryCompatibility ?? { pose, status: 'not-inspected' };

      if (compatibility.status === 'pass') {
        passItemPoseCount += 1;
        continue;
      }

      if (compatibility.status === 'not-inspected') {
        notInspectedItemPoseCount += 1;
        continue;
      }

      if (compatibility.status !== 'fail') {
        continue;
      }

      failedItemPoseCount += 1;

      if (sourceMapItem.sourceOutfitId === null) {
        skippedMissingSourceOutfitItemPoseCount += 1;
        continue;
      }

      validateSafePathSegment('sourceOutfitId', sourceMapItem.sourceOutfitId);
      validateSafePathSegment('pose', pose);
      const groupKey = createSourcePoseGroupKey(sourceMapItem.sourceOutfitId, pose);
      const group = groupsBySourcePose.get(groupKey) ?? createQueueGroup({
        pose,
        poseRecord,
        sourceOutfitId: sourceMapItem.sourceOutfitId,
      });

      group.affectedItems.push(createAffectedItem({ compatibility, sourceMapItem }));
      groupsBySourcePose.set(groupKey, group);
      sourceOutfitIds.add(sourceMapItem.sourceOutfitId);
      affectedItemIds.add(createAffectedItemKey(sourceMapItem));
    }
  }

  const queueItems = [...groupsBySourcePose.values()]
    .map((group) => ({
      ...group,
      affectedItems: group.affectedItems.sort(compareAffectedItems),
    }))
    .sort(compareQueueItems);

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt,
    sourceMapPath,
    status: queueItems.length > 0 ? 'blocked-source-pose-regeneration-required' : 'empty',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    summary: createSummary({
      affectedItemCount: affectedItemIds.size,
      failedItemPoseCount,
      notInspectedItemPoseCount,
      passItemPoseCount,
      queueItems,
      skippedMissingSourceOutfitItemPoseCount,
      sourceOutfitCount: sourceOutfitIds.size,
      sourceMapDocument,
    }),
    generationContract: createGenerationContract(),
    queueItems,
    sourceOutfits: createSourceOutfitSummaries(queueItems),
    poses,
  };
}

export async function writeCompanionSourcePoseRegenerationQueue({
  sourceMapDocument,
  sourceMapPath = null,
  outputPath = DEFAULT_OUTPUT_PATH,
  generatedAt,
} = {}) {
  const queueDocument = createCompanionSourcePoseRegenerationQueue({
    sourceMapDocument,
    sourceMapPath: normalizeMaybeProjectRelativePath(resolveProjectInputPath(sourceMapPath ?? DEFAULT_SOURCE_MAP_PATH)),
    generatedAt,
  });
  const resolvedOutputPath = resolveProjectInputPath(outputPath);

  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  await writeFile(resolvedOutputPath, `${JSON.stringify(queueDocument, null, 2)}\n`, 'utf8');

  return {
    outputPath: resolvedOutputPath,
    queueDocument,
  };
}

function createQueueGroup({ pose, poseRecord, sourceOutfitId }) {
  return {
    sourceOutfitId,
    pose,
    status: REGENERATION_STATUS,
    currentSourceImagePath:
      poseRecord.fullOutfitSource?.path ??
      createCurrentSourceImagePath({ pose, sourceOutfitId }),
    basePosePath:
      poseRecord.basePose?.path ??
      createBasePosePath(pose),
    candidateOutputPath: createCandidateOutputPath({ pose, sourceOutfitId }),
    outputHardSpec: structuredClone(OUTPUT_HARD_SPEC),
    affectedItems: [],
    blockedExtractionAction: BLOCKED_EXTRACTION_ACTION,
    retryAction: RETRY_ACTION,
    promptContract: createPromptContract({ pose, sourceOutfitId }),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    nextAllowedActionAfterApproval:
      'run source-pixel extraction from this newly approved pose-matched full outfit source',
  };
}

function createAffectedItem({ compatibility, sourceMapItem }) {
  return {
    slot: sourceMapItem.slot,
    itemId: sourceMapItem.itemId,
    label: sourceMapItem.label ?? sourceMapItem.itemId,
    sourceMode: sourceMapItem.sourceMode ?? null,
    approvalStatus: sourceMapItem.approvalStatus ?? null,
    compatibility: normalizeCompatibility(compatibility),
  };
}

function normalizeCompatibility(compatibility) {
  return {
    pose: compatibility.pose ?? null,
    status: compatibility.status ?? null,
    tolerancePx: compatibility.tolerancePx ?? null,
    maximumAbsoluteDelta: compatibility.maximumAbsoluteDelta ?? null,
    bboxDelta: compatibility.bboxDelta ?? null,
    baseVisibleBBox: compatibility.baseVisibleBBox ?? null,
    fullOutfitVisibleBBox: compatibility.fullOutfitVisibleBBox ?? null,
    reason: compatibility.reason ?? null,
  };
}

function createSummary({
  affectedItemCount,
  failedItemPoseCount,
  notInspectedItemPoseCount,
  passItemPoseCount,
  queueItems,
  skippedMissingSourceOutfitItemPoseCount,
  sourceOutfitCount,
  sourceMapDocument,
}) {
  const sourceMapSummary = sourceMapDocument.summary ?? {};

  return {
    queueItemCount: queueItems.length,
    sourceOutfitCount,
    affectedItemCount,
    failedItemPoseCount,
    passItemPoseCount,
    notInspectedItemPoseCount,
    skippedMissingSourceOutfitItemPoseCount,
    sourceMapPoseGeometryCompatibilityPassCount:
      sourceMapSummary.poseGeometryCompatibilityPassCount ?? passItemPoseCount,
    sourceMapPoseGeometryCompatibilityFailCount:
      sourceMapSummary.poseGeometryCompatibilityFailCount ?? failedItemPoseCount,
    sourceMapPoseGeometryCompatibilityNotInspectedCount:
      sourceMapSummary.poseGeometryCompatibilityNotInspectedCount ?? notInspectedItemPoseCount,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}

function createGenerationContract() {
  return {
    action: RETRY_ACTION,
    outputBoundary: 'draft full-character source image candidate only',
    sourceImageRole: 'style-texture-and-outfit-identity-reference',
    basePoseRole: 'geometry-authority-safe-neutral-opaque-base',
    wardrobeLayerExtractionAllowed: false,
    sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    outputHardSpec: structuredClone(OUTPUT_HARD_SPEC),
    safetyPolicy: {
      nudeOrUndressedBaseGenerationAllowed: false,
      allowedGeometryReferences: ['neutral opaque base', 'opaque bodysuit reference', 'existing base pose art'],
      forbiddenOutputs: [
        'nude body',
        'undressed body',
        'underwear-only body',
        'transparent anatomy-only body',
        'skin-detail body reference',
        'isolated wardrobe layer',
        'CSS repair preview',
      ],
    },
  };
}

function createPromptContract({ pose, sourceOutfitId }) {
  const currentSourceImagePath = createCurrentSourceImagePath({ pose, sourceOutfitId });
  const basePosePath = createBasePosePath(pose);

  return {
    positivePrompt: [
      'full outfit source pose regeneration task.',
      `Source outfit: ${sourceOutfitId}. Pose: ${pose}.`,
      `Image 1 style and outfit identity reference: ${currentSourceImagePath}.`,
      `Image 2 geometry authority: ${basePosePath}.`,
      'Generate a new pose-matched full-character dressed source PNG for later wardrobe extraction; 这是姿态匹配的整装人物源图，不是衣物图层。',
      'Match Image 2 canvas, camera, scale, head line, feet line, hand positions, body proportions, and action exactly.',
      'Use Image 1 only for outfit identity, visible fabric style, color palette, accessories, hair identity, and cute lively character expression.',
      'Keep the result cute, lively, playful, and clearly different for this pose while preserving the same Q-version character identity.',
      'Use only neutral opaque base or existing base pose art as geometry authority; never generate nude, undressed, underwear-only, transparent anatomy, or skin-detail body references.',
      'Output a native 1024x1024 transparent PNG RGBA sRGB full canvas with no crop, resize, padding, white background, checkerboard, shadow, or UI frame.',
      'Do not create an isolated garment, empty clothing product, source-pixel extraction layer, Photoshop transform preview, CSS repair, or production asset.',
      'After this full outfit source passes pose geometry, run separate source-pixel extraction that removes the character and keeps only same-coordinate visible clothing pixels.',
    ].join('\n'),
    negativePrompt: [
      'nude body',
      'undressed body',
      'underwear-only body',
      'transparent anatomy body',
      'skin detail reference body',
      'standalone garment',
      'empty clothing product',
      'wardrobe layer output',
      'CSS repair',
      'Photoshop transform preview',
      'pose drift',
      'changed camera angle',
      'changed character proportions',
      'cropped canvas',
      'resized canvas',
      'white background',
      'checkerboard background',
      'shadow',
      'UI frame',
      'watermark',
      'source-free generation',
      'manifest approved asset',
      'production layer',
    ].join(', '),
  };
}

function createSourceOutfitSummaries(queueItems) {
  const summariesBySourceOutfitId = new Map();

  for (const queueItem of queueItems) {
    const summary = summariesBySourceOutfitId.get(queueItem.sourceOutfitId) ?? {
      sourceOutfitId: queueItem.sourceOutfitId,
      failingPoses: new Set(),
      affectedItemIds: new Set(),
      queueItemCount: 0,
    };

    summary.failingPoses.add(queueItem.pose);
    summary.queueItemCount += 1;
    for (const affectedItem of queueItem.affectedItems) {
      summary.affectedItemIds.add(affectedItem.itemId);
    }
    summariesBySourceOutfitId.set(queueItem.sourceOutfitId, summary);
  }

  return [...summariesBySourceOutfitId.values()]
    .map((summary) => ({
      sourceOutfitId: summary.sourceOutfitId,
      queueItemCount: summary.queueItemCount,
      failingPoses: [...summary.failingPoses].sort(compareAsciiStrings),
      affectedItemIds: [...summary.affectedItemIds].sort(compareAsciiStrings),
    }))
    .sort((leftSummary, rightSummary) => compareAsciiStrings(leftSummary.sourceOutfitId, rightSummary.sourceOutfitId));
}

function createCurrentSourceImagePath({ pose, sourceOutfitId }) {
  return `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${pose}.png`;
}

function createBasePosePath(pose) {
  return `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`;
}

function createCandidateOutputPath({ pose, sourceOutfitId }) {
  return `docs/superpowers/audits/source-pose-regeneration-candidates/${sourceOutfitId}/q-companion-${pose}.png`;
}

function resolveSourceMapPoses(sourceMapDocument) {
  const scopePoses = Array.isArray(sourceMapDocument.scope?.poses)
    ? sourceMapDocument.scope.poses
    : DEFAULT_POSES;

  return scopePoses.map((pose) => {
    validateSafePathSegment('pose', pose);
    return pose;
  });
}

function validateSourceMapDocument(sourceMapDocument) {
  if (!isPlainObject(sourceMapDocument) || !Array.isArray(sourceMapDocument.items)) {
    throw new Error('sourceMapDocument.items must be an array');
  }
}

function validateSourceMapItem(sourceMapItem) {
  if (!isPlainObject(sourceMapItem)) {
    throw new Error('source map item must be an object');
  }

  if (typeof sourceMapItem.itemId !== 'string' || sourceMapItem.itemId.length === 0) {
    throw new Error('source map itemId must be a non-empty string');
  }

  if (typeof sourceMapItem.slot !== 'string' || sourceMapItem.slot.length === 0) {
    throw new Error('source map slot must be a non-empty string');
  }

  if (sourceMapItem.sourceOutfitId !== null && sourceMapItem.sourceOutfitId !== undefined) {
    validateSafePathSegment('sourceOutfitId', sourceMapItem.sourceOutfitId);
  }
}

function validatePoseRecord(poseRecord) {
  if (!isPlainObject(poseRecord)) {
    throw new Error('source map pose record must be an object');
  }

  validateSafePathSegment('pose', poseRecord.pose);
}

function validateSafePathSegment(fieldName, value) {
  if (typeof value !== 'string' || value.length === 0 || !SAFE_PATH_SEGMENT_PATTERN.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function createSourcePoseGroupKey(sourceOutfitId, pose) {
  return `${sourceOutfitId}\u0000${pose}`;
}

function createAffectedItemKey(sourceMapItem) {
  return `${sourceMapItem.slot}\u0000${sourceMapItem.itemId}`;
}

function compareQueueItems(leftQueueItem, rightQueueItem) {
  return (
    compareAsciiStrings(leftQueueItem.sourceOutfitId, rightQueueItem.sourceOutfitId) ||
    compareAsciiStrings(leftQueueItem.pose, rightQueueItem.pose)
  );
}

function compareAffectedItems(leftItem, rightItem) {
  return (
    compareAsciiStrings(leftItem.slot, rightItem.slot) ||
    compareAsciiStrings(leftItem.itemId, rightItem.itemId)
  );
}

function compareAsciiStrings(leftValue, rightValue) {
  if (leftValue < rightValue) {
    return -1;
  }

  if (leftValue > rightValue) {
    return 1;
  }

  return 0;
}

function resolveProjectInputPath(inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(PROJECT_ROOT, inputPath);

  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function normalizeMaybeProjectRelativePath(filePath) {
  if (!filePath) {
    return filePath;
  }

  const resolvedPath = path.resolve(filePath);
  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    return filePath;
  }

  return path.relative(PROJECT_ROOT, resolvedPath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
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

    if (argumentName === '--source-map') {
      cliOptions.sourceMapPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const resolvedSourceMapPath = resolveProjectInputPath(cliOptions.sourceMapPath ?? DEFAULT_SOURCE_MAP_PATH);
  const sourceMapDocument = await loadJsonFile(resolvedSourceMapPath);
  const writeResult = await writeCompanionSourcePoseRegenerationQueue({
    sourceMapDocument,
    sourceMapPath: resolvedSourceMapPath,
    outputPath: cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH,
  });

  console.log(JSON.stringify({
    queueItemCount: writeResult.queueDocument.summary.queueItemCount,
    sourceOutfitCount: writeResult.queueDocument.summary.sourceOutfitCount,
    affectedItemCount: writeResult.queueDocument.summary.affectedItemCount,
    outputPath: normalizeMaybeProjectRelativePath(writeResult.outputPath),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
