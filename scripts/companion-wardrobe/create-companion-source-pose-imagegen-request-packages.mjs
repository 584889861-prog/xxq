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
const OUTFIT_SOURCE_ROOT = 'apps/web/public/live2d/study-companion/outfits';
const BASE_POSE_ROOT = 'apps/web/public/live2d/study-companion/base';
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const SAFE_BATCH_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const SHA256_PREFIX = 'sha256:';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const CANONICAL_IMAGE_SIZE = '1024x1024';
const AUDIT_SCHEMA_VERSION = 1;
const GENERATION_ROLE = 'full-outfit-source-pose-regeneration';
const OPERATION_TYPE = 'full-outfit-source-pose-regeneration';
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
  mode: 'pending-source-pose-imagegen-executor',
  requiredOutput: '1024x1024 transparent PNG RGBA sRGB full canvas',
  imageInputRequired: true,
  productionWriteAllowed: false,
};
const SOURCE_POSE_SAFETY_POLICY = {
  policyId: 'full-outfit-source-pose-regeneration-v1',
  outputBoundary: 'draft full-character dressed source image only',
  fullOutfitSourceRole: 'style-texture-and-outfit-identity-reference',
  basePoseRole: 'geometry-authority-safe-neutral-opaque-base',
  wardrobeLayerOutputAllowed: false,
  sourcePixelExtractionAllowed: false,
  sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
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
    'isolated wardrobe layer',
    'CSS repair preview',
    'Photoshop transform preview',
  ],
};
const ACTION_GUIDANCE_BY_POSE = {
  idle: 'Idle action: relaxed cute stance, slight side turn, gentle hand motion, natural weight shift, not a stiff copied standing pose.',
  correct: 'Correct action: light happy confirmation gesture, small fist or nodding energy, cheerful forward lean, no blocking the study UI.',
  cheer: 'Cheer action: lively celebratory raise, jump-like energy, sleeves, skirt, bag, hat, and hair accessories follow the body motion.',
  thinking: 'Thinking action: thoughtful head tilt, chin-resting mood, small inward step, focused and cute without covering the answer area.',
};
const BASE_NEGATIVE_PROMPT_TERMS = [
  'nude body',
  'undressed body',
  'underwear-only body',
  'transparent anatomy body',
  'skin detail reference body',
  'standalone garment',
  'empty clothing product',
  'wardrobe layer output',
  'source-pixel cutout',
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
  const positivePrompt = createPositivePrompt(queueItem);
  const negativePrompt = createNegativePrompt(queueItem);
  const task = createTask({
    batchId,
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
    candidateOutputPath: queueItem.candidateOutputPath,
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
    candidateOutputPath: queueItem.candidateOutputPath,
    outputPath: queueItem.candidateOutputPath,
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
      'replace or approve the pose-matched full outfit source candidate, then rerun source-pixel extraction packages',
    hashInputs,
    packageHash: createSha256(JSON.stringify(hashInputs)),
  };
}

function createTask({
  batchId,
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
    outputRole: 'pose-matched-full-outfit-source',
    operationType: OPERATION_TYPE,
    generatorModeRequirement: 'native-transparent-image-generation-with-two-image-references',
    imageSize: CANONICAL_IMAGE_SIZE,
    transparentOutputRequired: true,
    outputPath: queueItem.candidateOutputPath,
    inputImages,
    referenceImages: inputImages,
    currentSourceImagePath: queueItem.currentSourceImagePath,
    basePosePath: queueItem.basePosePath,
    candidateOutputPath: queueItem.candidateOutputPath,
    positivePrompt,
    negativePrompt,
    promptHash,
    negativePromptHash,
    outputHardSpec: structuredClone(queueItem.outputHardSpec ?? OUTPUT_HARD_SPEC),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    wardrobeLayerExtractionAllowed: false,
    postGenerationPipeline: {
      nextStep: 'source-pixel-extraction-after-source-approval',
      approvalRequiredBeforeNextStep: true,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    postGenerationGate: {
      requiredChecks: [
        '1024x1024 PNG RGBA transparent',
        'alpha bbox matches base pose geometry tolerance',
        'no CSS, Photoshop transform, crop, resize, or runtime repair',
        'safe dressed full-character source only',
        'not a wardrobe layer and not a source-pixel cutout',
      ],
      sourcePixelExtractionAllowedAfterApprovalOnly: true,
    },
  };
}

function createInputImages(queueItem) {
  return [
    {
      path: queueItem.currentSourceImagePath,
      role: 'style-texture-and-outfit-identity-reference',
      required: true,
      textureAuthority: true,
      outfitIdentityAuthority: true,
      geometryAuthority: false,
      editTarget: false,
      usage: 'read outfit identity, fabric style, palette, accessories, hair identity, and character expression only',
    },
    {
      path: queueItem.basePosePath,
      role: 'geometry-authority-safe-neutral-opaque-base',
      required: true,
      textureAuthority: false,
      geometryAuthority: true,
      safeBodyReference: true,
      nudeOrUndressedBaseGenerationAllowed: false,
      usage: 'lock canvas, camera, scale, head line, feet line, body proportions, hand positions, and action',
    },
  ];
}

function createPositivePrompt(queueItem) {
  const affectedItemSummary = (queueItem.affectedItems ?? [])
    .map((affectedItem) => `${affectedItem.slot}/${affectedItem.itemId}`)
    .sort(compareAsciiStrings)
    .join(', ');
  const actionGuidance = ACTION_GUIDANCE_BY_POSE[queueItem.pose] ?? 'Use a cute, lively, non-stiff pose matching the safe base geometry exactly.';

  return [
    'full outfit source pose regeneration task.',
    `Source outfit: ${queueItem.sourceOutfitId}.`,
    `Pose: ${queueItem.pose}.`,
    `Affected future extraction items: ${affectedItemSummary || 'none'}.`,
    `Image 1 style and outfit identity reference: ${queueItem.currentSourceImagePath}.`,
    `Image 2 geometry authority: ${queueItem.basePosePath}.`,
    `Draft output path: ${queueItem.candidateOutputPath}.`,
    'Generate a pose-matched full-character dressed source PNG for later wardrobe extraction; 这是姿态匹配的整装人物源图，不是衣物图层。',
    'This is a full dressed character source image candidate, not an isolated garment, not a source-pixel extraction, not a segmentation mask, and not a production asset.',
    'Match Image 2 canvas, camera, scale, head line, feet line, hand positions, body proportions, and action exactly.',
    'Use Image 1 only for outfit identity, visible fabric style, color palette, accessories, hair identity, and cute lively character expression.',
    actionGuidance,
    'Keep the result cute, lively, playful, and clearly different for this pose while preserving the same Q-version character identity.',
    'Use only neutral opaque base, opaque bodysuit reference, or existing base pose art as geometry authority; never use or create nude, undressed, underwear-only, transparent anatomy, or skin-detail body references.',
    'Output a native 1024x1024 transparent PNG RGBA sRGB full canvas with no crop, resize, padding, white background, checkerboard, shadow, or UI frame.',
    'Do not create a standalone catalog garment, empty clothing product, Photoshop transform preview, CSS repair preview, manifest-approved asset, or layers-production file.',
    'After this full outfit source passes pose geometry review, a separate later pipeline may perform wardrobe extraction from the approved source.',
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

function createGenerationContract() {
  return {
    operationType: OPERATION_TYPE,
    generationRole: GENERATION_ROLE,
    outputBoundary: 'draft full-character source image candidate only',
    wardrobeLayerExtractionAllowed: false,
    sourcePixelExtractionAllowed: false,
    sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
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
