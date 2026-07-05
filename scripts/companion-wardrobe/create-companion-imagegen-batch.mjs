import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROMPT_PACK_PATH = path.join(
  SCRIPT_DIRECTORY,
  'prompt-packs',
  'companion-wardrobe-prompts.json',
);
const DEFAULT_CANDIDATE_COUNT_PER_POSE = 6;
const IMAGEGEN_LAYER_PATH_SEGMENT = '/layers-imagegen/';
const PRODUCTION_LAYER_PATH_SEGMENT = '/layers-production/';
const OUTFIT_SOURCE_PATH_SEGMENT = '/outfits/';
const SHA256_PREFIX = 'sha256:';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REQUIRED_ARGUMENT_NAMES = new Set([
  '--source-outfit',
  '--slot',
  '--item',
  '--part-role',
  '--item-style',
  '--palette',
  '--material',
  '--template-reference',
  '--batch-id',
]);
const OPTIONAL_ARGUMENT_NAMES = new Set(['--candidate-count-per-pose', '--seed-base']);
const SAFE_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9-]+$/u;
const PLACEHOLDER_PATTERN = /\{([A-Za-z0-9]+)\}/gu;
const REQUIRED_SOURCE_EDIT_POLICY = {
  singleImageEditTargetOnly: true,
  directImageEditOnly: true,
  confirmedSourceImageRequired: true,
  editTarget: 'confirmed-full-character-source-image',
  operationScope: 'alpha-mask-subject-removal-only',
  deletePersonKeepTargetWardrobeOnly: true,
  sourcePixelPreserving: true,
  pixelAuthority: 'full-outfit-source-image',
  preservedRgbMustMatchSource: true,
  visiblePixelsMustBeUnchanged: true,
  sameCoordinateAlphaSegmentationRequired: true,
  maskOnlySubjectRemoval: true,
  directImageToImageEditRequired: true,
  sourceImageAsEditTargetNotReference: true,
  sourceImageReferenceUsageAllowed: false,
  subjectRemovalOnly: true,
  targetPixelsOnly: true,
  alphaMatteRequired: true,
  occlusionHolesMustStayTransparent: true,
  transparentOcclusionHolesRequired: true,
  failOnBacksideStructure: true,
  rejectIfSourceMismatch: true,
  sparseSourceCoordinateCutoutRequired: true,
  wearableCompletionAllowed: false,
  failWhenTrueSourceImageEditUnsupported: true,
  textToImageFallbackAllowed: false,
  standaloneGarmentOutputAllowed: false,
  checkerboardPreviewAllowed: false,
  regenerateClothingStructureAllowed: false,
  preserveNothingElseChanged: true,
  backsideCompletionAllowed: false,
  completeWearableOutputAllowed: false,
  sourceVisibleFragmentMaskRequired: true,
  referenceOnlyPromptingAllowed: false,
  emptyWearableObjectOutputAllowed: false,
  hiddenBacksideStructureAllowed: false,
  pixelAdditionAllowed: false,
  productReadyGarmentCompletionAllowed: false,
  openingBacksideInferenceAllowed: false,
  segmentationOnlyNotGeneration: true,
  sourceClothingPixelsOnly: true,
  hiddenPixelInpaintingAllowed: false,
  generatedClothingPixelsAllowed: false,
  sameCoordinateCopyOnly: true,
};
const SOURCE_IMAGE_EDIT_COMPLETION_GUARD_LINES = [
  'Single input contract: Image 1 is the edit target, not a reference image.',
  'Exact task: remove the character/person subject; keep the target wardrobe pixels exactly as they are; change nothing else.',
  'Direct image-to-image edit only: Remove the character/person subject from Image 1, keep only the already-visible target wardrobe pixels from Image 1, and change nothing else.',
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。',
  'This is source-image segmentation with an alpha matte, not garment generation, cleanup, or completion.',
  'Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.',
  'Sparse source-visible clothing fragments are the desired final layer; do not make the garment look complete, wearable, or product-ready after removing the person.',
  'Do not erase the person and then infer missing cloth; holes left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent.',
  'Keep only target clothing pixels already visible in Image 1 at the same coordinate; covered, hidden, or ambiguous clothing must not appear in the output.',
  'Preserve source pixels exactly at the same canvas coordinates; do not recolor source pixels, restyle, redraw, resize, rotate, crop, smooth, or inpaint.',
  'If a collar or sleeve opening would require any hidden back rim, inner tube, rear cuff, or garment backside pixel, make that area transparent or reject.',
  'Every removed body/person/non-target area must become transparent alpha, not filled with garment backside, collar backs, sleeve interiors, or guessed fabric.',
  'Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing.',
  'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
];
const DIRECT_IMAGE_EDIT_PROMPT_TEMPLATE = [
  'Confirmed direct image-to-image edit / source-pixel extraction task.',
  'Single input contract: Image 1 is the edit target, not a reference image.',
  'Exact task: remove the character/person subject; keep the target wardrobe pixels exactly as they are; change nothing else.',
  'Slot: {slot}.',
  'Pose: {pose}.',
  'Image 1 edit target path: {sourceImagePath}.',
  'Direct image-to-image edit only: Remove the character/person subject from Image 1, keep only the already-visible target wardrobe pixels from Image 1, and change nothing else.',
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。',
  'Operation type: source-image subject removal only.',
  'Use Image 1 as the direct image-to-image source edit target.',
  'Source edit command: remove the character/person subject, keep only the already-visible target wardrobe pixels from the source image, and change nothing else.',
  'Mask-only edit protocol: build an alpha matte for removal and copy source pixels; do not ask the model to add, alter, or complete clothing.',
  'This is source-image segmentation with an alpha matte, not garment generation, cleanup, or completion.',
  'Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.',
  'The target garment pixels are not a generation target; they are the only pixels copied forward from the full-outfit source image.',
  'Execution must be source image edit with a delete-to-transparent mask on Image 1: direct image-to-image editing with delete-to-transparent alpha masking.',
  'Allowed operation: alpha-mask deletion only. Delete the character subject and non-target pixels to transparency; do not add or synthesize garment pixels.',
  'Every unavailable, occluded, or removed-subject area must be transparent alpha; Output only the source-visible target-slot pixel cutout from the current pose; all occluded or unavailable areas must stay transparent.',
  'Sparse source-visible clothing fragments are the desired final layer; do not make the garment look complete, wearable, or product-ready after removing the person.',
  'Do not erase the person and then infer missing cloth; holes left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent.',
  'Keep only target clothing pixels already visible in Image 1 at the same coordinate; covered, hidden, or ambiguous clothing must not appear in the output.',
  'Every non-transparent output pixel must be sampled from the same coordinate of Image 1. If a pixel cannot be copied exactly from Image 1, make it transparent or reject with source-edit-not-supported.',
  'Visible front pixels do not authorize rear collar rims, rear sleeve cuffs, sleeve interiors, or backside fabric.',
  'If a collar or sleeve opening would require any hidden back rim, inner tube, rear cuff, or garment backside pixel, make that area transparent or reject.',
  'Every removed body/person/non-target area must become transparent alpha, not filled with garment backside, collar backs, sleeve interiors, or guessed fabric.',
  'Preserve source pixels exactly at the same canvas coordinates; do not recolor source pixels, restyle, redraw, resize, rotate, crop, smooth, or inpaint.',
  'Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing.',
  'If Image 1 is not pose-matched or missing target pixels, reject source-image-mismatch and produce no image.',
  'If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image.',
  'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
].join('\n');

export async function loadCompanionImagegenPromptPack(promptPackPath = DEFAULT_PROMPT_PACK_PATH) {
  const promptPackContent = await readFile(promptPackPath, 'utf8');

  return JSON.parse(promptPackContent);
}

export function createCompanionImagegenBatchPlan({
  promptPack,
  batchId,
  sourceOutfit,
  slot,
  item,
  partRole,
  itemStyle,
  palette,
  material,
  templateReference,
  candidateCountPerPose = DEFAULT_CANDIDATE_COUNT_PER_POSE,
  seedBase,
}) {
  validatePromptPack(promptPack);
  validateRequiredString('batchId', batchId);
  validateRequiredString('sourceOutfit', sourceOutfit);
  validateRequiredString('slot', slot);
  validateRequiredString('item', item);
  validateRequiredString('partRole', partRole);
  validateRequiredString('itemStyle', itemStyle);
  validateRequiredString('palette', palette);
  validateRequiredString('material', material);
  validateRequiredString('templateReference', templateReference);
  validateSafePathSegment('batchId', batchId);
  validateSafePathSegment('sourceOutfit', sourceOutfit);
  validateSafePathSegment('slot', slot);
  validateSafePathSegment('item', item);
  validateSafePathSegment('partRole', partRole);
  const normalizedCandidateCountPerPose = normalizePositiveInteger(
    'candidateCountPerPose',
    candidateCountPerPose,
  );
  const normalizedSeedBase = seedBase === undefined ? undefined : normalizeSafeInteger('seedBase', seedBase);

  const slotDefinition = promptPack.slots[slot];

  if (!slotDefinition) {
    throw new Error('slot must exist in prompt pack slots');
  }

  if (!Array.isArray(slotDefinition.partRoles) || !slotDefinition.partRoles.includes(partRole)) {
    throw new Error('partRole must belong to the selected slot partRoles');
  }

  const outputPaths = Object.fromEntries(
    promptPack.poses.map((pose) => [
      pose,
      expandOutputPath({
        outputPathPattern: promptPack.outputPathPattern,
        slot,
        item,
        partRole,
        pose,
      }),
    ]),
  );
  validateImagegenOutputPaths(outputPaths);

  const sourceImagePaths = Object.fromEntries(
    promptPack.poses.map((pose) => [
      pose,
      expandSourceImagePath({
        sourceImagePathPattern: promptPack.sourceImagePathPattern,
        sourceOutfit,
        pose,
      }),
    ]),
  );
  validateSourceImagePaths(sourceImagePaths);

  const inputImages = Object.fromEntries(
    promptPack.poses.map((pose) => [
      pose,
      createPoseInputImages({
        sourceImagePath: sourceImagePaths[pose],
      }),
    ]),
  );

  const positivePrompts = Object.fromEntries(
    promptPack.poses.map((pose) => [
      pose,
      appendSourceImageEditCompletionGuard(
        expandTemplate(resolveDirectImageEditPromptTemplate(promptPack), {
          slot,
          itemStyle,
          partRole,
          pose,
          palette,
          material,
          templateReference,
          sourceImagePath: sourceImagePaths[pose],
        }),
      ),
    ]),
  );
  const poseSeeds = createPoseSeeds({ poses: promptPack.poses, seedBase: normalizedSeedBase });
  const positivePromptHashes = Object.fromEntries(
    Object.entries(positivePrompts).map(([pose, positivePrompt]) => [pose, createSha256Hash(positivePrompt)]),
  );
  const negativePromptHash = createSha256Hash(promptPack.negativePrompt);
  const hashInputs = {
    promptPackVersion: promptPack.version,
    outputPathPattern: promptPack.outputPathPattern,
    sourceImagePathPattern: promptPack.sourceImagePathPattern,
    canvas: promptPack.canvas,
    poses: promptPack.poses,
    sourceEditPolicy: promptPack.sourceEditPolicy,
    sourceOutfit,
    slot,
    item,
    partRole,
    itemStyle,
    palette,
    material,
    templateReference,
    candidateCountPerPose: normalizedCandidateCountPerPose,
    seedBase: normalizedSeedBase ?? null,
    outputPathHashes: Object.fromEntries(
      Object.entries(outputPaths).map(([pose, outputPath]) => [pose, createSha256Hash(outputPath)]),
    ),
    sourceImagePathHashes: Object.fromEntries(
      Object.entries(sourceImagePaths).map(([pose, sourceImagePath]) => [pose, createSha256Hash(sourceImagePath)]),
    ),
    positivePromptHashes,
    negativePromptHash,
  };

  return {
    batchId,
    template: {
      reference: templateReference,
    },
    canvas: promptPack.canvas,
    sourceOutfit,
    slot,
    item,
    partRole,
    poses: [...promptPack.poses],
    candidateCountPerPose: normalizedCandidateCountPerPose,
    seedStrategy: normalizedSeedBase === undefined ? 'unassigned' : 'seed-base-plus-pose-index',
    seeds: poseSeeds,
    outputPaths,
    sourceImagePaths,
    inputImages,
    positivePrompts,
    negativePrompt: promptPack.negativePrompt,
    reviewPolicy: structuredClone(promptPack.reviewPolicy),
    sourceEditPolicy: structuredClone(promptPack.sourceEditPolicy),
    slotGuidance: {
      group: slotDefinition.group,
      promptFocus: [...(slotDefinition.promptFocus ?? [])],
      avoidRegions: [...(slotDefinition.avoidRegions ?? [])],
    },
    hashInputs,
    batchConfigHash: createSha256Hash(
      JSON.stringify({
        batchId,
        hashInputs,
      }),
    ),
  };
}

function resolveDirectImageEditPromptTemplate(promptPack) {
  if (typeof promptPack.directImageEditPromptTemplate === 'string' && promptPack.directImageEditPromptTemplate.length > 0) {
    return promptPack.directImageEditPromptTemplate;
  }

  return DIRECT_IMAGE_EDIT_PROMPT_TEMPLATE;
}

function validatePromptPack(promptPack) {
  if (!isPlainObject(promptPack)) {
    throw new Error('promptPack must be a JSON object');
  }

  if (!Array.isArray(promptPack.poses) || promptPack.poses.length === 0) {
    throw new Error('promptPack.poses must be a non-empty array');
  }

  for (const pose of promptPack.poses) {
    validateSafePathSegment('pose', pose);
  }

  if (!isPlainObject(promptPack.canvas)) {
    throw new Error('promptPack.canvas must be an object');
  }

  validateRequiredString('promptPack.outputPathPattern', promptPack.outputPathPattern);
  validateRequiredString('promptPack.sourceImagePathPattern', promptPack.sourceImagePathPattern);
  validateRequiredString('promptPack.positivePromptTemplate', promptPack.positivePromptTemplate);
  validateRequiredString('promptPack.negativePrompt', promptPack.negativePrompt);

  if (!isPlainObject(promptPack.reviewPolicy)) {
    throw new Error('promptPack.reviewPolicy must be an object');
  }

  validateSourceEditPolicy(promptPack.sourceEditPolicy);

  if (!isPlainObject(promptPack.slots)) {
    throw new Error('promptPack.slots must be an object');
  }
}

function validateSourceEditPolicy(sourceEditPolicy) {
  if (!isPlainObject(sourceEditPolicy)) {
    throw new Error('promptPack.sourceEditPolicy must be an object');
  }

  for (const [policyKey, expectedValue] of Object.entries(REQUIRED_SOURCE_EDIT_POLICY)) {
    if (sourceEditPolicy[policyKey] !== expectedValue) {
      throw new Error(`promptPack.sourceEditPolicy.${policyKey} must be ${expectedValue}`);
    }
  }
}

function appendSourceImageEditCompletionGuard(positivePrompt) {
  const missingGuardLines = SOURCE_IMAGE_EDIT_COMPLETION_GUARD_LINES.filter(
    (guardLine) => !positivePrompt.includes(guardLine),
  );

  if (missingGuardLines.length === 0) {
    return positivePrompt;
  }

  return `${positivePrompt}\n${missingGuardLines.join('\n')}`;
}

function expandOutputPath({ outputPathPattern, slot, item, partRole, pose }) {
  const outputPath = expandTemplate(outputPathPattern, {
    slot,
    item,
    partRole,
    pose,
  });

  return outputPath.split(path.sep).join('/');
}

function validateImagegenOutputPaths(outputPaths) {
  for (const outputPath of Object.values(outputPaths)) {
    const normalizedOutputPath = `/${outputPath.replace(/^\/+/u, '')}`;

    if (!normalizedOutputPath.includes(IMAGEGEN_LAYER_PATH_SEGMENT)) {
      throw new Error('outputPathPattern must resolve inside layers-imagegen');
    }

    if (normalizedOutputPath.includes(PRODUCTION_LAYER_PATH_SEGMENT)) {
      throw new Error('outputPathPattern must not resolve inside layers-production');
    }

    if (path.isAbsolute(outputPath) || /^[A-Za-z]:/u.test(outputPath)) {
      throw new Error('outputPathPattern must resolve to a project-relative path');
    }
  }
}

function expandSourceImagePath({ sourceImagePathPattern, sourceOutfit, pose }) {
  const sourceImagePath = expandTemplate(sourceImagePathPattern, {
    sourceOutfit,
    pose,
  });

  return sourceImagePath.split(path.sep).join('/');
}

function validateSourceImagePaths(sourceImagePaths) {
  for (const sourceImagePath of Object.values(sourceImagePaths)) {
    const normalizedSourceImagePath = `/${sourceImagePath.replace(/^\/+/u, '')}`;

    if (
      normalizedSourceImagePath.includes(IMAGEGEN_LAYER_PATH_SEGMENT) ||
      normalizedSourceImagePath.includes(PRODUCTION_LAYER_PATH_SEGMENT)
    ) {
      throw new Error('sourceImagePathPattern must resolve to full-outfit source images, not wardrobe layer paths');
    }

    if (!normalizedSourceImagePath.includes(OUTFIT_SOURCE_PATH_SEGMENT)) {
      throw new Error('sourceImagePathPattern must resolve inside outfits');
    }

    if (path.isAbsolute(sourceImagePath) || /^[A-Za-z]:/u.test(sourceImagePath)) {
      throw new Error('sourceImagePathPattern must resolve to a project-relative path');
    }
  }
}

function createPoseInputImages({ sourceImagePath }) {
  return [
    {
      id: 'full-outfit-source',
      inputRole: 'source-image-edit-input',
      path: sourceImagePath,
      usage:
        'single direct image-to-image edit target, not a reference image; remove the character/person subject and non-target pixels while preserving visible target wardrobe pixels unchanged at the same coordinates',
    },
  ];
}

function expandTemplate(template, values) {
  return template.replace(PLACEHOLDER_PATTERN, (placeholder, placeholderName) => {
    if (!(placeholderName in values)) {
      return placeholder;
    }

    return values[placeholderName];
  });
}

function createPoseSeeds({ poses, seedBase }) {
  if (seedBase === undefined) {
    return Object.fromEntries(poses.map((pose) => [pose, null]));
  }

  const numericSeedBase = Number(seedBase);

  return Object.fromEntries(poses.map((pose, poseIndex) => [pose, numericSeedBase + poseIndex]));
}

function createSha256Hash(value) {
  return `${SHA256_PREFIX}${createHash('sha256').update(String(value)).digest('hex')}`;
}

function validateRequiredString(fieldName, value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
}

function validateSafePathSegment(fieldName, value) {
  validateRequiredString(fieldName, value);

  if (!SAFE_PATH_SEGMENT_PATTERN.test(value)) {
    throw new Error(`${fieldName} must be a safe path segment`);
  }
}

function normalizePositiveInteger(fieldName, value) {
  if (!Number.isInteger(Number(value)) || Number(value) < 1) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return Number(value);
}

function normalizeSafeInteger(fieldName, value) {
  if (!Number.isSafeInteger(Number(value))) {
    throw new Error(`${fieldName} must be a safe integer`);
  }

  return Number(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const promptPack = await loadCompanionImagegenPromptPack();
  const batchPlan = createCompanionImagegenBatchPlan({
    promptPack,
    batchId: cliOptions.batchId,
    sourceOutfit: cliOptions.sourceOutfit,
    slot: cliOptions.slot,
    item: cliOptions.item,
    partRole: cliOptions.partRole,
    itemStyle: cliOptions.itemStyle,
    palette: cliOptions.palette,
    material: cliOptions.material,
    templateReference: cliOptions.templateReference,
    candidateCountPerPose: cliOptions.candidateCountPerPose,
    seedBase: cliOptions.seedBase,
  });

  console.log(JSON.stringify(batchPlan, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (!REQUIRED_ARGUMENT_NAMES.has(argumentName) && !OPTIONAL_ARGUMENT_NAMES.has(argumentName)) {
      throw new Error('unknown argument');
    }

    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    cliOptions[toCamelCaseArgumentName(argumentName)] = argumentValue;
    index += 1;
  }

  const missingArgumentNames = Array.from(REQUIRED_ARGUMENT_NAMES).filter(
    (argumentName) => cliOptions[toCamelCaseArgumentName(argumentName)] === undefined,
  );

  if (missingArgumentNames.length > 0) {
    throw new Error(`${missingArgumentNames[0]} requires a value`);
  }

  return cliOptions;
}

function toCamelCaseArgumentName(argumentName) {
  return argumentName
    .replace(/^--/u, '')
    .replace(/-([a-z])/gu, (_match, letter) => letter.toUpperCase());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
