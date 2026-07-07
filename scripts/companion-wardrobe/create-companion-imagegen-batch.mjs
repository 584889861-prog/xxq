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
const SOURCE_IMAGE_EDIT_CANONICAL_SIZE = '1024x1024';
const SOURCE_IMAGE_EDIT_OUTPUT_HARD_SPEC = {
  width: 1024,
  height: 1024,
  pngMode: 'RGBA',
  background: 'transparent',
  nativeCanvasRequired: true,
  resizeCropOrTransformRepairAllowed: false,
  cssRepairAllowed: false,
  photoshopTransformRepairAllowed: false,
};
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
  failOnOccludedRegionAddition: true,
  rejectIfSourceMismatch: true,
  sparseSourceCoordinateCutoutRequired: true,
  wearableCompletionAllowed: false,
  failWhenTrueSourceImageEditUnsupported: true,
  textToImageFallbackAllowed: false,
  standaloneGarmentOutputAllowed: false,
  checkerboardPreviewAllowed: false,
  regenerateClothingStructureAllowed: false,
  preserveNothingElseChanged: true,
  occludedRegionCompletionAllowed: false,
  completeWearableOutputAllowed: false,
  sourceVisibleFragmentMaskRequired: true,
  referenceOnlyPromptingAllowed: false,
  emptyWearableObjectOutputAllowed: false,
  occludedStructureAdditionAllowed: false,
  pixelAdditionAllowed: false,
  productReadyGarmentCompletionAllowed: false,
  sourceFreeOpeningFillAllowed: false,
  segmentationOnlyNotGeneration: true,
  sourceClothingPixelsOnly: true,
  occludedPixelInpaintingAllowed: false,
  generatedClothingPixelsAllowed: false,
  sameCoordinateCopyOnly: true,
};
const SOURCE_IMAGE_EDIT_EXECUTOR_CONTRACT = {
  endpoint: '/v1/images/edits',
  method: 'POST',
  requestBodyMode: 'multipart-source-image-edit',
  sourceImageInputField: 'image',
  promptInputField: 'prompt',
  sourceImageInputCount: 1,
  editTargetInputRole: 'source-image-edit-input',
  operationScope: 'delete-to-transparent-alpha-mask',
  forbiddenEndpoint: '/v1/images/generations',
  fallbackEndpointAllowed: false,
  textToImageFallbackAllowed: false,
  referenceOnlyPromptingAllowed: false,
  sourceFreeGenerationAllowed: false,
  nativeOutputRequired: true,
  requiredOutputSize: SOURCE_IMAGE_EDIT_CANONICAL_SIZE,
  requiredPngMode: SOURCE_IMAGE_EDIT_OUTPUT_HARD_SPEC.pngMode,
  transparentBackgroundRequired: true,
  oversizedOutputAllowed: false,
  postResizeRepairAllowed: false,
  photoshopTransformRepairAllowed: false,
  cssRepairAllowed: false,
  outputPathRole: 'draft-layers-imagegen-candidate',
  productionCopyAllowed: false,
  manifestApprovalAllowed: false,
};
const SOURCE_IMAGE_EDIT_GUARD_LINES = [
  'Single input contract: Image 1 is the edit target, not a reference image.',
  'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.',
  'Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.',
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。',
  'Executor action is mask-and-copy only: create an alpha matte from Image 1, copy allowed target-slot RGBA pixels from the exact same (x,y) coordinates, and set every other pixel to alpha 0.',
  'This is source-image alpha segmentation only.',
  'Output may contain only pixels copied from Image 1 at identical coordinates.',
  'Unavailable areas must remain transparent alpha.',
  'After subject removal, only same-coordinate source pixels may remain; removal gaps left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent.',
  'Keep only clothing pixels already visible in Image 1 at the same coordinate; Covered, occluded, or ambiguous target pixels must stay transparent unless visible at the same source coordinate.',
  'Preserve source pixels exactly at the same canvas coordinates; do not recolor source pixels, resize, rotate, or change canvas coordinates.',
  'If required pixels are not already visible at the same source coordinates in Image 1, return source-image-mismatch and produce no image.',
  'Every removed body/person/non-target area must become transparent alpha.',
  'Removed-subject and non-target slot areas are transparent alpha unless a same-coordinate source pixel is valid.',
  'Body-removal areas must stay transparent unless already occupied by valid same-coordinate source pixels.',
  'Any pixel that cannot be copied exactly from Image 1 is invalid.',
  'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
];
const FORBIDDEN_SLOT_GUIDANCE_GENERATION_PATTERN =
  /clean alpha|locked to the template|aligned to the template|alignment|volume|toe shape|silhouette|crisp detail|metal highlights|placement|polish|smooth|complete|fill gaps|draw|redraw|repaint|texture/iu;
const SOURCE_ONLY_SLOT_GUIDANCE_PATTERN =
  /source-visible|same source coordinate|same-coordinate|transparent|reject|delete-to-transparent/u;
const DIRECT_IMAGE_EDIT_PROMPT_TEMPLATE = [
  'Confirmed direct image-to-image edit / source-pixel extraction task.',
  'Single input contract: Image 1 is the edit target, not a reference image.',
  'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.',
  'Slot: {slot}.',
  'Pose: {pose}.',
  'Image 1 edit target path: {sourceImagePath}.',
  'Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.',
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。',
  'Operation type: source-image subject removal only.',
  'Use Image 1 as the direct image-to-image source edit target.',
  'Source edit command: remove the character/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else.',
  'Mask-only edit protocol: build an alpha matte for removal and copy source pixels; keep copied source pixels only.',
  'Executor action is mask-and-copy only: create an alpha matte from Image 1, copy allowed target-slot RGBA pixels from the exact same (x,y) coordinates, and set every other pixel to alpha 0.',
  'This is source-image alpha segmentation only.',
  'Output may contain only pixels copied from Image 1 at identical coordinates.',
  'The visible clothing pixels in Image 1 are not a generation target; they are the only pixels copied forward from the full-outfit source image.',
  'Execution must be source image edit with a delete-to-transparent mask on Image 1: direct image-to-image editing with delete-to-transparent alpha masking.',
  'Allowed operation: alpha-mask deletion only. Delete subject and non-target pixels to transparent alpha; valid output pixels must be exact same-coordinate source pixels.',
  'Every unavailable, occluded, or removed-subject area must be transparent alpha; Output only the source-visible slot pixel cutout from Image 1 for the current pose; all occluded or unavailable areas must stay transparent.',
  'Unavailable areas must remain transparent alpha.',
  'After subject removal, only same-coordinate source pixels may remain; removal gaps left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent.',
  'Keep only clothing pixels already visible in Image 1 at the same coordinate; Covered, occluded, or ambiguous target pixels must stay transparent unless visible at the same source coordinate.',
  'Every non-transparent output pixel must be sampled from the same coordinate of Image 1. If a pixel cannot be copied exactly from Image 1, make it transparent or reject with source-edit-not-supported.',
  'Visible source pixels authorize no additional pixels; any region that is not already visible at the same coordinates must remain transparent alpha or reject.',
  'If required pixels are not already visible at the same source coordinates in Image 1, return source-image-mismatch and produce no image.',
  'Every removed body/person/non-target area must become transparent alpha.',
  'Preserve source pixels exactly at the same canvas coordinates; do not recolor source pixels, resize, rotate, or change canvas coordinates.',
  'Removed-subject and non-target slot areas are transparent alpha unless a same-coordinate source pixel is valid.',
  'Body-removal areas must stay transparent unless already occupied by valid same-coordinate source pixels.',
  'Any pixel that cannot be copied exactly from Image 1 is invalid.',
  'If Image 1 is not pose-matched or missing visible clothing pixels for this slot, reject source-image-mismatch and produce no image.',
  'If the executor only supports text-only creation or reference-image prompting, return source-edit-not-supported and produce no image.',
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
  const executorContract = structuredClone(SOURCE_IMAGE_EDIT_EXECUTOR_CONTRACT);
  const requestBodies = createSourceImageEditRequestBodies({
    executorContract,
    inputImages,
    negativePrompt: promptPack.negativePrompt,
    outputPaths,
    positivePrompts,
    sourceEditPolicy: promptPack.sourceEditPolicy,
    sourceImagePaths,
  });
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
    executorContract,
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
    requestBodyHashes: Object.fromEntries(
      Object.entries(requestBodies).map(([pose, requestBody]) => [pose, createSha256Hash(JSON.stringify(requestBody))]),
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
    executorContract,
    requestBodies,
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

function createSourceImageEditRequestBodies({
  executorContract,
  inputImages,
  negativePrompt,
  outputPaths,
  positivePrompts,
  sourceEditPolicy,
  sourceImagePaths,
}) {
  return Object.fromEntries(
    Object.keys(positivePrompts).map((pose) => [
      pose,
      {
        method: executorContract.method,
        endpoint: executorContract.endpoint,
        body: {
          operationType: 'source-image-subject-removal',
          generationRole: 'source-pixel-extraction-layer-candidate',
          image: sourceImagePaths[pose],
          prompt: positivePrompts[pose],
          negativePrompt,
          size: SOURCE_IMAGE_EDIT_CANONICAL_SIZE,
          transparentBackground: true,
          outputHardSpec: structuredClone(SOURCE_IMAGE_EDIT_OUTPUT_HARD_SPEC),
          outputPath: outputPaths[pose],
          inputImages: inputImages[pose],
          sourceEditPolicy,
          executorContract,
        },
      },
    ]),
  );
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

  validateSlotGuidance(promptPack.slots);
}

function validateSlotGuidance(slots) {
  for (const [slotName, slotDefinition] of Object.entries(slots)) {
    if (!isPlainObject(slotDefinition)) {
      throw new Error(`promptPack.slots.${slotName} must be an object`);
    }

    const slotGuidanceText = [
      ...(Array.isArray(slotDefinition.promptFocus) ? slotDefinition.promptFocus : []),
      ...(Array.isArray(slotDefinition.avoidRegions) ? slotDefinition.avoidRegions : []),
    ].join('\n');

    if (FORBIDDEN_SLOT_GUIDANCE_GENERATION_PATTERN.test(slotGuidanceText)) {
      throw new Error(`promptPack.slots.${slotName} guidance must not request generated cleanup or fit repair`);
    }

    if (!SOURCE_ONLY_SLOT_GUIDANCE_PATTERN.test(slotGuidanceText)) {
      throw new Error(`promptPack.slots.${slotName} guidance must anchor source-visible transparent cutout semantics`);
    }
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
  const missingGuardLines = SOURCE_IMAGE_EDIT_GUARD_LINES.filter(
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
        'single direct image-to-image edit target, not a reference image; remove the character/person subject and non-target pixels while preserving clothing pixels already visible in Image 1 unchanged at the same coordinates',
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
