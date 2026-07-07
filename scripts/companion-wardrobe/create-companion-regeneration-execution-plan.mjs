import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-batches-summary.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-execution-plan.json',
);
const REQUIRED_AUTHORIZED_GENERATOR_MODE = 'native-image-edit-source-pixel-extraction';
const LOCKED_STATUS = 'locked';
const READY_STATUS = 'ready-for-authorized-generator';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REQUIRED_SOURCE_EDIT_PROMPT_PATTERNS = [
  /Single input contract: Image 1 is the edit target/u,
  /Direct image-to-image edit only/u,
  /Only remove pixels from Image 1 or set them transparent/u,
  /delete-to-transparent mask/u,
  /Executor action is mask-and-copy only/u,
  /Every non-transparent output pixel must be sampled from/u,
  /Sparse source-visible fragments with transparent holes are correct/u,
  /leave transparent alpha or reject/u,
  /removal areas are alpha holes/u,
  /source-image-mismatch/u,
  /source-edit-not-supported/u,
  /reference-image prompting/u,
  /source-free generation/u,
  /hidden back collar/u,
  /rear sleeve cuff/u,
];
const SOURCE_IMAGE_EDIT_CONTRACT = {
  sourceImageEditRequired: true,
  directImageToImageEditRequired: true,
  sourceImageAsEditTargetNotReference: true,
  disallowTextToImage: true,
  disallowSourceFreeGeneration: true,
  sourcePixelMatchRequired: true,
  deleteToTransparentMaskOnly: true,
  subjectRemovalOnly: true,
  preserveSameCoordinatePixels: true,
  sourceVisibleFragmentMaskRequired: true,
  referenceOnlyPromptingAllowed: false,
  wearableCompletionAllowed: false,
  hiddenBacksideStructureAllowed: false,
  pixelAdditionAllowed: false,
  generatedClothingPixelsAllowed: false,
  hiddenPixelInpaintingAllowed: false,
  failWhenTrueSourceImageEditUnsupported: true,
};
const SOURCE_PIXEL_POLICY = {
  operationScope: 'alpha-mask-subject-removal-only',
  preservedRgbMustMatchSource: true,
  sourcePixelMatchRequired: true,
  sourceClothingPixelsOnly: true,
  sameCoordinateCopyOnly: true,
  segmentationOnlyNotGeneration: true,
  standaloneGarmentOutputAllowed: false,
  emptyWearableObjectOutputAllowed: false,
  backsideStructureAllowed: false,
  pixelAdditionAllowed: false,
  generatedClothingPixelsAllowed: false,
  hiddenPixelInpaintingAllowed: false,
};

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function createCompanionRegenerationExecutionPlan({
  summary,
  authorizedGeneratorMode = null,
  projectRoot = PROJECT_ROOT,
}) {
  validateSummary(summary);
  const effectiveAuthorizedGeneratorMode = authorizedGeneratorMode ?? summary.generationLock?.authorizedGeneratorMode ?? null;
  const generationLock = createEffectiveGenerationLock({
    summaryGenerationLock: summary.generationLock,
    authorizedGeneratorMode: effectiveAuthorizedGeneratorMode,
  });
  const lockedItems = summary.batches.map((batch) => createLockedItem({ batch, generationLock }));

  if (generationLock.locked) {
    return {
      generatedAt: new Date().toISOString(),
      status: LOCKED_STATUS,
      authorizedGeneratorMode: effectiveAuthorizedGeneratorMode,
      generationLock,
      totalBatchCount: summary.totalBatchCount,
      executableTaskCount: 0,
      lockedItemCount: lockedItems.length,
      executableTasks: [],
      lockedItems,
    };
  }

  const executableTasks = [];

  for (const batch of summary.batches) {
    const batchDocument = await loadJsonFile(resolveProjectInputPath(projectRoot, batch.batchFile));
    for (const pose of resolvePoseExecutionScope(batch)) {
      executableTasks.push(createExecutableTask({ batch, batchDocument, pose, authorizedGeneratorMode: effectiveAuthorizedGeneratorMode }));
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    status: READY_STATUS,
    authorizedGeneratorMode: effectiveAuthorizedGeneratorMode,
    generationLock,
    totalBatchCount: summary.totalBatchCount,
    executableTaskCount: executableTasks.length,
    lockedItemCount: 0,
    executableTasks,
    lockedItems: [],
  };
}

function createEffectiveGenerationLock({ summaryGenerationLock, authorizedGeneratorMode }) {
  const requiredAuthorizedGeneratorMode =
    summaryGenerationLock?.requiredAuthorizedGeneratorMode ?? REQUIRED_AUTHORIZED_GENERATOR_MODE;
  const upstreamLocked = summaryGenerationLock?.locked === true;
  const locked = authorizedGeneratorMode !== requiredAuthorizedGeneratorMode;

  return {
    locked,
    authorizedGeneratorMode,
    requiredAuthorizedGeneratorMode,
    reason: locked
      ? summaryGenerationLock?.reason
        ?? (upstreamLocked
          ? 'regeneration is locked until an authorized generator mode is present'
          : 'native source-image edit generator mode is required before execution')
      : null,
    blockedActions: locked
      ? [...(summaryGenerationLock?.blockedActions ?? ['built-in-image-gen-retry', 'production-copy', 'manifest-approval'])]
      : [],
  };
}

function createLockedItem({ batch, generationLock }) {
  return {
    batchId: batch.batchId,
    slot: batch.slot,
    itemId: batch.item,
    failedPoses: [...(batch.failedPoses ?? [])],
    retryAction: batch.retryAction,
    requiredAuthorizedGeneratorMode: generationLock.requiredAuthorizedGeneratorMode,
    blockedActions: [...generationLock.blockedActions],
    reason: generationLock.reason,
  };
}

function createExecutableTask({ batch, batchDocument, pose, authorizedGeneratorMode }) {
  const positivePrompt = batchDocument.positivePrompts?.[pose];
  const outputPath = batch.outputPaths?.[pose] ?? batchDocument.outputPaths?.[pose];
  const promptHash = batchDocument.promptHashes?.positivePrompts?.[pose];
  const sourceImagePath = batch.sourceImagePaths?.[pose] ?? batchDocument.sourceImagePaths?.[pose];
  const inputImages = batch.inputImages?.[pose] ?? batchDocument.inputImages?.[pose] ?? [];

  if (typeof positivePrompt !== 'string' || positivePrompt.length === 0) {
    throw new Error(`batch ${batch.batchId} pose ${pose} is missing a positive prompt`);
  }
  assertPromptContainsSourceImageEditContract({ batchId: batch.batchId, pose, positivePrompt });

  if (typeof outputPath !== 'string' || outputPath.length === 0) {
    throw new Error(`batch ${batch.batchId} pose ${pose} is missing an output path`);
  }

  return {
    taskId: `${batch.batchId}-${pose}`,
    batchId: batch.batchId,
    batchFile: batch.batchFile,
    slot: batch.slot,
    itemId: batch.item,
    partRole: batch.partRole,
    pose,
    authorizedGeneratorMode,
    generatorModeRequirement: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    operationType: 'source-image-edit',
    outputPath,
    sourceOutfit: batch.sourceOutfit ?? batchDocument.sourceOutfit ?? null,
    sourceImagePath: typeof sourceImagePath === 'string' && sourceImagePath.length > 0 ? sourceImagePath : null,
    inputImages: structuredClone(inputImages),
    sourceImageEditContract: structuredClone(SOURCE_IMAGE_EDIT_CONTRACT),
    sourcePixelPolicy: structuredClone(SOURCE_PIXEL_POLICY),
    outputHardSpec: structuredClone(batchDocument.outputHardSpec),
    promptHash,
    positivePrompt,
    negativePrompt: batchDocument.negativePrompt,
    verificationContract: batchDocument.verificationContract?.poses?.[pose],
    productionWriteAllowed: false,
    mustFitCheckBeforeProduction: true,
  };
}

function assertPromptContainsSourceImageEditContract({ batchId, pose, positivePrompt }) {
  const missingPatterns = REQUIRED_SOURCE_EDIT_PROMPT_PATTERNS
    .filter((requiredPattern) => !requiredPattern.test(positivePrompt))
    .map((requiredPattern) => requiredPattern.source);

  if (missingPatterns.length > 0) {
    throw new Error(
      `batch ${batchId} pose ${pose} positive prompt is missing source-image edit constraints: ${missingPatterns.join(', ')}`,
    );
  }
}

function resolvePoseExecutionScope(batch) {
  const failedPoses = (batch.failedPoses ?? []).filter((pose) => typeof pose === 'string' && pose.length > 0);

  if (failedPoses.length > 0) {
    return failedPoses;
  }

  return (batch.poses ?? []).filter((pose) => typeof pose === 'string' && pose.length > 0);
}

function validateSummary(summary) {
  if (!isPlainObject(summary)) {
    throw new Error('summary must be an object');
  }

  if (!Array.isArray(summary.batches)) {
    throw new Error('summary.batches must be an array');
  }

  if (!Number.isInteger(summary.totalBatchCount) || summary.totalBatchCount !== summary.batches.length) {
    throw new Error('summary.totalBatchCount must match summary.batches length');
  }

  for (const batch of summary.batches) {
    validateSummaryBatch(batch);
  }
}

function validateSummaryBatch(batch) {
  if (!isPlainObject(batch)) {
    throw new Error('summary batch must be an object');
  }

  for (const fieldName of ['batchId', 'batchFile', 'slot', 'item']) {
    if (typeof batch[fieldName] !== 'string' || batch[fieldName].length === 0) {
      throw new Error(`summary batch ${fieldName} must be a non-empty string`);
    }
  }

  if (!isPlainObject(batch.outputPaths)) {
    throw new Error('summary batch outputPaths must be an object');
  }
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--summary') {
      cliOptions.summaryPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else if (argumentName === '--authorized-generator-mode') {
      cliOptions.authorizedGeneratorMode = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

function resolveProjectInputPath(projectRoot, inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const summaryPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.summaryPath ?? DEFAULT_SUMMARY_PATH);
  const outputPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH);
  const summary = await loadJsonFile(summaryPath);
  const executionPlan = await createCompanionRegenerationExecutionPlan({
    summary,
    authorizedGeneratorMode: cliOptions.authorizedGeneratorMode ?? null,
    projectRoot: PROJECT_ROOT,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(executionPlan, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    status: executionPlan.status,
    executableTaskCount: executionPlan.executableTaskCount,
    lockedItemCount: executionPlan.lockedItemCount,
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
