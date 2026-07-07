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
const DEFAULT_CANDIDATE_REVIEW_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-candidate-review-current.json',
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
const DEFAULT_GENERATOR_MODE_REQUIREMENT = 'image-to-image-edit-with-confirmed-dressed-source-target';
const NATIVE_TRANSPARENT_GENERATOR_MODE_REQUIREMENT = 'native-1024x1024-transparent-png-rgba';
const SOURCE_POSE_ALPHA_BBOX_TOLERANCE_PX = 24;
const PRIORITY_SCORE_MULTIPLIER = 1000;
const FULL_CHARACTER_SUBJECT_PRESERVATION_PROMPT =
  'Character subject remains present with visible face, hair, skin, hands, legs, and front-visible worn clothing from the front-facing dressed character.';
const SOURCE_FREE_TARGET_PIXEL_REJECTION_PROMPT =
  'Show front-facing worn surfaces only where naturally visible on the matched dressed pose; unavailable target areas remain visually absent.';
const NO_VISIBLE_REAR_STRUCTURE_POST_GENERATION_CHECK =
  'only front-facing naturally visible worn surfaces on the matched dressed character';
const CONTRADICTORY_FULL_CHARACTER_NEGATIVE_TERMS = new Set([
  'character subject remains',
  'skin pixels remain',
  'hair pixels remain',
]);
const SOURCE_POSE_PROMPT_VISUAL_CONCEPT_FILTER_PATTERNS = [
  /standalone garment/iu,
  /empty clothing product/iu,
  /Only draw/iu,
  /draw front-facing/iu,
  /do not add target pixels/iu,
  /adding source-free target pixels/iu,
  /source-free target pixels/iu,
  /source-free region completion/iu,
  /occluded-region fill/iu,
  /CSS repair/iu,
  /Photoshop transform/iu,
  /runtime repair/iu,
  /remove that occluder/iu,
  /increase extraction visibility/iu,
  /inventing or reshaping pixels/iu,
  /synthetic source surface/iu,
  /expos(?:e|ing) hidden cloth/iu,
  /hidden fabric/iu,
  /hidden cloth/iu,
  /rear collar/iu,
  /rear sleeve/iu,
  /hidden backside/iu,
  /back-facing garment structure/iu,
];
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
const SOURCE_POSE_IMAGE_EDIT_ENDPOINT_CONTRACT = {
  requiredEndpoint: '/v1/images/edits',
  forbiddenEndpoint: '/v1/images/generations',
  requiredInputImageCount: 2,
  outputFormat: 'png',
  outputCanvas: CANONICAL_IMAGE_SIZE,
  transparentBackgroundRequired: true,
  nativeTransparentRgbaRequired: true,
  rejectWhenEndpointUnavailable: true,
};
const MODEL_CONFIG = {
  mode: 'pending-source-pose-image-edit-executor',
  requiredOutput: '1024x1024 transparent PNG RGBA sRGB pose-matched full-character dressed source full canvas',
  imageInputRequired: true,
  sourcePoseRegenerationRequired: true,
  sourceImageEditRequired: false,
  productionWriteAllowed: false,
};
const SOURCE_POSE_SAFETY_POLICY = {
  policyId: 'full-outfit-source-pose-regeneration-v1',
  outputBoundary: 'draft full-character dressed source pose candidate only',
  fullOutfitSourceRole: 'style-and-outfit-identity-reference',
  basePoseRole: 'safe-neutral-opaque-geometry-authority',
  poseMatchedFullOutfitSourceOutputAllowed: true,
  fullCharacterDressedOutputRequired: true,
  wardrobeLayerOutputAllowed: false,
  sourcePixelExtractionAllowed: false,
  sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
  removeCharacterSubjectRequired: false,
  preserveSourceClothingPixelsRequired: false,
  sourceFreeNonVisibleStructureAllowed: false,
  sourceFreeNonVisibleOpeningAllowed: false,
  occludedStructureVisibleWhileWornAllowed: false,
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
    'non-source material changes',
    'changed visible outfit identity',
    'pose drift',
    'pose not matching base geometry',
    'changed perspective',
    'changed naturally visible source surfaces',
    'non-front-visible garment surface',
    'invalid unavailable target area',
    'layout workaround preview',
  ],
};
const BASE_NEGATIVE_PROMPT_TERMS = [
  'nude body',
  'undressed body',
  'underwear-only body',
  'transparent anatomy body',
  'skin detail reference body',
  'wardrobe layer output',
  'non-source material changes',
  'changed visible outfit identity',
  'changed clothing color',
  'changed visible outfit markings',
  'pose drift',
  'pose not matching base geometry',
  'changed perspective',
  'changed naturally visible source surfaces',
  'invalid unavailable target area',
  'segmentation mask output',
  'layout workaround preview',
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
  'manifest approved asset',
  'production layer',
];

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createCompanionSourcePoseImagegenRequestPackages({
  queueDocument,
  batchDate = createDefaultBatchDate(),
  candidateReviewSummaryDocument = null,
  generatedAt = new Date().toISOString(),
} = {}) {
  validateQueueDocument(queueDocument);
  validateBatchDate(batchDate);
  const requiredGeneratorModeChanges = createRequiredGeneratorModeChanges(candidateReviewSummaryDocument);
  const packages = createPrioritizedQueueItems(queueDocument.queueItems)
    .map(({ priority, queueItem }, queueItemIndex) => createRequestPackage({
      batchDate,
      priority: {
        ...priority,
        priorityRank: queueItemIndex + 1,
      },
      queueDocument,
      queueItem,
      requiredGeneratorModeChange: requiredGeneratorModeChanges.get(createQueueItemKey(queueItem)) ?? null,
    }));

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt,
    sourceQueuePath: queueDocument.sourceQueuePath ?? null,
    sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
    status: packages.length > 0 ? 'ready' : 'empty',
    totalPackageCount: packages.length,
    totalTaskCount: packages.reduce((totalTaskCount, requestPackage) => totalTaskCount + requestPackage.tasks.length, 0),
    summary: {
      generatorModeUpgradeCount: packages.filter((requestPackage) => requestPackage.generatorModeUpgrade).length,
      executorSwitchRequiredCount: packages.filter((requestPackage) =>
        requestPackage.generatorModeUpgrade?.switchGeneratorExecutorRequired === true).length,
    },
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
  candidateReviewSummaryDocument = null,
  generatedAt,
} = {}) {
  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate,
    candidateReviewSummaryDocument,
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
  priority,
  queueDocument,
  queueItem,
  requiredGeneratorModeChange,
}) {
  validateQueueItem(queueItem);
  const batchId = createBatchId({ batchDate, queueItem });
  const candidateOutputPath = readSourcePoseCandidateOutputPath(queueItem);
  const criticalAnchorChecks = createCriticalAnchorChecks(queueItem);
  const sourcePoseAlphaBBox = createSourcePoseAlphaBBoxContract(queueItem);
  const positivePrompt = createPositivePrompt({
    queueItem,
    candidateOutputPath,
    criticalAnchorChecks,
    requiredGeneratorModeChange,
    sourcePoseAlphaBBox,
  });
  const negativePrompt = createNegativePrompt(queueItem);
  const extractionVisibility = createExtractionVisibilityContract(queueItem);
  const task = createTask({
    batchId,
    candidateOutputPath,
    criticalAnchorChecks,
    extractionVisibility,
    negativePrompt,
    positivePrompt,
    queueItem,
    requiredGeneratorModeChange,
    sourcePoseAlphaBBox,
  });
  const modelConfig = createModelConfig(requiredGeneratorModeChange);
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
    modelConfigHash: createSha256(JSON.stringify(modelConfig)),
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
    modelConfig,
    generationContract: createGenerationContract(),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
    sourceQueue: {
      sourceMapPath: queueDocument.sourceMapPath ?? null,
      sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
      queueStatus: queueItem.status ?? null,
      blockedExtractionAction: queueItem.blockedExtractionAction ?? null,
      retryAction: queueItem.retryAction ?? null,
    },
    priority,
    affectedItems: structuredClone(queueItem.affectedItems ?? []),
    criticalAnchorChecks,
    ...(requiredGeneratorModeChange
      ? { generatorModeUpgrade: createGeneratorModeUpgrade(requiredGeneratorModeChange) }
      : {}),
    tasks: [task],
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    nextAllowedActionAfterApproval:
      'review the full-character source pose candidate before source-pixel extraction from this audit area',
    hashInputs,
    packageHash: createSha256(JSON.stringify(hashInputs)),
  };
}

function createTask({
  batchId,
  candidateOutputPath,
  criticalAnchorChecks,
  extractionVisibility,
  negativePrompt,
  positivePrompt,
  queueItem,
  requiredGeneratorModeChange,
  sourcePoseAlphaBBox,
}) {
  const promptHash = createSha256(positivePrompt);
  const negativePromptHash = createSha256(negativePrompt);
  const inputImages = createInputImages(queueItem);

  return {
    taskId: `${batchId}-${queueItem.pose}`,
    pose: queueItem.pose,
    generationRole: GENERATION_ROLE,
    outputRole: 'pose-matched-full-character-dressed-source',
    operationType: OPERATION_TYPE,
    generatorModeRequirement: requiredGeneratorModeChange?.nextRequiredGeneratorMode ?? DEFAULT_GENERATOR_MODE_REQUIREMENT,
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
    criticalAnchorChecks,
    sourcePoseAlphaBBox,
    ...(requiredGeneratorModeChange
      ? { generatorModeUpgrade: createGeneratorModeUpgrade(requiredGeneratorModeChange) }
      : {}),
    ...(requiresSourcePoseImageEditEndpoint(requiredGeneratorModeChange)
      ? { sourcePoseImageEditEndpointContract: structuredClone(SOURCE_POSE_IMAGE_EDIT_ENDPOINT_CONTRACT) }
      : {}),
    sourcePoseSafetyPolicy: structuredClone(SOURCE_POSE_SAFETY_POLICY),
    sourcePoseRegenerationContract: createSourcePoseRegenerationContract({
      candidateOutputPath,
      criticalAnchorChecks,
      extractionVisibility,
      queueItem,
      sourcePoseAlphaBBox,
    }),
    inputEditTargetPath: queueItem.currentSourceImagePath,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    wardrobeLayerOutputAllowed: false,
    wardrobeLayerExtractionAllowed: false,
    postGenerationPipeline: {
      nextStep: 'review-source-pose-candidate',
      approvalRequiredBeforeNextStep: true,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    postGenerationGate: {
      requiredChecks: [
      '1024x1024 PNG RGBA transparent',
      'full-character alpha bbox matches the base pose geometry tolerance',
      'native full-canvas output with no postprocess layout workaround',
      'character remains fully dressed in the requested outfit identity',
      'affected wardrobe slots remain visible enough for later source-pixel extraction',
      'critical wardrobe anchor regions contain actual target item pixels',
      NO_VISIBLE_REAR_STRUCTURE_POST_GENERATION_CHECK,
      'pose, camera, scale, head line, feet line, body proportions, and action match the safe base pose',
      'no nude, undressed, underwear-only, transparent anatomy, or skin-detail body reference',
      ],
      sourcePoseAlphaBBox,
      sourcePixelExtractionAllowedAfterApprovalOnly: true,
    },
  };
}

function createInputImages(queueItem) {
  return [
    {
      path: queueItem.currentSourceImagePath,
      role: 'style-and-outfit-identity-reference',
      required: true,
      textureAuthority: true,
      outfitIdentityAuthority: true,
      geometryAuthority: false,
      editTarget: false,
      pixelAuthority: false,
      usage: 'reference this existing dressed outfit for wardrobe identity, materials, palette, trim shapes, and character styling only',
    },
    {
      path: queueItem.basePosePath,
      role: 'safe-neutral-opaque-geometry-authority',
      required: true,
      textureAuthority: false,
      geometryAuthority: true,
      safeBodyReference: true,
      nudeOrUndressedBaseGenerationAllowed: false,
      usage: 'safe opaque geometry authority for canvas, camera, scale, head line, feet line, body proportions, hand positions, and action only',
    },
  ];
}

function createPositivePrompt({
  queueItem,
  candidateOutputPath,
  criticalAnchorChecks,
  requiredGeneratorModeChange,
  sourcePoseAlphaBBox,
}) {
  const affectedItemSummary = (queueItem.affectedItems ?? [])
    .map((affectedItem) => `${affectedItem.slot}/${affectedItem.itemId}`)
    .sort(compareAsciiStrings)
    .join(', ');
  const criticalAnchorPromptLines = createCriticalAnchorPromptLines(criticalAnchorChecks);
  const sourcePoseAlphaBBoxPromptLines = createSourcePoseAlphaBBoxPromptLines(sourcePoseAlphaBBox);

  return [
    'pose-aligned dressed reference audit task.',
    `Source outfit: ${queueItem.sourceOutfitId}.`,
    `Pose: ${queueItem.pose}.`,
    `Affected future extraction items: ${affectedItemSummary || 'none'}.`,
    `Image 1 style and outfit identity reference: ${queueItem.currentSourceImagePath}.`,
    `Image 2 geometry authority: ${queueItem.basePosePath}.`,
    `Draft output path: ${candidateOutputPath}.`,
    'Create a draft pose-aligned dressed reference candidate only for front-visible worn surfaces; 这是姿态对齐的穿着参考候选，不是衣物图层。',
    'Match Image 2 canvas, camera, scale, head line, feet line, hand positions, body proportions, and action exactly.',
    'Use Image 1 only for outfit identity, visible fabric style, color palette, accessories, hair identity, and cute lively character expression.',
    'The generated full-character source may proceed to later extraction only when naturally visible front-worn pixels pass review.',
    'Affected wardrobe slots appear only where naturally visible on the Image 2 dressed body.',
    'Affected wardrobe slots stay clear of props, UI elements, and preview objects; Image 2 body pose remains the geometry authority even when slot visibility is low.',
    'If Image 1 has a notebook or other non-body foreground object over the outfit, use Image 1 outfit identity only where the outfit can remain naturally visible on Image 2 without changing body pose.',
    'Natural pose and body overlap take priority over extraction visibility; low-visibility slots should fail review instead of being expanded.',
    FULL_CHARACTER_SUBJECT_PRESERVATION_PROMPT,
    SOURCE_FREE_TARGET_PIXEL_REJECTION_PROMPT,
    'Keep the result cute, lively, playful, and clearly different for this pose while preserving the same Q-version character identity.',
    'Use only neutral opaque base or existing base pose art as geometry authority; never generate nude, undressed, underwear-only, transparent anatomy, or skin-detail body references.',
    'Output a native 1024x1024 transparent PNG RGBA sRGB full canvas; full canvas geometry, transparent background, and RGBA channels are required.',
    ...createGeneratorModeUpgradePromptLines(requiredGeneratorModeChange),
    ...sourcePoseAlphaBBoxPromptLines,
    ...criticalAnchorPromptLines,
    'This is a pose-aligned dressed reference candidate, not a layer, extraction output, layout workaround preview, or production asset.',
    'A later source-pixel extraction script will isolate same-coordinate clothing pixels after approval; this output remains the full dressed character source candidate.',
  ].join('\n');
}

function createSourcePoseAlphaBBoxPromptLines(sourcePoseAlphaBBox) {
  if (sourcePoseAlphaBBox === null) {
    return [];
  }

  const { baseVisibleBBox, tolerancePx } = sourcePoseAlphaBBox;

  return [
    'Source pose alpha bbox authority:',
    `The full-character visible alpha bbox must match Image 2 base alpha bbox minimumX=${baseVisibleBBox.minimumX}, minimumY=${baseVisibleBBox.minimumY}, maximumX=${baseVisibleBBox.maximumX}, maximumY=${baseVisibleBBox.maximumY}; bbox tolerance ${tolerancePx} px.`,
    'Hair, skirt, headwear, limbs, shoes, transparent fringe, and antialias glow must stay inside this bbox tolerance.',
    'If Image 1 outfit art cannot align to Image 2 geometry using naturally visible pixels, reject the candidate.',
  ];
}

function createGeneratorModeUpgradePromptLines(requiredGeneratorModeChange) {
  if (!requiredGeneratorModeChange) {
    return [];
  }

  return [
    `Required generator mode: ${requiredGeneratorModeChange.nextRequiredGeneratorMode}.`,
    ...(requiresGeneratorExecutorSwitch(requiredGeneratorModeChange)
      ? ['Switch generator executor before retrying; the previous executor already failed after this native transparent mode requirement was applied.']
      : []),
    'Previous non-native image output path, built-in preview export, resized bitmap, RGB-only PNG, or checkerboard-backed output is invalid as the next source candidate.',
    'The next candidate must be emitted natively as a 1024x1024 transparent PNG with RGBA channels; outputs requiring postprocess layout changes are invalid.',
  ];
}

function createCriticalAnchorPromptLines(criticalAnchorChecks) {
  if (criticalAnchorChecks.length === 0) {
    return [];
  }

  return [
    'Critical wardrobe extraction anchors:',
    ...criticalAnchorChecks.map((anchorCheck) =>
      `${anchorCheck.code}: ${anchorCheck.slot}/${anchorCheck.itemId} ${anchorCheck.anchorId} approval check near canvas coordinate (${anchorCheck.x}, ${anchorCheck.y}) radius ${anchorCheck.radius}; naturally visible source-pose pixels should provide at least ${anchorCheck.minimumMatchingPixelCount} matching pixels.`),
    'Anchors are validation-only checks; if naturally visible source pixels are insufficient, reject.',
    'If an anchor cannot be satisfied by naturally visible target pixels while preserving Image 2 body pose and natural placement, reject the candidate.',
    'These anchor regions must contain naturally visible target pixels, not background, legwear, skirt, hand, bow-only decoration, shadow, green-screen pixels, unrelated slot pixels, or invalid filler.',
    'Outputs with target pixels outside these anchor radii must be rejected; postprocess layout changes cannot be used to reach the anchors.',
  ];
}

function createNegativePrompt(queueItem) {
  const sourceNegativePrompt = queueItem.promptContract?.negativePrompt;
  const negativePromptTerms = [
    ...BASE_NEGATIVE_PROMPT_TERMS,
    ...(typeof sourceNegativePrompt === 'string' && sourceNegativePrompt.length > 0
      ? sourceNegativePrompt.split(',').map((term) => term.trim()).filter(Boolean)
      : []),
  ].filter((term) =>
    !CONTRADICTORY_FULL_CHARACTER_NEGATIVE_TERMS.has(term.toLowerCase())
    && !isForbiddenSourcePosePromptVisualConcept(term)
  );

  return [...new Set(negativePromptTerms)].join(', ');
}

function isForbiddenSourcePosePromptVisualConcept(text) {
  return SOURCE_POSE_PROMPT_VISUAL_CONCEPT_FILTER_PATTERNS.some((pattern) => pattern.test(text));
}

function createSourcePoseRegenerationContract({
  queueItem,
  candidateOutputPath,
  criticalAnchorChecks,
  extractionVisibility,
  sourcePoseAlphaBBox,
}) {
  return {
    currentSourceImagePath: queueItem.currentSourceImagePath,
    basePosePath: queueItem.basePosePath,
    outputPath: candidateOutputPath,
    regenerationOperation: 'pose-match-full-character-dressed-source',
    outputBoundary: 'draft full-character dressed source pose candidate only',
    geometryAuthority: 'safe-neutral-opaque-base',
    outfitIdentityAuthority: 'current-dressed-source-outfit',
    sourcePixelExtractionAllowedAfterApprovalOnly: true,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    extractionVisibility,
    criticalAnchorChecks,
    sourcePoseAlphaBBox,
    wardrobeLayerOutputAllowed: false,
    sourceFreeNonVisibleOpeningAllowed: false,
    occludedStructureVisibleWhileWornAllowed: false,
    outputHardSpec: structuredClone(queueItem.outputHardSpec ?? OUTPUT_HARD_SPEC),
  };
}

function createSourcePoseAlphaBBoxContract(queueItem) {
  const baseVisibleBBox = findFirstBaseVisibleBBox(queueItem);

  if (baseVisibleBBox === null) {
    return null;
  }

  return {
    baseVisibleBBox,
    tolerancePx: SOURCE_POSE_ALPHA_BBOX_TOLERANCE_PX,
  };
}

function findFirstBaseVisibleBBox(queueItem) {
  const affectedItems = Array.isArray(queueItem.affectedItems) ? queueItem.affectedItems : [];

  for (const affectedItem of affectedItems) {
    const baseVisibleBBox = affectedItem?.compatibility?.baseVisibleBBox;

    if (isValidVisibleBBox(baseVisibleBBox)) {
      return {
        minimumX: baseVisibleBBox.minimumX,
        minimumY: baseVisibleBBox.minimumY,
        maximumX: baseVisibleBBox.maximumX,
        maximumY: baseVisibleBBox.maximumY,
      };
    }
  }

  return null;
}

function isValidVisibleBBox(visibleBBox) {
  if (!isPlainObject(visibleBBox)) {
    return false;
  }

  return ['minimumX', 'minimumY', 'maximumX', 'maximumY'].every(
    (coordinateName) => Number.isInteger(visibleBBox[coordinateName]) && visibleBBox[coordinateName] >= 0,
  );
}

function createCriticalAnchorChecks(queueItem) {
  const criticalAnchorChecks = queueItem.criticalAnchorChecks;

  if (criticalAnchorChecks === undefined || criticalAnchorChecks === null) {
    return [];
  }

  if (!Array.isArray(criticalAnchorChecks)) {
    throw new Error('criticalAnchorChecks must be an array when present');
  }

  return criticalAnchorChecks.map((anchorCheck, anchorCheckIndex) =>
    createCriticalAnchorCheck({
      anchorCheck,
      anchorCheckIndex,
    }));
}

function createCriticalAnchorCheck({ anchorCheck, anchorCheckIndex }) {
  if (!isPlainObject(anchorCheck)) {
    throw new Error(`criticalAnchorChecks[${anchorCheckIndex}] must be an object`);
  }

  return {
    code: validateCriticalAnchorString(anchorCheck.code, `criticalAnchorChecks[${anchorCheckIndex}].code`),
    slot: validateCriticalAnchorString(anchorCheck.slot, `criticalAnchorChecks[${anchorCheckIndex}].slot`),
    itemId: validateCriticalAnchorString(anchorCheck.itemId, `criticalAnchorChecks[${anchorCheckIndex}].itemId`),
    anchorId: validateCriticalAnchorString(anchorCheck.anchorId, `criticalAnchorChecks[${anchorCheckIndex}].anchorId`),
    x: validateNonNegativeInteger(anchorCheck.x, `criticalAnchorChecks[${anchorCheckIndex}].x`),
    y: validateNonNegativeInteger(anchorCheck.y, `criticalAnchorChecks[${anchorCheckIndex}].y`),
    radius: validatePositiveInteger(anchorCheck.radius, `criticalAnchorChecks[${anchorCheckIndex}].radius`),
    minimumMatchingPixelCount: validatePositiveInteger(
      anchorCheck.minimumMatchingPixelCount,
      `criticalAnchorChecks[${anchorCheckIndex}].minimumMatchingPixelCount`,
    ),
    rgbMaximum: validateRgbTriplet(anchorCheck.rgbMaximum, `criticalAnchorChecks[${anchorCheckIndex}].rgbMaximum`),
    alphaMinimum: validateAlphaMinimum(anchorCheck.alphaMinimum, `criticalAnchorChecks[${anchorCheckIndex}].alphaMinimum`),
  };
}

function createExtractionVisibilityContract(queueItem) {
  const affectedSlots = Array.from(new Set(
    (queueItem.affectedItems ?? [])
      .map((affectedItem) => affectedItem?.slot)
      .filter((slot) => typeof slot === 'string' && slot.length > 0),
  )).sort(compareAsciiStrings);

  return {
    required: true,
    affectedSlots,
    noForegroundOccludersOverAffectedSlots: true,
    occluderRemovalAllowedForSourcePoseRegeneration: true,
    wardrobeLayerOutputAllowed: false,
    productionCopyAllowed: false,
  };
}

function createPrioritizedQueueItems(queueItems) {
  return queueItems
    .map((queueItem, originalIndex) => ({
      originalIndex,
      priority: createSourcePosePriority(queueItem),
      queueItem,
    }))
    .sort(comparePrioritizedQueueItems);
}

function createSourcePosePriority(queueItem) {
  const affectedItemCount = Array.isArray(queueItem.affectedItems) ? queueItem.affectedItems.length : 0;
  const affectedSlotCount = new Set(
    (queueItem.affectedItems ?? [])
      .map((affectedItem) => affectedItem?.slot)
      .filter((slot) => typeof slot === 'string' && slot.length > 0),
  ).size;

  return {
    priorityRank: null,
    priorityScore: affectedItemCount * PRIORITY_SCORE_MULTIPLIER + affectedSlotCount,
    affectedItemCount,
    affectedSlotCount,
    reason: 'larger affected wardrobe surface unlocks more downstream source-pixel extraction packages',
  };
}

function comparePrioritizedQueueItems(leftQueueItem, rightQueueItem) {
  const scoreDelta = rightQueueItem.priority.priorityScore - leftQueueItem.priority.priorityScore;
  if (scoreDelta !== 0) {
    return scoreDelta;
  }

  const sourceOutfitDelta = compareAsciiStrings(
    leftQueueItem.queueItem.sourceOutfitId,
    rightQueueItem.queueItem.sourceOutfitId,
  );
  if (sourceOutfitDelta !== 0) {
    return sourceOutfitDelta;
  }

  const poseDelta = compareAsciiStrings(leftQueueItem.queueItem.pose, rightQueueItem.queueItem.pose);
  if (poseDelta !== 0) {
    return poseDelta;
  }

  return leftQueueItem.originalIndex - rightQueueItem.originalIndex;
}

function readSourcePoseCandidateOutputPath(queueItem) {
  return queueItem.candidateOutputPath;
}

function createModelConfig(requiredGeneratorModeChange) {
  if (!requiredGeneratorModeChange) {
    return structuredClone(MODEL_CONFIG);
  }

  const switchGeneratorExecutorRequired = requiresGeneratorExecutorSwitch(requiredGeneratorModeChange);

  return {
    ...structuredClone(MODEL_CONFIG),
    mode: requiredGeneratorModeChange.nextRequiredGeneratorMode,
    requiredNativeTransparentOutput: true,
    previousGeneratorOutputSpecFailureCount: requiredGeneratorModeChange.generatorOutputSpecBlockedAttemptCount,
    ...(switchGeneratorExecutorRequired ? { switchGeneratorExecutorRequired } : {}),
  };
}

function createGeneratorModeUpgrade(requiredGeneratorModeChange) {
  const switchGeneratorExecutorRequired = requiresGeneratorExecutorSwitch(requiredGeneratorModeChange);

  return {
    reason: 'repeated-generator-output-spec-failures',
    attemptCount: requiredGeneratorModeChange.attemptCount,
    generatorOutputSpecBlockedAttemptCount: requiredGeneratorModeChange.generatorOutputSpecBlockedAttemptCount,
    requiredGeneratorModeNotHonoredAttemptCount: requiredGeneratorModeChange.requiredGeneratorModeNotHonoredAttemptCount,
    switchGeneratorExecutorRequired,
    latestReviewPath: requiredGeneratorModeChange.latestReviewPath,
  };
}

function requiresGeneratorExecutorSwitch(requiredGeneratorModeChange) {
  return requiredGeneratorModeChange.requiredGeneratorModeNotHonoredAttemptCount > 0;
}

function requiresSourcePoseImageEditEndpoint(requiredGeneratorModeChange) {
  return requiredGeneratorModeChange !== null
    && (
      requiredGeneratorModeChange.nextRequiredGeneratorMode === NATIVE_TRANSPARENT_GENERATOR_MODE_REQUIREMENT
      || requiresGeneratorExecutorSwitch(requiredGeneratorModeChange)
    );
}

function createRequiredGeneratorModeChanges(candidateReviewSummaryDocument) {
  const requiredGeneratorModeChanges = new Map();
  const summaryChanges = candidateReviewSummaryDocument?.summary?.requiredGeneratorModeChanges;

  if (!Array.isArray(summaryChanges)) {
    return requiredGeneratorModeChanges;
  }

  for (const requiredGeneratorModeChange of summaryChanges) {
    if (!isPlainObject(requiredGeneratorModeChange)) {
      continue;
    }

    const normalizedRequiredGeneratorModeChange = normalizeRequiredGeneratorModeChange(requiredGeneratorModeChange);
    if (!normalizedRequiredGeneratorModeChange) {
      continue;
    }

    requiredGeneratorModeChanges.set(createQueueItemKey(normalizedRequiredGeneratorModeChange), normalizedRequiredGeneratorModeChange);
  }

  return requiredGeneratorModeChanges;
}

function normalizeRequiredGeneratorModeChange(requiredGeneratorModeChange) {
  if (
    typeof requiredGeneratorModeChange.sourceOutfitId !== 'string'
    || !SAFE_PATH_SEGMENT_PATTERN.test(requiredGeneratorModeChange.sourceOutfitId)
    || typeof requiredGeneratorModeChange.pose !== 'string'
    || !SAFE_PATH_SEGMENT_PATTERN.test(requiredGeneratorModeChange.pose)
    || typeof requiredGeneratorModeChange.nextRequiredGeneratorMode !== 'string'
    || requiredGeneratorModeChange.nextRequiredGeneratorMode.length === 0
  ) {
    return null;
  }

  return {
    sourceOutfitId: requiredGeneratorModeChange.sourceOutfitId,
    pose: requiredGeneratorModeChange.pose,
    attemptCount: normalizeNonNegativeInteger(requiredGeneratorModeChange.attemptCount),
    generatorOutputSpecBlockedAttemptCount: normalizeNonNegativeInteger(
      requiredGeneratorModeChange.generatorOutputSpecBlockedAttemptCount,
    ),
    requiredGeneratorModeNotHonoredAttemptCount: normalizeNonNegativeInteger(
      requiredGeneratorModeChange.requiredGeneratorModeNotHonoredAttemptCount,
    ),
    nextRequiredGeneratorMode: requiredGeneratorModeChange.nextRequiredGeneratorMode,
    latestReviewPath:
      typeof requiredGeneratorModeChange.latestReviewPath === 'string'
        ? requiredGeneratorModeChange.latestReviewPath
        : null,
  };
}

function normalizeNonNegativeInteger(value) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 0) {
    return 0;
  }

  return numericValue;
}

function createQueueItemKey(queueItem) {
  return `${queueItem.sourceOutfitId}\u0000${queueItem.pose}`;
}

function createGenerationContract() {
  return {
    operationType: OPERATION_TYPE,
    generationRole: GENERATION_ROLE,
    outputBoundary: 'draft full-character dressed source pose candidate only',
    wardrobeLayerExtractionAllowed: false,
    sourcePixelExtractionAllowed: true,
    sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
    sourcePoseRegenerationRequired: true,
    sourceImageEditRequired: false,
    removeCharacterSubjectRequired: false,
    preserveSourceClothingPixelsRequired: false,
    sourceFreeNonVisibleStructureAllowed: false,
    sourceFreeNonVisibleOpeningAllowed: false,
    occludedStructureVisibleWhileWornAllowed: false,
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
    url: task.sourcePoseImageEditEndpointContract?.requiredEndpoint ?? '/v1/images/generations',
    body: {
      operationType: task.operationType,
      generationRole: task.generationRole,
      prompt: task.positivePrompt,
      negativePrompt: task.negativePrompt,
      size: task.imageSize,
      transparentBackground: task.transparentOutputRequired,
      outputPath: task.outputPath,
      inputImages: task.inputImages,
      generatorModeRequirement: task.generatorModeRequirement,
      generatorModeUpgrade: task.generatorModeUpgrade ?? null,
      sourcePoseImageEditEndpointContract: task.sourcePoseImageEditEndpointContract ?? null,
      outputHardSpec: task.outputHardSpec,
      criticalAnchorChecks: task.criticalAnchorChecks,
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
    summary: result.summary,
    generationContract: result.generationContract,
    productionCopyAllowed: result.productionCopyAllowed,
    manifestApprovalAllowed: result.manifestApprovalAllowed,
    packages: result.packages.map((requestPackage, packageIndex) => ({
      batchId: requestPackage.batchId,
      sourceOutfitId: requestPackage.sourceOutfitId,
      pose: requestPackage.pose,
      priorityRank: requestPackage.priority.priorityRank,
      priorityScore: requestPackage.priority.priorityScore,
      affectedItemCount: requestPackage.priority.affectedItemCount,
      affectedSlotCount: requestPackage.priority.affectedSlotCount,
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

function validateCriticalAnchorString(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }

  return value;
}

function validateNonNegativeInteger(value, fieldName) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 0) {
    throw new Error(`${fieldName} must be a non-negative integer`);
  }

  return numericValue;
}

function validatePositiveInteger(value, fieldName) {
  const numericValue = Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 1) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return numericValue;
}

function validateAlphaMinimum(value, fieldName) {
  const numericValue = value === undefined ? 1 : Number(value);

  if (!Number.isInteger(numericValue) || numericValue < 0 || numericValue > 255) {
    throw new Error(`${fieldName} must be an integer from 0 to 255`);
  }

  return numericValue;
}

function validateRgbTriplet(value, fieldName) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error(`${fieldName} must be an RGB triplet`);
  }

  return value.map((channelValue, channelIndex) => {
    const numericValue = Number(channelValue);

    if (!Number.isInteger(numericValue) || numericValue < 0 || numericValue > 255) {
      throw new Error(`${fieldName}[${channelIndex}] must be an integer from 0 to 255`);
    }

    return numericValue;
  });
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
    } else if (argumentName === '--candidate-review-summary') {
      cliOptions.candidateReviewSummaryPath = argumentValue;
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
  const resolvedCandidateReviewSummaryPath = resolveProjectInputPath(
    cliOptions.candidateReviewSummaryPath ?? DEFAULT_CANDIDATE_REVIEW_SUMMARY_PATH,
  );
  const queueDocument = await loadJsonFile(resolvedQueuePath);
  const candidateReviewSummaryDocument = await loadOptionalJsonFile(resolvedCandidateReviewSummaryPath);
  const writeResult = await writeCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    outputDirectory: cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY,
    summaryPath: cliOptions.summaryPath ?? DEFAULT_SUMMARY_PATH,
    batchDate: cliOptions.batchDate ?? createDefaultBatchDate(),
    candidateReviewSummaryDocument,
  });

  console.log(JSON.stringify({
    totalPackageCount: writeResult.result.totalPackageCount,
    totalTaskCount: writeResult.result.totalTaskCount,
    outputDirectory: normalizeMaybeProjectRelativePath(resolveProjectInputPath(cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY)),
    summaryPath: normalizeMaybeProjectRelativePath(writeResult.summaryPath),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

async function loadOptionalJsonFile(filePath) {
  try {
    return await loadJsonFile(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
