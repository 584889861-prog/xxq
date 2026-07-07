import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  'companion-source-pose-regeneration-queue.json',
);
const DEFAULT_OUTPUT_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'source-pose-imagegen-request-packages',
);
const DEFAULT_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-imagegen-request-packages-summary.json',
);
const SOURCE_POSE_CANDIDATE_ROOT = 'docs/superpowers/audits/source-pose-regeneration-candidates';
const WARDROBE_LAYER_CANDIDATE_ROOT = 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates';
const OUTFIT_SOURCE_ROOT = 'apps/web/public/live2d/study-companion/outfits';
const BASE_POSE_ROOT = 'apps/web/public/live2d/study-companion/base';
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const SAFE_BATCH_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const SHA256_PREFIX = 'sha256:';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const CANONICAL_IMAGE_SIZE = '1024x1024';
const AUDIT_SCHEMA_VERSION = 1;
const GENERATION_ROLE = 'source-pose-wardrobe-layer-edit';
const OPERATION_TYPE = 'source-pose-wardrobe-layer-edit';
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
const MODEL_CONFIG = {
  mode: 'pending-source-pose-image-edit-executor',
  requiredOutput: '1024x1024 transparent PNG RGBA sRGB wardrobe layer full canvas',
  imageInputRequired: true,
  sourceImageEditRequired: true,
  productionWriteAllowed: false,
};
const SOURCE_POSE_SAFETY_POLICY = {
  policyId: 'source-pose-wardrobe-layer-edit-v1',
  outputBoundary: 'draft transparent wardrobe and accessory layer only',
  fullOutfitSourceRole: 'confirmed-dressed-source-edit-target',
  basePoseRole: 'baseline-geometry-reference',
  wardrobeLayerOutputAllowed: true,
  sourcePixelExtractionAllowed: true,
  sourcePixelExtractionAllowedAfterSourceApprovalOnly: false,
  removeCharacterSubjectRequired: true,
  preserveSourceClothingPixelsRequired: true,
  backsideStructureHallucinationAllowed: false,
  productionCopyAllowed: false,
  manifestApprovalAllowed: false,
  nudeOrUndressedBaseGenerationAllowed: false,
  allowedGeometryReferences: ['neutral opaque base', 'opaque bodysuit reference', 'existing base pose art'],
  forbiddenOutputs: [
    'nude body',
    'undressed body',
    'underwear-only body',
    'transparent anatomy-only body',
    'skin-detail body reference',
    'new full-character generation',
    'redrawn outfit',
    'changed clothing texture',
    'changed pose',
    'changed perspective',
    'changed folds',
    'invented back collar',
    'invented back sleeve opening',
    'rear garment structure hallucination',
    'CSS repair preview',
    'Photoshop transform preview',
  ],
};
const BASE_NEGATIVE_PROMPT_TERMS = [
  'nude body',
  'undressed body',
  'underwear-only body',
  'transparent anatomy body',
  'skin detail reference body',
  'new full-character generation',
  'regenerated full character',
  'redrawn outfit',
  'changed clothing texture',
  'changed clothing color',
  'changed clothing pattern',
  'changed pose',
  'changed perspective',
  'changed folds',
  'changed wrinkles',
  'invented back collar',
  'invented back sleeve opening',
  'invented rear garment panel',
  'rear garment structure hallucination',
  'character subject remains',
  'skin pixels remain',
  'hair pixels remain',
  'segmentation mask output',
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
];

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createCompanionSourcePoseImagegenRequestPackages({
  queueDocument,
  batchDate = createDefaultBatchDate(),
  generatedAt = new Date().toISOString(),
} = {}) {
  validateQueueDocument(queueDocument);
  validateBatchDate(batchDate);
  const packages = queueDocument.queueItems.map((queueItem) => createRequestPackage({
    batchDate,
    queueDocument,
    queueItem,
  }));

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt,
    sourceQueuePath: queueDocument.sourceQueuePath ?? null,
    sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
    status: packages.length > 0 ? 'ready' : 'empty',
    totalPackageCount: packages.length,
    totalTaskCount: packages.reduce((totalTaskCount, requestPackage) => totalTaskCount + requestPackage.tasks.length, 0),
    generationContract: createGenerationContract(),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    packages,
  };
}

export async function writeCompanionSourcePoseImagegenRequestPackages({
  queueDocument,
  outputDirectory = DEFAULT_OUTPUT_DIRECTORY,
  summaryPath = DEFAULT_SUMMARY_PATH,
  batchDate = createDefaultBatchDate(),
  generatedAt,
} = {}) {
  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate,
    generatedAt,
  });
  const resolvedOutputDirectory = resolveProjectInputPath(outputDirectory);
  const packagePaths = [];

  await mkdir(resolvedOutputDirectory, { recursive: true });

  for (const requestPackage of result.packages) {
    const packageDirectory = path.join(resolvedOutputDirectory, requestPackage.batchId);
    const promptDirectory = path.join(packageDirectory, 'prompts');
    await mkdir(promptDirectory, { recursive: true });

    for (const task of requestPackage.tasks) {
      await writeFile(path.join(promptDirectory, `${task.pose}.positive.txt`), `${task.positivePrompt}\n`, 'utf8');
      await writeFile(path.join(promptDirectory, `${task.pose}.negative.txt`), `${task.negativePrompt}\n`, 'utf8');
    }

    await writeFile(
      path.join(packageDirectory, 'requests.jsonl'),
      `${requestPackage.tasks.map((task) => JSON.stringify(createJsonlRequest(task))).join('\n')}\n`,
      'utf8',
    );

    const packagePath = path.join(packageDirectory, 'request-package.json');
    await writeFile(packagePath, `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
    packagePaths.push(packagePath);
  }

  if (summaryPath) {
    const resolvedSummaryPath = resolveProjectInputPath(summaryPath);
    await mkdir(path.dirname(resolvedSummaryPath), { recursive: true });
    await writeFile(resolvedSummaryPath, `${JSON.stringify(createSummaryDocument({ packagePaths, result }), null, 2)}\n`, 'utf8');

    return {
      packagePaths,
      result,
      summaryPath: resolvedSummaryPath,
    };
  }

  return {
    packagePaths,
    result,
    summaryPath: null,
  };
}

export function createDefaultBatchDate(currentDate = new Date()) {
  return currentDate.toISOString().slice(0, 10);
}

function createRequestPackage({
  batchDate,
  queueDocument,
  queueItem,
}) {
  validateQueueItem(queueItem);
  const batchId = createBatchId({ batchDate, queueItem });
  const candidateOutputPath = createWardrobeLayerCandidateOutputPath(queueItem);
  const positivePrompt = createPositivePrompt({ queueItem, candidateOutputPath });
  const negativePrompt = createNegativePrompt(queueItem);
  const task = createTask({
    batchId,
    candidateOutputPath,
    negativePrompt,
    positivePrompt,
    queueItem,
  });
  const hashInputs = {
    batchId,
    sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
    sourceOutfitId: queueItem.sourceOutfitId,
    pose: queueItem.pose,
    currentSourceImagePath: queueItem.currentSourceImagePath,
    basePosePath: queueItem.basePosePath,
    sourcePoseCandidateOutputPath: queueItem.candidateOutputPath,
    candidateOutputPath,
    promptHash: task.promptHash,
    negativePromptHash: task.negativePromptHash,
    modelConfigHash: createSha256(JSON.stringify(MODEL_CONFIG)),
    outputHardSpecHash: createSha256(JSON.stringify(OUTPUT_HARD_SPEC)),
    safetyPolicyHash: createSha256(JSON.stringify(SOURCE_POSE_SAFETY_POLICY)),
  };

  return {
    generatedAt: new Date().toISOString(),
    batchId,
    sourceOutfitId: queueItem.sourceOutfitId,
    pose: queueItem.pose,
    operationType: OPERATION_TYPE,
    currentSourceImagePath: queueItem.currentSourceImagePath,
    basePosePath: queueItem.basePosePath,
    sourcePoseCandidateOutputPath: queueItem.candidateOutputPath,
    candidateOutputPath,
    outputPath: candidateOutputPath,
    outputHardSpec: structuredClone(queueItem.outputHardSpec ?? OUTPUT_HARD_SPEC),
    modelConfig: structuredClone(MODEL_CONFIG),
    generationContract: createGenerationContract(),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
    sourceQueue: {
      sourceMapPath: queueDocument.sourceMapPath ?? null,
      sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
      queueStatus: queueItem.status ?? null,
      blockedExtractionAction: queueItem.blockedExtractionAction ?? null,
      retryAction: queueItem.retryAction ?? null,
    },
    affectedItems: structuredClone(queueItem.affectedItems ?? []),
    tasks: [task],
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    nextAllowedActionAfterApproval:
      'review the transparent wardrobe layer candidate before any manual promotion outside this audit area',
    hashInputs,
    packageHash: createSha256(JSON.stringify(hashInputs)),
  };
}

function createTask({
  batchId,
  candidateOutputPath,
  negativePrompt,
  positivePrompt,
  queueItem,
}) {
  const promptHash = createSha256(positivePrompt);
  const negativePromptHash = createSha256(negativePrompt);
  const inputImages = createInputImages(queueItem);

  return {
    taskId: `${batchId}-${queueItem.pose}`,
    pose: queueItem.pose,
    generationRole: GENERATION_ROLE,
    outputRole: 'same-pose-transparent-wardrobe-layer',
    operationType: OPERATION_TYPE,
    generatorModeRequirement: 'image-to-image-edit-with-confirmed-dressed-source-target',
    imageSize: CANONICAL_IMAGE_SIZE,
    transparentOutputRequired: true,
    outputPath: candidateOutputPath,
    inputImages,
    referenceImages: inputImages,
    currentSourceImagePath: queueItem.currentSourceImagePath,
    basePosePath: queueItem.basePosePath,
    sourcePoseCandidateOutputPath: queueItem.candidateOutputPath,
    candidateOutputPath,
    positivePrompt,
    negativePrompt,
    promptHash,
    negativePromptHash,
    outputHardSpec: structuredClone(queueItem.outputHardSpec ?? OUTPUT_HARD_SPEC),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
    sourceImageEditContract: createSourceImageEditContract({ queueItem, candidateOutputPath }),
    sourcePixelPolicy: createSourcePixelPolicy(),
    inputEditTargetPath: queueItem.currentSourceImagePath,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    wardrobeLayerExtractionAllowed: true,
    postGenerationPipeline: {
      nextStep: 'review-transparent-wardrobe-layer-candidate',
      approvalRequiredBeforeNextStep: true,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    postGenerationGate: {
      requiredChecks: [
        '1024x1024 PNG RGBA transparent',
        'alpha bbox stays in the confirmed source clothing and accessory footprint',
        'no CSS, Photoshop transform, crop, resize, or runtime repair',
        'person subject removed from output',
        'clothing texture, pose, perspective, folds, wrinkles, and accessories unchanged',
        'no invented back collar, back sleeve opening, rear garment panel, or backside structure',
      ],
      sourcePixelExtractionAllowedAfterApprovalOnly: false,
    },
  };
}

function createInputImages(queueItem) {
  return [
    {
      path: queueItem.currentSourceImagePath,
      role: 'confirmed-dressed-source-edit-target',
      required: true,
      textureAuthority: true,
      outfitIdentityAuthority: true,
      geometryAuthority: true,
      editTarget: true,
      pixelAuthority: true,
      usage: 'edit this confirmed full dressed source image by removing the character subject and preserving only existing clothing and accessory pixels',
    },
    {
      path: queueItem.basePosePath,
      role: 'baseline-geometry-reference',
      required: true,
      textureAuthority: false,
      geometryAuthority: true,
      safeBodyReference: true,
      nudeOrUndressedBaseGenerationAllowed: false,
      usage: 'secondary reference for canvas, camera, scale, head line, feet line, body proportions, hand positions, and action only',
    },
  ];
}

function createPositivePrompt({ queueItem, candidateOutputPath }) {
  const affectedItemSummary = (queueItem.affectedItems ?? [])
    .map((affectedItem) => `${affectedItem.slot}/${affectedItem.itemId}`)
    .sort(compareAsciiStrings)
    .join(', ');

  return [
    'source-pose wardrobe layer image-to-image edit task.',
    `Source outfit: ${queueItem.sourceOutfitId}.`,
    `Pose: ${queueItem.pose}.`,
    `Affected future extraction items: ${affectedItemSummary || 'none'}.`,
    `Image 1 confirmed full dressed source image and edit target: ${queueItem.currentSourceImagePath}.`,
    `Image 2 baseline geometry reference: ${queueItem.basePosePath}.`,
    `Draft output path: ${candidateOutputPath}.`,
    'Use Image 1 as an already-confirmed character full outfit source; do not generate a new dressed character and do not reinterpret the design.',
    'Perform image-to-image edit only: remove the character subject, body, skin, hair, facial features, and anatomy from the output alpha.',
    'keep only the clothing and accessory layer that is already visible in Image 1, including outfit pieces, trims, bags, hats, bows, shoes, and carried accessories.',
    'do not repaint, reinterpret, redesign, or regenerate the outfit; preserve clothing texture, pose, perspective, folds, wrinkles, seams, trims, shadows, highlights, and accessories exactly.',
    'Keep Image 1 canvas, camera, scale, coordinates, pose, silhouette placement, and visible wardrobe geometry unchanged; Image 2 is only a baseline geometry reference if needed.',
    'Do not invent hidden or rear-facing garment details: no invented back collar, back sleeve opening, rear garment panel, or backside structure.',
    'Erase removed character areas to transparent alpha; do not fill them with imagined fabric, anatomy, background, shadow, white, checkerboard, or mask colors.',
    'Output a native 1024x1024 transparent PNG RGBA sRGB full canvas with no crop, resize, padding, white background, checkerboard, shadow, or UI frame.',
    'This is a draft audit wardrobe/accessory layer candidate only, not a production asset, manifest-approved asset, CSS repair preview, Photoshop transform preview, or layers-production file.',
  ].join('\n');
}

function createNegativePrompt(queueItem) {
  const sourceNegativePrompt = queueItem.promptContract?.negativePrompt;
  const negativePromptTerms = [
    ...BASE_NEGATIVE_PROMPT_TERMS,
    ...(typeof sourceNegativePrompt === 'string' && sourceNegativePrompt.length > 0
      ? sourceNegativePrompt.split(',').map((term) => term.trim()).filter(Boolean)
      : []),
  ];

  return [...new Set(negativePromptTerms)].join(', ');
}

function createSourceImageEditContract({ queueItem, candidateOutputPath }) {
  return {
    inputEditTargetPath: queueItem.currentSourceImagePath,
    baselineGeometryReferencePath: queueItem.basePosePath,
    sourcePoseCandidateOutputPath: queueItem.candidateOutputPath,
    candidateOutputPath,
    editOperation: 'remove-character-subject-keep-existing-wardrobe-and-accessories',
    preserveSourcePixelsOutsideCharacterRemoval: true,
    preserveTexturePosePerspectiveFolds: true,
    transparentRemovedSubjectRequired: true,
    outputHardSpec: structuredClone(queueItem.outputHardSpec ?? OUTPUT_HARD_SPEC),
  };
}

function createWardrobeLayerCandidateOutputPath(queueItem) {
  return `${WARDROBE_LAYER_CANDIDATE_ROOT}/${queueItem.sourceOutfitId}/q-companion-${queueItem.pose}.png`;
}

function createSourcePixelPolicy() {
  return {
    useConfirmedDressedSourceAsPixelAuthority: true,
    removeCharacterSubject: true,
    keepOnlyClothingAndAccessories: true,
    preserveClothingTexturePosePerspectiveFoldsWrinkles: true,
    noBacksideHallucination: true,
    noInventedBackCollar: true,
    noInventedBackSleeveOpening: true,
    noInventedRearGarmentPanel: true,
  };
}

function createGenerationContract() {
  return {
    operationType: OPERATION_TYPE,
    generationRole: GENERATION_ROLE,
    outputBoundary: 'draft transparent wardrobe and accessory layer candidate only',
    wardrobeLayerExtractionAllowed: true,
    sourcePixelExtractionAllowed: true,
    sourcePixelExtractionAllowedAfterSourceApprovalOnly: false,
    sourceImageEditRequired: true,
    removeCharacterSubjectRequired: true,
    preserveSourceClothingPixelsRequired: true,
    backsideStructureHallucinationAllowed: false,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    outputHardSpec: structuredClone(OUTPUT_HARD_SPEC),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
  };
}

function createJsonlRequest(task) {
  return {
    custom_id: task.taskId,
    method: 'POST',
    url: '/v1/images/generations',
    body: {
      operationType: task.operationType,
      generationRole: task.generationRole,
      prompt: task.positivePrompt,
      negativePrompt: task.negativePrompt,
      size: task.imageSize,
      transparentBackground: task.transparentOutputRequired,
      outputPath: task.outputPath,
      inputImages: task.inputImages,
      outputHardSpec: task.outputHardSpec,
      sourcePoseSafetyPolicy: task.sourcePoseSafetyPolicy,
    },
  };
}

function createSummaryDocument({ packagePaths, result }) {
  return {
    generatedAt: result.generatedAt,
    schemaVersion: result.schemaVersion,
    sourceQueuePath: result.sourceQueuePath,
    sourceQueueGeneratedAt: result.sourceQueueGeneratedAt,
    status: result.status,
    totalPackageCount: result.totalPackageCount,
    totalTaskCount: result.totalTaskCount,
    generationContract: result.generationContract,
    productionCopyAllowed: result.productionCopyAllowed,
    manifestApprovalAllowed: result.manifestApprovalAllowed,
    packages: result.packages.map((requestPackage, packageIndex) => ({
      batchId: requestPackage.batchId,
      sourceOutfitId: requestPackage.sourceOutfitId,
      pose: requestPackage.pose,
      operationType: requestPackage.operationType,
      outputPath: requestPackage.outputPath,
      taskCount: requestPackage.tasks.length,
      packagePath: normalizeMaybeProjectRelativePath(packagePaths[packageIndex]),
      requestJsonlPath: normalizeMaybeProjectRelativePath(path.join(path.dirname(packagePaths[packageIndex]), 'requests.jsonl')),
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    })),
  };
}

function createBatchId({ batchDate, queueItem }) {
  return `${batchDate}-source-pose-${queueItem.sourceOutfitId}-${queueItem.pose}-v001`;
}

function validateQueueDocument(queueDocument) {
  if (!isPlainObject(queueDocument) || !Array.isArray(queueDocument.queueItems)) {
    throw new Error('queueDocument.queueItems must be an array');
  }

  if (queueDocument.productionCopyAllowed === true || queueDocument.manifestApprovalAllowed === true) {
    throw new Error('source pose queue must not allow production copy or manifest approval');
  }
}

function validateQueueItem(queueItem) {
  if (!isPlainObject(queueItem)) {
    throw new Error('source pose queue item must be an object');
  }

  validateSafePathSegment('sourceOutfitId', queueItem.sourceOutfitId);
  validateSafePathSegment('pose', queueItem.pose);
  validateProjectRelativePathUnderRoot({
    fieldName: 'candidateOutputPath',
    pathValue: queueItem.candidateOutputPath,
    requiredRoot: SOURCE_POSE_CANDIDATE_ROOT,
  });
  validateProjectRelativePathUnderRoot({
    fieldName: 'currentSourceImagePath',
    pathValue: queueItem.currentSourceImagePath,
    requiredRoot: OUTFIT_SOURCE_ROOT,
  });
  validateProjectRelativePathUnderRoot({
    fieldName: 'basePosePath',
    pathValue: queueItem.basePosePath,
    requiredRoot: BASE_POSE_ROOT,
  });

  if (queueItem.productionCopyAllowed === true || queueItem.manifestApprovalAllowed === true) {
    throw new Error('source pose queue item must not allow production copy or manifest approval');
  }
}

function validateBatchDate(batchDate) {
  if (typeof batchDate !== 'string' || !SAFE_BATCH_DATE_PATTERN.test(batchDate)) {
    throw new Error('batchDate must use YYYY-MM-DD');
  }
}

function validateSafePathSegment(fieldName, value) {
  if (typeof value !== 'string' || value.length === 0 || !SAFE_PATH_SEGMENT_PATTERN.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function validateProjectRelativePathUnderRoot({
  fieldName,
  pathValue,
  requiredRoot,
}) {
  if (typeof pathValue !== 'string' || pathValue.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  if (path.isAbsolute(pathValue) || pathValue.includes('\\') || /^[a-z]+:/iu.test(pathValue)) {
    throw new Error(`${fieldName} must be a project-relative safe path`);
  }

  const normalizedPath = pathValue.split('/').filter(Boolean).join('/');

  if (normalizedPath.split('/').includes('..')) {
    throw new Error(`${fieldName} must not contain parent directory segments`);
  }

  const normalizedRoot = requiredRoot.split('/').filter(Boolean).join('/');
  if (normalizedPath !== normalizedRoot && !normalizedPath.startsWith(`${normalizedRoot}/`)) {
    throw new Error(`${fieldName} must stay under ${normalizedRoot}`);
  }

  const resolvedPath = path.resolve(PROJECT_ROOT, ...normalizedPath.split('/'));
  const resolvedRoot = path.resolve(PROJECT_ROOT, ...normalizedRoot.split('/'));
  if (!isPathInsideDirectory(resolvedPath, resolvedRoot)) {
    throw new Error(`${fieldName} resolves outside ${normalizedRoot}`);
  }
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
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function createSha256(value) {
  return `${SHA256_PREFIX}${createHash('sha256').update(String(value)).digest('hex')}`;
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

    if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--out-dir') {
      cliOptions.outputDirectory = argumentValue;
    } else if (argumentName === '--summary') {
      cliOptions.summaryPath = argumentValue;
    } else if (argumentName === '--batch-date') {
      cliOptions.batchDate = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const resolvedQueuePath = resolveProjectInputPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const queueDocument = await loadJsonFile(resolvedQueuePath);
  const writeResult = await writeCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    outputDirectory: cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY,
    summaryPath: cliOptions.summaryPath ?? DEFAULT_SUMMARY_PATH,
    batchDate: cliOptions.batchDate ?? createDefaultBatchDate(),
  });

  console.log(JSON.stringify({
    totalPackageCount: writeResult.result.totalPackageCount,
    totalTaskCount: writeResult.result.totalTaskCount,
    outputDirectory: normalizeMaybeProjectRelativePath(resolveProjectInputPath(cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY)),
    summaryPath: normalizeMaybeProjectRelativePath(writeResult.summaryPath),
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
