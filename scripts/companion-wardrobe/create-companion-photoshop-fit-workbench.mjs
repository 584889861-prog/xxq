import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyWardrobeFitPose } from './verify-companion-wardrobe-fit.mjs';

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
const DEFAULT_VISUAL_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-queue.json',
);
const DEFAULT_VISUAL_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const DEFAULT_OUTPUT_ROOT = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'photoshop-fit-workbench',
);
const COMPANION_PUBLIC_DIRECTORY = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
);
const COMPANION_PUBLIC_ROOT = '/live2d/study-companion';
const CANONICAL_CANVAS_SIZE = 1024;
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PHOTOSHOP_SCRIPT_FILE_NAME = 'photoshop-fit-workbench.jsx';
const PHOTOSHOP_BATCH_FILE_NAME = 'photoshop-fit-workbench-input.json';
const PHOTOSHOP_RESULT_FILE_NAME = 'photoshop-fit-workbench-result.json';
const REVIEW_DIRECTORY_NAME = 'review';
const PROCESSED_LAYER_DIRECTORY_NAME = 'processed-layers';
const PSD_DIRECTORY_NAME = 'psd';
const LAYER_DIRECTORY_NAME = 'layers';
const EVIDENCE_RECHECK_STATUS = 'evidence-recheck';
const EVIDENCE_RECHECK_SOURCE = 'recheck-from-visual-evidence';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SCALE_RATIO_MINIMUM = 0.72;
const SCALE_RATIO_MAXIMUM = 1.38;
const TOP_TARGET_HORIZONTAL_MARGIN = 96;
const TOP_TARGET_NECK_TOP_MARGIN = 62;
const TOP_TARGET_WAIST_BOTTOM_MARGIN = 42;
const PRODUCTION_PNG_SOURCE_MODE = 'production-png';
const TARGET_BOUNDS_FIT_MODE = 'target-bounds-fit';
const SOURCE_COORDINATE_OVERLAY_MODE = 'source-coordinate-overlay';

const SLOT_TARGET_FACTORIES = {
  top: createTopTargetBounds,
  bottom: createBottomTargetBounds,
  legwear: createLegwearTargetBounds,
  shoes: createShoesTargetBounds,
  necklace: createNecklaceTargetBounds,
  jewelry: createJewelryTargetBounds,
  headwear: createHeadwearTargetBounds,
  hairAccessory: createHairAccessoryTargetBounds,
  accessory: createAccessoryTargetBounds,
};

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifestPath = resolveProjectInputPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const visualQueuePath = resolveProjectInputPath(cliOptions.visualQueuePath ?? DEFAULT_VISUAL_QUEUE_PATH);
  const visualEvidencePath = resolveProjectInputPath(cliOptions.visualEvidencePath ?? DEFAULT_VISUAL_EVIDENCE_PATH);
  const outputRoot = resolveProjectInputPath(cliOptions.outputRoot ?? DEFAULT_OUTPUT_ROOT);
  const requestedPhotoshopLayerRoot = cliOptions.photoshopLayerRoot
    ? resolveProjectInputPath(cliOptions.photoshopLayerRoot)
    : null;
  const manifest = await readJsonFile(manifestPath);
  const visualQueue = await readJsonFile(visualQueuePath);
  const visualEvidence = await readJsonFile(visualEvidencePath);
  const selectedQueueItem = selectVisualQueueItem({
    visualQueue,
    visualEvidence,
    manifest,
    itemId: cliOptions.itemId,
    slot: cliOptions.slot,
  });
  const manifestItem = selectManifestItem({
    manifest,
    itemId: selectedQueueItem.itemId,
    slot: selectedQueueItem.slot,
  });
  const batchDirectoryName = createSafeBatchDirectoryName(`${selectedQueueItem.slot}-${selectedQueueItem.itemId}`);
  const batchDirectoryPath = path.join(outputRoot, batchDirectoryName);
  const batchJsonPath = path.join(batchDirectoryPath, PHOTOSHOP_BATCH_FILE_NAME);
  const photoshopScriptPath = path.join(batchDirectoryPath, PHOTOSHOP_SCRIPT_FILE_NAME);
  const resultJsonPath = path.join(batchDirectoryPath, PHOTOSHOP_RESULT_FILE_NAME);
  const traceLogPath = path.join(batchDirectoryPath, 'photoshop-fit-workbench-trace.txt');
  const photoshopLayerOutputDirectory = resolvePhotoshopLayerOutputDirectory({
    batchDirectoryPath,
    requestedPhotoshopLayerRoot,
    selectedQueueItem,
  });
  const tasks = await createPhotoshopTasks({
    batchDirectoryPath,
    manifest,
    manifestItem,
    photoshopLayerOutputDirectory,
    savePsd: cliOptions.savePsd,
    selectedQueueItem,
  });
  const batch = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    projectRoot: PROJECT_ROOT,
    itemId: selectedQueueItem.itemId,
    slot: selectedQueueItem.slot,
    label: selectedQueueItem.label,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    resultJsonPath,
    traceLogPath,
    tasks,
  };

  await mkdir(batchDirectoryPath, { recursive: true });
  await mkdir(path.join(batchDirectoryPath, REVIEW_DIRECTORY_NAME), { recursive: true });
  await mkdir(path.join(batchDirectoryPath, LAYER_DIRECTORY_NAME), { recursive: true });
  if (cliOptions.savePsd) {
    await mkdir(path.join(batchDirectoryPath, PSD_DIRECTORY_NAME), { recursive: true });
  }

  await writeFile(batchJsonPath, `${JSON.stringify(batch, null, 2)}\n`, 'utf8');
  await writeFile(photoshopScriptPath, createPhotoshopJsx({ batch, batchJsonPath }), 'utf8');

  console.log(
    JSON.stringify(
      {
        status: 'ready',
        itemId: selectedQueueItem.itemId,
        slot: selectedQueueItem.slot,
        taskCount: tasks.length,
        batchJsonPath: normalizeProjectRelativePath(batchJsonPath),
        photoshopScriptPath: normalizeProjectRelativePath(photoshopScriptPath),
        resultJsonPath: normalizeProjectRelativePath(resultJsonPath),
        layerOutputDirectory: normalizeProjectRelativePath(photoshopLayerOutputDirectory),
      },
      null,
      2,
    ),
  );
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function selectVisualQueueItem({
  visualQueue,
  visualEvidence = { items: [] },
  manifest = { items: [] },
  itemId,
  slot,
}) {
  const visualQueueItems = visualQueue.items ?? visualQueue.queue ?? [];
  const matchingItems = visualQueueItems.filter((visualQueueItem) => {
    if (itemId && visualQueueItem.itemId !== itemId) {
      return false;
    }

    if (slot && visualQueueItem.slot !== slot) {
      return false;
    }

    return true;
  });

  if (matchingItems.length === 0) {
    const evidenceQueueItem = createVisualQueueItemFromEvidence({
      visualEvidence,
      manifest,
      itemId,
      slot,
    });

    if (evidenceQueueItem) {
      return evidenceQueueItem;
    }

    throw new Error(`no visual review queue item matched item=${itemId ?? '*'} slot=${slot ?? '*'}`);
  }

  if (matchingItems.length > 1 && !itemId) {
    throw new Error('more than one visual review queue item matched; pass --item to make the Photoshop batch explicit');
  }

  return matchingItems[0];
}

function createVisualQueueItemFromEvidence({
  visualEvidence,
  manifest,
  itemId,
  slot,
}) {
  if (!itemId || !slot) {
    return null;
  }

  const evidenceItem = (visualEvidence.items ?? []).find((candidateItem) => candidateItem.itemId === itemId);
  const manifestItem = manifest.items?.find((candidateItem) => candidateItem.id === itemId && candidateItem.slot === slot);

  if (!evidenceItem || !manifestItem) {
    return null;
  }

  const sourceImagePattern = manifestItem.parts
    ?.map((part) => part.imagePattern)
    .find((imagePattern) => typeof imagePattern === 'string');

  if (typeof sourceImagePattern !== 'string') {
    throw new Error(`manifest item ${slot}/${itemId} has no imagePattern`);
  }

  return {
    reviewId: `${slot}-${itemId}-visual-evidence-recheck`,
    itemId,
    slot,
    label: manifestItem.label ?? evidenceItem.label ?? itemId,
    status: EVIDENCE_RECHECK_STATUS,
    approvedForProduction: false,
    sourceReadinessState: EVIDENCE_RECHECK_SOURCE,
    blockers: normalizeEvidenceBlockers(evidenceItem),
    poses: REQUIRED_POSES,
    viewports: [],
    imagePaths: createPoseImagePaths(sourceImagePattern),
    checks: normalizeEvidenceCheckNames(evidenceItem.checks),
    evidenceRequired: {
      photoshopWorkbench: true,
      reviewer: true,
    },
  };
}

function normalizeEvidenceBlockers(evidenceItem) {
  if (Array.isArray(evidenceItem.rejectionReasons)) {
    return evidenceItem.rejectionReasons;
  }

  if (Array.isArray(evidenceItem.blockers)) {
    return evidenceItem.blockers;
  }

  return [];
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

function createPoseImagePaths(imagePattern) {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      imagePattern.replace('{pose}', pose),
    ]),
  );
}

function selectManifestItem({ manifest, itemId, slot }) {
  const manifestItem = manifest.items?.find((candidateItem) => candidateItem.id === itemId && candidateItem.slot === slot);

  if (!manifestItem) {
    throw new Error(`manifest item not found: ${slot}/${itemId}`);
  }

  return manifestItem;
}

async function createPhotoshopTasks({
  batchDirectoryPath,
  manifest,
  manifestItem,
  photoshopLayerOutputDirectory,
  savePsd,
  selectedQueueItem,
}) {
  const tasks = [];
  const sourceImagePattern = resolveSourceImagePattern({ manifestItem, selectedQueueItem });
  const targetBoundsFactory = SLOT_TARGET_FACTORIES[selectedQueueItem.slot];

  if (!targetBoundsFactory) {
    throw new Error(`slot "${selectedQueueItem.slot}" does not have a Photoshop target bounds factory`);
  }

  for (const pose of REQUIRED_POSES) {
    const poseAnchors = manifest.templateAnchors?.[pose];
    if (!poseAnchors) {
      throw new Error(`manifest is missing templateAnchors.${pose}`);
    }

    const sourcePublicPath = sourceImagePattern.replace('{pose}', pose);
    const sourceImagePath = resolvePublicAssetPath(sourcePublicPath);
    const sourceFitResult = await verifyWardrobeFitPose({
      manifest,
      pose,
      slot: selectedQueueItem.slot,
      imagePath: sourceImagePath,
      projectRoot: PROJECT_ROOT,
    });
    const sourceBounds = sourceFitResult.visibleBBox;

    if (!sourceBounds) {
      throw new Error(`${selectedQueueItem.slot}/${selectedQueueItem.itemId}/${pose} has no visible source bounds`);
    }

    const targetBounds = targetBoundsFactory(poseAnchors);
    const reviewGeometry = createPhotoshopReviewGeometry({
      manifestItem,
      sourceBounds,
      targetBounds,
    });
    const poseFileName = `q-companion-${pose}.png`;
    const posePsdFileName = `q-companion-${pose}.psd`;
    const layerOutputPath = createPhotoshopLayerOutputPath({
      layerOutputDirectory: photoshopLayerOutputDirectory,
      pose,
    });

    tasks.push({
      pose,
      canvas: {
        width: CANONICAL_CANVAS_SIZE,
        height: CANONICAL_CANVAS_SIZE,
      },
      anchors: poseAnchors,
      sourceBounds,
      baseImagePath: path.join(
        PROJECT_ROOT,
        'apps',
        'web',
        'public',
        'live2d',
        'study-companion',
        'base',
        `q-companion-base-${pose}.png`,
      ),
      sourceImagePath,
      layerOutputPath,
      reviewOutputPath: path.join(batchDirectoryPath, REVIEW_DIRECTORY_NAME, `q-companion-${pose}-overlay.png`),
      psdOutputPath: savePsd ? path.join(batchDirectoryPath, PSD_DIRECTORY_NAME, posePsdFileName) : null,
      targetBounds: reviewGeometry.targetBounds,
      transform: reviewGeometry.transform,
      photoshopReviewMode: reviewGeometry.mode,
      sourceFitStatus: sourceFitResult.status,
      sourceFitErrors: sourceFitResult.errors,
    });
  }

  return tasks;
}

function resolvePhotoshopLayerOutputDirectory({
  batchDirectoryPath,
  requestedPhotoshopLayerRoot = null,
  selectedQueueItem,
}) {
  const layerOutputDirectory = requestedPhotoshopLayerRoot
    ? path.join(requestedPhotoshopLayerRoot, selectedQueueItem.slot, selectedQueueItem.itemId)
    : path.join(batchDirectoryPath, PROCESSED_LAYER_DIRECTORY_NAME);
  const resolvedLayerOutputDirectory = path.resolve(layerOutputDirectory);

  if (isPathInsideDirectory(resolvedLayerOutputDirectory, COMPANION_PUBLIC_DIRECTORY)) {
    throw new Error('Photoshop processed layer output must stay outside runtime public assets');
  }

  return resolvedLayerOutputDirectory;
}

function createPhotoshopLayerOutputPath({ layerOutputDirectory, pose }) {
  return path.join(layerOutputDirectory, `q-companion-${pose}.png`);
}

function resolveSourceImagePattern({ manifestItem, selectedQueueItem }) {
  const manifestImagePattern = manifestItem.parts?.map((part) => part.imagePattern).find((imagePattern) => typeof imagePattern === 'string');

  if (manifestItem?.sourceMode === PRODUCTION_PNG_SOURCE_MODE) {
    if (typeof manifestImagePattern !== 'string') {
      throw new Error(`manifest item ${manifestItem.slot}/${manifestItem.id} has no imagePattern`);
    }

    return manifestImagePattern;
  }

  const queueImagePaths = selectedQueueItem.imagePaths ?? {};
  const queueFirstImagePath = REQUIRED_POSES.map((pose) => queueImagePaths[pose]).find(Boolean);

  if (typeof queueFirstImagePath === 'string') {
    return queueFirstImagePath.replace(/q-companion-(idle|correct|cheer|thinking)\.png$/, 'q-companion-{pose}.png');
  }

  if (typeof manifestImagePattern !== 'string') {
    throw new Error(`manifest item ${manifestItem.slot}/${manifestItem.id} has no imagePattern`);
  }

  return manifestImagePattern;
}

function createLayerTransform({ sourceBounds, targetBounds }) {
  const sourceWidth = sourceBounds.maximumX - sourceBounds.minimumX + 1;
  const sourceHeight = sourceBounds.maximumY - sourceBounds.minimumY + 1;
  const targetWidth = targetBounds.maximumX - targetBounds.minimumX + 1;
  const targetHeight = targetBounds.maximumY - targetBounds.minimumY + 1;
  const rawScaleX = targetWidth / sourceWidth;
  const rawScaleY = targetHeight / sourceHeight;
  const scaleX = clamp(rawScaleX, SCALE_RATIO_MINIMUM, SCALE_RATIO_MAXIMUM);
  const scaleY = clamp(rawScaleY, SCALE_RATIO_MINIMUM, SCALE_RATIO_MAXIMUM);
  const sourceCenterX = (sourceBounds.minimumX + sourceBounds.maximumX) / 2;
  const sourceCenterY = (sourceBounds.minimumY + sourceBounds.maximumY) / 2;
  const targetCenterX = (targetBounds.minimumX + targetBounds.maximumX) / 2;
  const targetCenterY = (targetBounds.minimumY + targetBounds.maximumY) / 2;

  return {
    mode: 'scale-about-center-then-translate',
    scaleXPercent: roundToPrecision(scaleX * 100, 4),
    scaleYPercent: roundToPrecision(scaleY * 100, 4),
    translateX: roundToPrecision(targetCenterX - sourceCenterX, 4),
    translateY: roundToPrecision(targetCenterY - sourceCenterY, 4),
    clampedScale: rawScaleX !== scaleX || rawScaleY !== scaleY,
  };
}

function createPhotoshopReviewGeometry({ manifestItem, sourceBounds, targetBounds }) {
  if (manifestItem?.sourceMode === PRODUCTION_PNG_SOURCE_MODE) {
    return {
      mode: SOURCE_COORDINATE_OVERLAY_MODE,
      targetBounds: { ...sourceBounds },
      transform: createSourceCoordinateOverlayTransform(),
    };
  }

  return {
    mode: TARGET_BOUNDS_FIT_MODE,
    targetBounds,
    transform: createLayerTransform({ sourceBounds, targetBounds }),
  };
}

function createSourceCoordinateOverlayTransform() {
  return {
    mode: SOURCE_COORDINATE_OVERLAY_MODE,
    scaleXPercent: 100,
    scaleYPercent: 100,
    translateX: 0,
    translateY: 0,
    clampedScale: false,
  };
}

function createTopTargetBounds(poseAnchors) {
  const shoulderLeft = requireAnchor(poseAnchors, 'shoulderLeft');
  const shoulderRight = requireAnchor(poseAnchors, 'shoulderRight');
  const neck = requireAnchor(poseAnchors, 'neck');
  const waist = requireAnchor(poseAnchors, 'waist');

  return clampBounds({
    minimumX: Math.min(shoulderLeft.x, shoulderRight.x) - TOP_TARGET_HORIZONTAL_MARGIN,
    minimumY: neck.y - TOP_TARGET_NECK_TOP_MARGIN,
    maximumX: Math.max(shoulderLeft.x, shoulderRight.x) + TOP_TARGET_HORIZONTAL_MARGIN,
    maximumY: waist.y + TOP_TARGET_WAIST_BOTTOM_MARGIN,
  });
}

function createBottomTargetBounds(poseAnchors) {
  const waist = requireAnchor(poseAnchors, 'waist');
  const hip = requireAnchor(poseAnchors, 'hip');
  const kneeLeft = requireAnchor(poseAnchors, 'kneeLeft');
  const kneeRight = requireAnchor(poseAnchors, 'kneeRight');

  return clampBounds({
    minimumX: Math.min(waist.x, hip.x, kneeLeft.x, kneeRight.x) - 138,
    minimumY: waist.y - 44,
    maximumX: Math.max(waist.x, hip.x, kneeLeft.x, kneeRight.x) + 138,
    maximumY: Math.max(hip.y, kneeLeft.y, kneeRight.y) + 46,
  });
}

function createLegwearTargetBounds(poseAnchors) {
  const kneeLeft = requireAnchor(poseAnchors, 'kneeLeft');
  const kneeRight = requireAnchor(poseAnchors, 'kneeRight');
  const ankleLeft = requireAnchor(poseAnchors, 'ankleLeft');
  const ankleRight = requireAnchor(poseAnchors, 'ankleRight');
  const footLeft = requireAnchor(poseAnchors, 'footLeft');
  const footRight = requireAnchor(poseAnchors, 'footRight');

  return clampBounds({
    minimumX: Math.min(kneeLeft.x, kneeRight.x, ankleLeft.x, ankleRight.x, footLeft.x, footRight.x) - 72,
    minimumY: Math.min(kneeLeft.y, kneeRight.y) - 36,
    maximumX: Math.max(kneeLeft.x, kneeRight.x, ankleLeft.x, ankleRight.x, footLeft.x, footRight.x) + 72,
    maximumY: Math.max(footLeft.y, footRight.y) + 18,
  });
}

function createShoesTargetBounds(poseAnchors) {
  const ankleLeft = requireAnchor(poseAnchors, 'ankleLeft');
  const ankleRight = requireAnchor(poseAnchors, 'ankleRight');
  const footLeft = requireAnchor(poseAnchors, 'footLeft');
  const footRight = requireAnchor(poseAnchors, 'footRight');

  return clampBounds({
    minimumX: Math.min(ankleLeft.x, ankleRight.x, footLeft.x, footRight.x) - 82,
    minimumY: Math.min(ankleLeft.y, ankleRight.y, footLeft.y, footRight.y) - 58,
    maximumX: Math.max(ankleLeft.x, ankleRight.x, footLeft.x, footRight.x) + 82,
    maximumY: Math.max(footLeft.y, footRight.y) + 38,
  });
}

function createNecklaceTargetBounds(poseAnchors) {
  const neck = requireAnchor(poseAnchors, 'neck');

  return clampBounds({
    minimumX: neck.x - 86,
    minimumY: neck.y - 42,
    maximumX: neck.x + 86,
    maximumY: neck.y + 92,
  });
}

function createJewelryTargetBounds(poseAnchors) {
  const handLeft = requireAnchor(poseAnchors, 'handLeft');
  const handRight = requireAnchor(poseAnchors, 'handRight');

  return clampBounds({
    minimumX: Math.min(handLeft.x, handRight.x) - 54,
    minimumY: Math.min(handLeft.y, handRight.y) - 48,
    maximumX: Math.max(handLeft.x, handRight.x) + 54,
    maximumY: Math.max(handLeft.y, handRight.y) + 48,
  });
}

function createHeadwearTargetBounds(poseAnchors) {
  const head = requireAnchor(poseAnchors, 'head');

  return clampBounds({
    minimumX: head.x - 176,
    minimumY: head.y - 176,
    maximumX: head.x + 176,
    maximumY: head.y + 86,
  });
}

function createHairAccessoryTargetBounds(poseAnchors) {
  const head = requireAnchor(poseAnchors, 'head');

  return clampBounds({
    minimumX: head.x - 152,
    minimumY: head.y - 142,
    maximumX: head.x + 172,
    maximumY: head.y + 58,
  });
}

function createAccessoryTargetBounds(poseAnchors) {
  const handLeft = requireAnchor(poseAnchors, 'handLeft');
  const handRight = requireAnchor(poseAnchors, 'handRight');
  const waist = requireAnchor(poseAnchors, 'waist');
  const hip = requireAnchor(poseAnchors, 'hip');

  return clampBounds({
    minimumX: Math.min(handLeft.x, handRight.x, waist.x, hip.x) - 116,
    minimumY: Math.min(handLeft.y, handRight.y, waist.y) - 112,
    maximumX: Math.max(handLeft.x, handRight.x, waist.x, hip.x) + 116,
    maximumY: Math.max(handLeft.y, handRight.y, hip.y) + 112,
  });
}

function requireAnchor(poseAnchors, anchorName) {
  const anchor = poseAnchors?.[anchorName];

  if (!Number.isFinite(anchor?.x) || !Number.isFinite(anchor?.y)) {
    throw new Error(`missing pose anchor: ${anchorName}`);
  }

  return anchor;
}

function clampBounds(bounds) {
  return {
    minimumX: clamp(Math.round(bounds.minimumX), 0, CANONICAL_CANVAS_SIZE - 1),
    minimumY: clamp(Math.round(bounds.minimumY), 0, CANONICAL_CANVAS_SIZE - 1),
    maximumX: clamp(Math.round(bounds.maximumX), 0, CANONICAL_CANVAS_SIZE - 1),
    maximumY: clamp(Math.round(bounds.maximumY), 0, CANONICAL_CANVAS_SIZE - 1),
  };
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function roundToPrecision(value, precision) {
  const multiplier = 10 ** precision;
  return Math.round(value * multiplier) / multiplier;
}

function resolvePublicAssetPath(publicPath) {
  if (!publicPath.startsWith(COMPANION_PUBLIC_ROOT)) {
    throw new Error(`public asset path must start with ${COMPANION_PUBLIC_ROOT}: ${publicPath}`);
  }

  return resolveProjectInputPath(path.join(PROJECT_ROOT, 'apps', 'web', 'public', publicPath.slice(1)));
}

function createSafeBatchDirectoryName(value) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '-');
}

function createPhotoshopJsx({ batch, batchJsonPath }) {
  const escapedBatchJsonPath = toPhotoshopPath(batchJsonPath);
  const escapedFallbackTraceLogPath = toPhotoshopPath(path.join(path.dirname(batchJsonPath), 'photoshop-fit-workbench-trace.txt'));
  const embeddedBatch = normalizePhotoshopBatch(batch);

  return `#target photoshop
app.displayDialogs = DialogModes.NO;

var BATCH_JSON_PATH = ${JSON.stringify(escapedBatchJsonPath)};
var FALLBACK_TRACE_LOG_PATH = ${JSON.stringify(escapedFallbackTraceLogPath)};
var photoshopBatch = ${JSON.stringify(embeddedBatch, null, 2)};
var ORIGINAL_RULER_UNITS = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;

function readTextFile(filePath) {
  var inputFile = File(filePath);
  inputFile.encoding = "UTF8";
  if (!inputFile.open("r")) {
    throw new Error("Cannot open file: " + filePath);
  }
  var content = inputFile.read();
  inputFile.close();
  return content;
}

function writeTextFile(filePath, content) {
  ensureParentFolder(filePath);
  var outputFile = File(filePath);
  outputFile.encoding = "UTF8";
  if (!outputFile.open("w")) {
    throw new Error("Cannot write file: " + filePath);
  }
  outputFile.write(content);
  outputFile.close();
}

function appendTrace(message) {
  var targetPath = FALLBACK_TRACE_LOG_PATH;
  if (typeof photoshopBatch !== "undefined" && photoshopBatch && photoshopBatch.traceLogPath) {
    targetPath = photoshopBatch.traceLogPath;
  }
  ensureParentFolder(targetPath);
  var traceFile = File(targetPath);
  traceFile.encoding = "UTF8";
  if (traceFile.open("a")) {
    traceFile.writeln(createIsoTimestamp() + " " + message);
    traceFile.close();
  }
}

function resetTrace() {
  var targetPath = FALLBACK_TRACE_LOG_PATH;
  if (typeof photoshopBatch !== "undefined" && photoshopBatch && photoshopBatch.traceLogPath) {
    targetPath = photoshopBatch.traceLogPath;
  }
  ensureParentFolder(targetPath);
  var traceFile = File(targetPath);
  traceFile.encoding = "UTF8";
  if (traceFile.open("w")) {
    traceFile.write("");
    traceFile.close();
  }
}

function parseJson(text) {
  return eval("(" + text + ")");
}

function stringifyJson(value, indentLevel) {
  var indent = indentLevel || 0;
  var nextIndent = indent + 2;
  var padding = createPadding(indent);
  var nextPadding = createPadding(nextIndent);

  if (value === null) {
    return "null";
  }

  if (typeof value === "string") {
    return quoteJsonString(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value instanceof Array) {
    if (value.length === 0) {
      return "[]";
    }
    var arrayItems = [];
    for (var arrayIndex = 0; arrayIndex < value.length; arrayIndex += 1) {
      arrayItems.push(nextPadding + stringifyJson(value[arrayIndex], nextIndent));
    }
    return "[\\n" + arrayItems.join(",\\n") + "\\n" + padding + "]";
  }

  var objectItems = [];
  for (var key in value) {
    if (value.hasOwnProperty(key) && typeof value[key] !== "undefined") {
      objectItems.push(nextPadding + quoteJsonString(key) + ": " + stringifyJson(value[key], nextIndent));
    }
  }

  if (objectItems.length === 0) {
    return "{}";
  }

  return "{\\n" + objectItems.join(",\\n") + "\\n" + padding + "}";
}

function quoteJsonString(value) {
  var backslash = String.fromCharCode(92);
  var doubleQuote = String.fromCharCode(34);
  var text = String(value);
  text = text.split(backslash).join(backslash + backslash);
  text = text.split(doubleQuote).join(backslash + doubleQuote);
  text = text.split(String.fromCharCode(13)).join(backslash + "r");
  text = text.split(String.fromCharCode(10)).join(backslash + "n");
  text = text.split(String.fromCharCode(9)).join(backslash + "t");
  return doubleQuote + text + doubleQuote;
}

function createPadding(length) {
  var padding = "";
  for (var paddingIndex = 0; paddingIndex < length; paddingIndex += 1) {
    padding += " ";
  }
  return padding;
}

function createIsoTimestamp() {
  var date = new Date();
  return date.getUTCFullYear() + "-"
    + padTimestampPart(date.getUTCMonth() + 1) + "-"
    + padTimestampPart(date.getUTCDate()) + "T"
    + padTimestampPart(date.getUTCHours()) + ":"
    + padTimestampPart(date.getUTCMinutes()) + ":"
    + padTimestampPart(date.getUTCSeconds()) + "Z";
}

function padTimestampPart(value) {
  return value < 10 ? "0" + value : String(value);
}

function ensureParentFolder(filePath) {
  var parentFolder = File(filePath).parent;
  if (!parentFolder.exists) {
    parentFolder.create();
  }
}

function createColor(red, green, blue) {
  var color = new SolidColor();
  color.rgb.red = red;
  color.rgb.green = green;
  color.rgb.blue = blue;
  return color;
}

function createDocument(task, documentName) {
  return app.documents.add(
    UnitValue(task.canvas.width, "px"),
    UnitValue(task.canvas.height, "px"),
    72,
    documentName,
    NewDocumentMode.RGB,
    DocumentFill.TRANSPARENT,
    1,
    BitsPerChannelType.EIGHT
  );
}

function importImageAsLayer(targetDocument, imagePath, layerName, opacity) {
  appendTrace("open image " + layerName + " " + imagePath);
  var sourceDocument = app.open(File(imagePath));
  sourceDocument.activeLayer.name = layerName;
  appendTrace("duplicate layer " + layerName);
  sourceDocument.activeLayer.duplicate(targetDocument, ElementPlacement.PLACEATBEGINNING);
  sourceDocument.close(SaveOptions.DONOTSAVECHANGES);
  app.activeDocument = targetDocument;
  var importedLayer = targetDocument.activeLayer;
  importedLayer.name = layerName;
  if (opacity !== null && opacity !== undefined) {
    importedLayer.opacity = opacity;
  }
  return importedLayer;
}

function transformLayer(document, layer, transform) {
  appendTrace("transform " + layer.name + " scale=" + transform.scaleXPercent + "," + transform.scaleYPercent + " translate=" + transform.translateX + "," + transform.translateY);
  app.activeDocument = document;
  document.activeLayer = layer;
  layer.resize(transform.scaleXPercent, transform.scaleYPercent, AnchorPosition.MIDDLECENTER);
  layer.translate(UnitValue(transform.translateX, "px"), UnitValue(transform.translateY, "px"));
}

function fillRectangle(document, left, top, right, bottom, color, opacity) {
  document.selection.select([
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom]
  ]);
  document.selection.fill(color, ColorBlendMode.NORMAL, opacity, false);
  document.selection.deselect();
}

function drawBounds(document, bounds, color, opacity, width) {
  fillRectangle(document, bounds.minimumX, bounds.minimumY, bounds.maximumX, bounds.minimumY + width, color, opacity);
  fillRectangle(document, bounds.minimumX, bounds.maximumY - width, bounds.maximumX, bounds.maximumY, color, opacity);
  fillRectangle(document, bounds.minimumX, bounds.minimumY, bounds.minimumX + width, bounds.maximumY, color, opacity);
  fillRectangle(document, bounds.maximumX - width, bounds.minimumY, bounds.maximumX, bounds.maximumY, color, opacity);
}

function drawAnchorCross(document, anchor, color, opacity) {
  var armLength = 10;
  var lineWidth = 2;
  fillRectangle(document, anchor.x - armLength, anchor.y - lineWidth, anchor.x + armLength, anchor.y + lineWidth, color, opacity);
  fillRectangle(document, anchor.x - lineWidth, anchor.y - armLength, anchor.x + lineWidth, anchor.y + armLength, color, opacity);
}

function addGuideLayer(document, task) {
  app.activeDocument = document;
  var guideLayer = document.artLayers.add();
  guideLayer.name = "fit-guides source-cyan target-orange anchors-red";
  var sourceColor = createColor(0, 190, 255);
  var targetColor = createColor(255, 138, 0);
  var anchorColor = createColor(255, 40, 60);
  drawBounds(document, task.sourceBounds, sourceColor, 75, 3);
  drawBounds(document, task.targetBounds, targetColor, 85, 3);
  for (var anchorName in task.anchors) {
    if (task.anchors.hasOwnProperty(anchorName)) {
      drawAnchorCross(document, task.anchors[anchorName], anchorColor, 82);
    }
  }
  guideLayer.opacity = 88;
  return guideLayer;
}

function savePng(document, outputPath) {
  appendTrace("save png " + outputPath);
  ensureParentFolder(outputPath);
  var pngOptions = new PNGSaveOptions();
  document.saveAs(File(outputPath), pngOptions, true, Extension.LOWERCASE);
}

function savePsd(document, outputPath) {
  appendTrace("save psd " + outputPath);
  ensureParentFolder(outputPath);
  var psdOptions = new PhotoshopSaveOptions();
  psdOptions.layers = true;
  document.saveAs(File(outputPath), psdOptions, true, Extension.LOWERCASE);
}

function processLayerTask(task) {
  appendTrace("start task " + task.pose);
  var layerDocument = createDocument(task, "layer-" + task.pose);
  var processedLayer = importImageAsLayer(layerDocument, task.sourceImagePath, "processed-" + task.pose, 100);
  transformLayer(layerDocument, processedLayer, task.transform);
  savePng(layerDocument, task.layerOutputPath);
  layerDocument.close(SaveOptions.DONOTSAVECHANGES);

  var reviewDocument = createDocument(task, "review-" + task.pose);
  importImageAsLayer(reviewDocument, task.baseImagePath, "base-" + task.pose, 62);
  var reviewLayer = importImageAsLayer(reviewDocument, task.sourceImagePath, "processed-" + task.pose, 100);
  transformLayer(reviewDocument, reviewLayer, task.transform);
  addGuideLayer(reviewDocument, task);
  savePng(reviewDocument, task.reviewOutputPath);
  if (task.psdOutputPath) {
    savePsd(reviewDocument, task.psdOutputPath);
  }
  reviewDocument.close(SaveOptions.DONOTSAVECHANGES);

  appendTrace("finish task " + task.pose);
  return {
    pose: task.pose,
    layerOutputPath: task.layerOutputPath,
    reviewOutputPath: task.reviewOutputPath,
    psdOutputPath: task.psdOutputPath,
    transform: task.transform
  };
}

var processedTasks = [];
resetTrace();
try {
  appendTrace("start embedded batch " + photoshopBatch.slot + "/" + photoshopBatch.itemId + " tasks=" + photoshopBatch.tasks.length);
  for (var taskIndex = 0; taskIndex < photoshopBatch.tasks.length; taskIndex += 1) {
    processedTasks.push(processLayerTask(photoshopBatch.tasks[taskIndex]));
  }
  writeTextFile(photoshopBatch.resultJsonPath, stringifyJson({
    status: "pass",
    generatedAt: createIsoTimestamp(),
    itemId: photoshopBatch.itemId,
    slot: photoshopBatch.slot,
    processedTaskCount: processedTasks.length,
    tasks: processedTasks
  }, 0));
} catch (error) {
  appendTrace("failed " + String(error));
  if (photoshopBatch && photoshopBatch.resultJsonPath) {
    try {
      writeTextFile(photoshopBatch.resultJsonPath, stringifyJson({
        status: "fail",
        generatedAt: createIsoTimestamp(),
        itemId: photoshopBatch.itemId,
        slot: photoshopBatch.slot,
        message: String(error),
        processedTaskCount: processedTasks.length,
        tasks: processedTasks
      }, 0));
    } catch (writeError) {
      appendTrace("failed to write result " + String(writeError));
    }
  }
  throw error;
} finally {
  app.preferences.rulerUnits = ORIGINAL_RULER_UNITS;
}
`;
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (argumentName === '--save-psd') {
      options.savePsd = true;
      continue;
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--item') {
      options.itemId = argumentValue;
    } else if (argumentName === '--slot') {
      options.slot = argumentValue;
    } else if (argumentName === '--manifest') {
      options.manifestPath = argumentValue;
    } else if (argumentName === '--visual-queue') {
      options.visualQueuePath = argumentValue;
    } else if (argumentName === '--visual-evidence') {
      options.visualEvidencePath = argumentValue;
    } else if (argumentName === '--out-dir') {
      options.outputRoot = argumentValue;
    } else if (argumentName === '--photoshop-layer-root') {
      options.photoshopLayerRoot = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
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

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
}

function toPhotoshopPath(filePath) {
  return path.resolve(filePath).split(path.sep).join('/');
}

function normalizePhotoshopBatch(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => normalizePhotoshopBatch(entry));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => {
        if (typeof entryValue === 'string' && key.endsWith('Path')) {
          return [key, toPhotoshopPath(entryValue)];
        }

        return [key, normalizePhotoshopBatch(entryValue)];
      }),
    );
  }

  return value;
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

export {
  createLayerTransform,
  createPhotoshopReviewGeometry,
  createPhotoshopLayerOutputPath,
  resolvePhotoshopLayerOutputDirectory,
  resolveSourceImagePattern,
  createTopTargetBounds,
  createPhotoshopJsx,
  selectVisualQueueItem,
  parseCliOptions,
  SUCCESS_EXIT_CODE,
  FAILURE_EXIT_CODE,
};
