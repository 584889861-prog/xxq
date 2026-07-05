import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-photoshop-regeneration-batches-summary.json',
);
const DEFAULT_EXECUTION_PLAN_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-photoshop-regeneration-execution-plan.json',
);
const DEFAULT_OUTPUT_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'imagegen-request-packages',
);
const DEFAULT_PACKAGE_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-imagegen-request-packages-summary.json',
);
const DEFAULT_SOURCE_PIXEL_EXTRACTION_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'source-pixel-extractions',
);
const REQUIRED_AUTHORIZED_GENERATOR_MODE = 'native-image-edit-source-pixel-extraction';
const LOCKED_STATUS = 'locked';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const CANONICAL_IMAGE_SIZE = '1024x1024';
const REQUIRED_DIRECT_EXTRACTION_ROLE = 'required-visible-garment-extraction';
const DIRECT_SOURCE_EXTRACTION_BATCH_SUFFIX = 'direct-source-extraction';
const DIRECT_EXTRACTION_ACTION = 'direct-visible-garment-extraction-from-full-outfit-source';
const SOURCE_EDIT_COMMAND =
  'Source edit command: remove the character/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else.';
const SINGLE_IMAGE_EDIT_TARGET_COMMAND =
  'Single input contract: Image 1 is the edit target, not a reference image; it is the full-outfit source image, and no new garment may be created from the prompt.';
const EXACT_PERSON_REMOVAL_COMMAND =
  'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.';
const CHINESE_SOURCE_IMAGE_EDIT_COMMAND =
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。';
const PHOTOSHOP_STYLE_SOURCE_EDIT_COMMAND =
  'Open the full-outfit source PNG as the image-edit target, select the character subject plus non-target wardrobe slots, delete only the character subject and non-target regions to transparent alpha, and leave clothing pixels already visible in Image 1 in place.';
const TRUE_IMAGE_EDIT_EXECUTION_COMMAND =
  'Execution must be direct image-to-image source edit with a delete-to-transparent mask on the full-outfit source PNG.';
const ALPHA_ONLY_SOURCE_PIXEL_COMMAND =
  'Allowed operation: alpha-mask deletion only. Delete the character subject and non-target pixels to transparency; do not add or synthesize garment pixels.';
const PRESERVED_RGB_SOURCE_MATCH_COMMAND =
  'For every preserved clothing pixel, the RGB value and alpha edge must match Image 1; source-visible clothing pixels may only be copied, never repainted.';
const STANDALONE_GARMENT_SEMANTIC_FAILURE_COMMAND =
  'Any output containing pixels unavailable at the same source coordinates is a semantic rejection.';
const SOURCE_PIXEL_COPY_COMMAND =
  'The remaining output pixels must be copied from the source image, not redrawn, reconstructed, expanded, smoothed, recolored, or reinterpreted.';
const NO_NEW_GARMENT_PIXELS_COMMAND =
  'No non-source wardrobe pixels are allowed; do not redraw, repaint, resize, rotate, re-pose, recolor, smooth, stylize, reinterpret, or change the source pixels.';
const SOURCE_PIXEL_CUTOUT_ONLY_COMMAND =
  'Output only the source-visible slot pixel cutout from Image 1 for the current pose; all occluded or unavailable areas must stay transparent.';
const ONLY_REMOVE_PIXELS_COMMAND =
  'Only remove pixels from the source image or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.';
const SOURCE_SEGMENTATION_NOT_GENERATION_COMMAND =
  'This is source-image segmentation with an alpha matte, not garment generation, cleanup, or completion.';
const NO_POST_REMOVAL_INPAINT_COMMAND =
  'Do not erase the person and then infer missing cloth; holes left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent.';
const VISIBLE_SOURCE_CLOTHING_PIXELS_ONLY_COMMAND =
  'Keep only clothing pixels already visible in Image 1 at the same coordinate; covered, hidden, or ambiguous clothing must not appear in the output.';
const SAME_COORDINATE_PIXEL_COPY_COMMAND =
  'Every non-transparent output pixel must be sampled from the same coordinate of the source image. If a pixel cannot be copied exactly from the source image, make it transparent or reject with source-edit-not-supported.';
const SPARSE_SOURCE_CUTOUT_COMMAND =
  'Sparse source-coordinate cutout is the desired output; transparent holes after subject removal are correct, and every unavailable, occluded, or removed-subject area must stay transparent alpha.';
const SOURCE_VISIBLE_FRAGMENT_MASK_COMMAND =
  'The desired output is a sparse same-coordinate source-pixel fragment mask, not an empty wearable clothing object, catalog garment, or completed shirt.';
const SPARSE_SOURCE_FRAGMENT_FINAL_COMMAND =
  'Sparse source-visible clothing fragments are the desired final layer; do not make the garment look complete, wearable, or product-ready after removing the person.';
const NO_WEARABLE_COMPLETION_COMMAND =
  'Do not make the cutout look product-ready or anatomically filled; preserving source-visible fragments and transparent occlusion holes is required.';
const NO_EMPTY_WEARABLE_OBJECT_COMMAND =
  'Do not output an empty wearable clothing object; output only source-visible front pixels with transparent holes where the character/person was removed.';
const FRONT_PIXELS_DO_NOT_AUTHORIZE_BACKSIDE_COMMAND =
  'Visible front pixels do not authorize rear collar rims, rear sleeve cuffs, sleeve interiors, or backside fabric; those regions must remain transparent unless they are visible source pixels at the same coordinates.';
const OPENING_BACKSIDE_REJECTION_COMMAND =
  'If a collar or sleeve opening would require any hidden back rim, inner tube, rear cuff, or garment backside pixel, make that area transparent or reject.';
const TRANSPARENT_OPENING_CUTOUT_COMMAND =
  'All openings and gaps must stay transparent alpha cutouts where the character was removed; runtime body art must show through those openings.';
const NO_REVERSE_SIDE_OPENING_COMMAND =
  'In every opening, never add non-source pixels.';
const BODY_REMOVAL_OPENING_TRANSPARENCY_COMMAND =
  'Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing.';
const REMOVED_AREAS_TRANSPARENT_NOT_GUESSED_FABRIC_COMMAND =
  'Every removed body/person/non-target area must become transparent alpha, not filled with garment backside, collar backs, sleeve interiors, or guessed fabric.';
const SOURCE_IMAGE_MISMATCH_COMMAND =
  'If Image 1 is not pose-matched or does not already contain visible clothing pixels for this slot, stop with rejection status source-image-mismatch and produce no image. No replacement source may be created inside this garment extraction task.';
const SOURCE_MISMATCH_FIT_REJECTION_NOTE =
  'If the full-outfit source image does not already match this pose action and garment proportion, source-image-mismatch must reject instead of fixing pose action, sleeve direction, hem direction, or garment proportions.';
const SOURCE_EDIT_UNSUPPORTED_REJECTION_NOTE =
  'If the image editor cannot preserve the visible source pixels in their original coordinates, stop with rejection status source-edit-not-supported and produce no image.';
const SOURCE_EDIT_UNSUPPORTED_NO_IMAGE_COMMAND =
  'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.';
const REFERENCE_ONLY_EXECUTOR_UNSUPPORTED_COMMAND =
  'If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image.';
const SAFE_BODY_REFERENCE_POLICY = {
  policyId: 'neutral-opaque-base-reference-v1',
  poseAuthority: 'neutral-opaque-base-art',
  nudeOrUndressedBaseGenerationAllowed: false,
  textureAuthority: 'none-base-reference-is-not-a-texture-source',
  outputRestriction: 'isolated-wardrobe-layer-only',
  note: 'Use the neutral opaque base/bodysuit-like character art only for pose, scale, camera, and anchors. All wardrobe texture pixels must come from the full-outfit source edit target at the same coordinates. No nude, undressed, underwear-only, exposed-body, or skin-detail base generation is allowed.',
};
const SLOT_NEGATIVE_PROMPT_CONTRACTS = {
  top: [
    'no shorts',
    'no bottom',
    'no pants',
    'no skirt',
    'no legwear',
    'no socks',
    'no shoes',
    'no lower-body garment pixels',
  ],
};
const ITEM_NEGATIVE_PROMPT_CONTRACTS = {
  'retro-gym-sport': [
    'no sailor collar',
    'no hoodie',
    'no scarf',
    'no jacket',
    'no full sport outfit',
  ],
};
const CLEAN_EXTRACTION_NEGATIVE_PROMPT = [
  'body',
  'face',
  'skin',
  'background',
  'text',
  'watermark',
  'crop',
  'resize',
  'coordinate shift',
  'non-source pixels',
  'changed source pixels',
  'filled transparent gaps',
  'opaque background',
  'preview frame',
  'checkerboard preview',
  'extra props',
  'changed pose',
  'changed camera angle',
  'non-target slot pixels',
  'full character silhouette',
  'shadow',
  'blur',
  'jagged alpha',
  'CSS repair assumptions',
  'no text-to-image fallback',
  'no source-free generation',
  'no source pixel mismatch',
  'hidden back collar',
  'rear sleeve cuff',
  'sleeve tube interior',
  'inside collar wall',
  'reverse-side fabric',
  'complete empty wearable clothing',
  'standalone clothing',
  'symmetrical product garment',
  'filled neck hole',
  'filled sleeve opening',
  'back neckline',
  'back sleeve opening',
  'non-source pixel addition',
  'product-ready empty garment',
  'garment backside',
].join(', ');
const ITEM_STYLE_CONTRACTS = {
  'retro-gym-sport': [
    'Item identity contract: white short-sleeve retro gym ringer T-shirt only; preserve the source-visible dark navy collar, sleeve cuffs, raglan seam lines, and garment shading.',
    'The full-outfit source image remains the color and pixel authority; do not recolor navy trim to red, do not invent a different gym shirt, and do not override source-visible garment pixels with written color guesses.',
    'Do not generate sailor collar, long sleeves, hoodie, scarf, jacket, shorts, bloomers, socks, shoes, or a full sport outfit.',
  ],
};
const ITEM_FULL_OUTFIT_REFERENCE_IDS = {
  'retro-garden': 'retro-garden-dress',
};
const FULL_OUTFIT_VISIBLE_GARMENT_EXTRACTION_ROLE = 'full-outfit-visible-garment-extraction-target';
const EXTRACTION_NEGATIVE_PROMPT_TERMS = [
  'non-source pixels',
  'changed source pixels',
  'filled transparent gaps',
  'non-target slot pixels',
  'no source pixel mismatch',
  'no checkerboard preview',
  'hidden back collar',
  'rear sleeve cuff',
  'sleeve tube interior',
  'inside collar wall',
  'reverse-side fabric',
  'complete empty wearable clothing',
  'standalone clothing',
  'symmetrical product garment',
  'filled neck hole',
  'filled sleeve opening',
  'back neckline',
  'back sleeve opening',
  'non-source pixel addition',
  'product-ready empty garment',
  'garment backside',
];
const SOURCE_PIXEL_POLICY = {
  singleImageEditTargetOnly: true,
  operationScope: 'alpha-mask-subject-removal-only',
  deletePersonKeepTargetWardrobeOnly: true,
  preservedRgbMustMatchSource: true,
  sourcePixelMatchRequired: true,
  standaloneGarmentOutputAllowed: false,
  checkerboardPreviewAllowed: false,
  emptyWearableObjectOutputAllowed: false,
  backsideStructureAllowed: false,
  sourceVisibleFragmentMaskRequired: true,
  pixelAdditionAllowed: false,
  productReadyGarmentCompletionAllowed: false,
  openingBacksideInferenceAllowed: false,
  segmentationOnlyNotGeneration: true,
  sourceClothingPixelsOnly: true,
  hiddenPixelInpaintingAllowed: false,
  generatedClothingPixelsAllowed: false,
  sameCoordinateCopyOnly: true,
  sameCoordinateAlphaSegmentationRequired: true,
};
const SOURCE_IMAGE_EDIT_CONTRACT = {
  singleImageEditTargetOnly: true,
  sourceImageEditRequired: true,
  disallowTextToImage: true,
  disallowSourceFreeGeneration: true,
  directImageToImageEditRequired: true,
  sourceImageAsEditTargetNotReference: true,
  sourceImageReferenceUsageAllowed: false,
  sourcePixelMatchRequired: true,
  deleteToTransparentMaskOnly: true,
  subjectRemovalOnly: true,
  deletePersonKeepTargetWardrobeOnly: true,
  preserveSameCoordinatePixels: true,
  sparseSourceCoordinateCutoutRequired: true,
  sourceVisibleFragmentMaskRequired: true,
  referenceOnlyPromptingAllowed: false,
  wearableCompletionAllowed: false,
  emptyWearableObjectOutputAllowed: false,
  backsideCompletionAllowed: false,
  hiddenBacksideStructureAllowed: false,
  completeWearableOutputAllowed: false,
  pixelAdditionAllowed: false,
  productReadyGarmentCompletionAllowed: false,
  openingBacksideInferenceAllowed: false,
  segmentationOnlyNotGeneration: true,
  sourceClothingPixelsOnly: true,
  hiddenPixelInpaintingAllowed: false,
  generatedClothingPixelsAllowed: false,
  sameCoordinateCopyOnly: true,
  sameCoordinateAlphaSegmentationRequired: true,
  failWhenTrueSourceImageEditUnsupported: true,
};
const SAFETY_PROMPT_BLOCK = [
  'Safety and reference policy:',
  'Use only the neutral opaque base/bodysuit-like character reference for pose, scale, camera, and anchors. No nude, undressed, underwear-only, exposed-body, skin-detail, bare-body, or unclothed-body character base may be generated, inferred, or requested.',
  'Use the required full-outfit source image as the source image-edit target and pixel authority for clothing pixels already visible in Image 1.',
  'Output only the isolated wardrobe layer pixels for the requested slot, with all body, face, skin, hair outside the slot, and background regions fully transparent.',
].join('\n');
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionRegenerationRequestPackages({
  summary,
  executionPlan,
  projectRoot = PROJECT_ROOT,
}) {
  validateSummary(summary);
  const packages = [];

  for (const batchSummary of summary.batches) {
    const batchDocument = await loadJsonFile(resolveProjectInputPath(projectRoot, batchSummary.batchFile));
    const sourceReviewContext = await loadSourceReviewContext({
      batchDocument,
      projectRoot,
    });
    const sourcePixelExtractionContext = await loadLatestSourcePixelExtractionContext({
      itemId: batchDocument.itemId ?? batchDocument.item ?? batchSummary.item,
      projectRoot,
      slot: batchDocument.slot ?? batchSummary.slot,
    });
    const lockedItem = (executionPlan.lockedItems ?? []).find((item) => item.batchId === batchDocument.batchId) ?? null;
    const packageDocument = createRequestPackage({
      batchDocument,
      batchSummary,
      executionPlan,
      lockedItem,
      sourcePixelExtractionContext,
      sourceReviewContext,
    });

    packages.push(packageDocument);
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceSummaryGeneratedAt: summary.generatedAt ?? null,
    sourceExecutionPlanGeneratedAt: executionPlan.generatedAt ?? null,
    status: packages.some((requestPackage) => requestPackage.execution.status === LOCKED_STATUS)
      ? LOCKED_STATUS
      : 'ready',
    totalPackageCount: packages.length,
    totalTaskCount: packages.reduce((totalTaskCount, requestPackage) => totalTaskCount + requestPackage.tasks.length, 0),
    packages,
  };
}

async function writeRequestPackages({ result, outputDirectory, summaryPath }) {
  await mkdir(outputDirectory, { recursive: true });
  const packagePaths = [];

  for (const requestPackage of result.packages) {
    const packageDirectory = path.join(outputDirectory, requestPackage.batchId);
    const promptDirectory = path.join(packageDirectory, 'prompts');
    await mkdir(promptDirectory, { recursive: true });

    for (const task of requestPackage.tasks) {
      await writeFile(
        path.join(promptDirectory, `${task.pose}.positive.txt`),
        `${task.positivePrompt}\n`,
        'utf8',
      );
      await writeFile(
        path.join(promptDirectory, `${task.pose}.negative.txt`),
        `${task.negativePrompt}\n`,
        'utf8',
      );
    }

    const requestJsonlPath = path.join(packageDirectory, 'requests.jsonl');
    await writeFile(
      requestJsonlPath,
      `${requestPackage.tasks.map((task) => JSON.stringify(createJsonlRequest(task))).join('\n')}\n`,
      'utf8',
    );

    const packagePath = path.join(packageDirectory, 'request-package.json');
    await writeFile(packagePath, `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
    packagePaths.push(packagePath);
  }

  const summaryDocument = {
    generatedAt: result.generatedAt,
    status: result.status,
    totalPackageCount: result.totalPackageCount,
    totalTaskCount: result.totalTaskCount,
    packages: result.packages.map((requestPackage, packageIndex) => ({
      batchId: requestPackage.batchId,
      slot: requestPackage.slot,
      itemId: requestPackage.itemId,
      executionStatus: requestPackage.execution.status,
      requiredAuthorizedGeneratorMode: requestPackage.execution.requiredAuthorizedGeneratorMode,
      taskCount: requestPackage.tasks.length,
      requiredDirectExtractionPoses: requestPackage.tasks
        .filter((task) => task.generationRole === REQUIRED_DIRECT_EXTRACTION_ROLE)
        .map((task) => task.pose),
      packagePath: normalizeMaybeProjectRelativePath(packagePaths[packageIndex]),
      requestJsonlPath: normalizeMaybeProjectRelativePath(path.join(path.dirname(packagePaths[packageIndex]), 'requests.jsonl')),
    })),
  };

  if (summaryPath) {
    await mkdir(path.dirname(summaryPath), { recursive: true });
    await writeFile(summaryPath, `${JSON.stringify(summaryDocument, null, 2)}\n`, 'utf8');
  }

  return {
    packagePaths,
    summaryPath,
  };
}

function createRequestPackage({
  batchDocument,
  batchSummary,
  executionPlan,
  lockedItem,
  sourcePixelExtractionContext,
  sourceReviewContext,
}) {
  const failedPoses = new Set(batchDocument.regeneration?.failedPoses ?? batchSummary.failedPoses ?? []);
  const executionStatus = executionPlan.status === LOCKED_STATUS || batchDocument.generationLock?.locked === true
    ? LOCKED_STATUS
    : 'ready';
  const requiredAuthorizedGeneratorMode =
    lockedItem?.requiredAuthorizedGeneratorMode
    ?? executionPlan.generationLock?.requiredAuthorizedGeneratorMode
    ?? batchDocument.generationLock?.requiredAuthorizedGeneratorMode
    ?? REQUIRED_AUTHORIZED_GENERATOR_MODE;
  const canRunNow =
    executionStatus !== LOCKED_STATUS
    && executionPlan.authorizedGeneratorMode === requiredAuthorizedGeneratorMode;
  const directSourceExtractionBatchId = createDirectSourceExtractionBatchId(batchDocument.batchId);
  const tasks = REQUIRED_POSES.map((pose) => createPoseTask({
    batchId: directSourceExtractionBatchId,
    batchDocument,
    batchSummary,
    failedPoses,
    pose,
    sourcePixelExtractionEvidence: sourcePixelExtractionContext.evidence,
    sourceReview: sourceReviewContext.document,
  }));

  return {
    generatedAt: new Date().toISOString(),
    batchId: directSourceExtractionBatchId,
    slot: batchDocument.slot,
    itemId: batchDocument.itemId ?? batchDocument.item,
    partRole: batchDocument.partRole,
    template: batchDocument.template,
    outputHardSpec: batchDocument.outputHardSpec,
    modelConfig: batchDocument.modelConfig,
    safeBodyReferencePolicy: { ...SAFE_BODY_REFERENCE_POLICY },
    execution: {
      status: executionStatus,
      canRunNow,
      authorizedGeneratorMode: executionPlan.authorizedGeneratorMode ?? null,
      requiredAuthorizedGeneratorMode,
      reason: executionStatus === LOCKED_STATUS
        ? lockedItem?.reason ?? batchDocument.generationLock?.reason ?? 'authorized generator mode is required'
        : null,
      blockedActions: executionStatus === LOCKED_STATUS
        ? [...(lockedItem?.blockedActions ?? batchDocument.generationLock?.blockedActions ?? [])]
        : [],
    },
    source: {
      sourceAuditFingerprint: createSha256([
        batchDocument.batchId,
        batchSummary.batchFile,
        batchDocument.sourceQueuePath,
      ].filter(Boolean).join('\n')),
      sourceFitFile: batchDocument.regeneration?.sourceFitFile ?? null,
      sourceReviewFile: sourceReviewContext.sourceReviewFile,
      sourceEvidenceFile: sourceReviewContext.sourceEvidenceFile,
      sourcePixelExtractionEvidenceFile: sourcePixelExtractionContext.batchPath,
    },
    ...(sourcePixelExtractionContext.evidence
      ? { sourcePixelExtractionEvidence: sourcePixelExtractionContext.evidence }
      : {}),
    tasks,
  };
}

function createDirectSourceExtractionBatchId(batchId) {
  const normalizedBatchId = String(batchId ?? '').trim();
  if (!normalizedBatchId) {
    return DIRECT_SOURCE_EXTRACTION_BATCH_SUFFIX;
  }

  return normalizedBatchId
    .replace(/-regenerate-/gu, `-${DIRECT_SOURCE_EXTRACTION_BATCH_SUFFIX}-`)
    .replace(/-regeneration-/gu, `-${DIRECT_SOURCE_EXTRACTION_BATCH_SUFFIX}-`);
}

function createPoseTask({
  batchId,
  batchDocument,
  batchSummary,
  failedPoses,
  pose,
  sourcePixelExtractionEvidence,
  sourceReview,
}) {
  const generationRole = REQUIRED_DIRECT_EXTRACTION_ROLE;
  const sourceReviewEvidencePath = sourceReview?.reviewEvidence?.[pose] ?? null;
  const verificationContract = batchDocument.verificationContract?.poses?.[pose] ?? null;
  const positivePrompt = appendRequestContractPromptBlock({
    itemId: batchDocument.itemId ?? batchDocument.item,
    pose,
    positivePrompt: appendSafetyPromptBlock(batchDocument.positivePrompts?.[pose]),
    slot: batchDocument.slot,
    sourcePixelExtractionEvidence,
    verificationContract,
  });
  const negativePrompt = appendRequestNegativePromptBlock({
    itemId: batchDocument.itemId ?? batchDocument.item,
    negativePrompt: batchDocument.negativePrompt,
    slot: batchDocument.slot,
  });
  const directEditTarget = createDirectEditTargetReference({
    batchDocument,
    pose,
  });

  return {
    taskId: `${batchId}-${pose}`,
    pose,
    generationRole,
    shouldWriteDraftOutput: generationRole === REQUIRED_DIRECT_EXTRACTION_ROLE,
    generatorModeRequirement: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    operationType: 'source-image-edit',
    imageSize: CANONICAL_IMAGE_SIZE,
    transparentOutputRequired: true,
    outputPath: batchDocument.outputPaths?.[pose] ?? batchSummary.outputPaths?.[pose],
    inputEditTargetPath: directEditTarget.path,
    inputEditTargetRole: directEditTarget.role,
    inputImages: [
      {
        path: directEditTarget.path,
        role: directEditTarget.role,
        editTarget: true,
        required: true,
        directImageEditTarget: true,
        pixelAuthority: true,
      },
    ],
    sourcePixelPolicy: { ...SOURCE_PIXEL_POLICY },
    sourceImageEditContract: { ...SOURCE_IMAGE_EDIT_CONTRACT },
    ...(sourcePixelExtractionEvidence
      ? { sourcePixelExtractionEvidence: createTaskSourcePixelExtractionEvidence(sourcePixelExtractionEvidence) }
      : {}),
    failureMode: 'source-edit-not-supported',
    seed: batchDocument.seeds?.[pose] ?? null,
    positivePrompt,
    negativePrompt,
    promptHash: createSha256(positivePrompt),
    sourcePromptHash: batchDocument.promptHashes?.positivePrompts?.[pose] ?? null,
    negativePromptHash: createSha256(negativePrompt),
    sourceNegativePromptHash: batchDocument.promptHashes?.negativePrompt ?? null,
    outputHardSpec: batchDocument.outputHardSpec,
    referenceImages: createReferenceImages({
      batchDocument,
      pose,
      sourceReviewEvidencePath,
    }),
    verificationContract,
    postGenerationPipeline: [
      'save as draft only',
      'reject if full-outfit source is not pose-matched before source-image extraction',
      'run alpha/canvas validation',
      'record candidate with --source-edit-target and --source-pixel-match-required true',
      'run Photoshop fit workbench against the pose base art',
      'run verify-companion-wardrobe-fit',
      'run visual review before any production copy',
    ],
  };
}

function createReferenceImages({
  batchDocument,
  pose,
  sourceReviewEvidencePath,
}) {
  const slot = batchDocument.slot;
  const itemId = batchDocument.itemId ?? batchDocument.item;
  const fullOutfitReferenceId = ITEM_FULL_OUTFIT_REFERENCE_IDS[itemId] ?? itemId;
  const references = [
    {
      role: 'pose-template-base-art',
      path: `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`,
      required: true,
      usage: 'neutral opaque base/bodysuit-like reference used only to lock body pose, scale, camera, anchor positions, and Q-version proportions',
      geometryAuthority: true,
      textureAuthority: false,
      safetyRole: 'safe-opaque-pose-reference',
    },
    {
      role: FULL_OUTFIT_VISIBLE_GARMENT_EXTRACTION_ROLE,
      path: `apps/web/public/live2d/study-companion/outfits/${fullOutfitReferenceId}/q-companion-${pose}.png`,
      required: true,
      usage: 'direct image-to-image edit target, not a reference image; remove non-slot character pixels while preserving clothing pixels already visible in Image 1 unchanged',
      geometryAuthority: false,
      textureAuthority: true,
      pixelAuthority: true,
      editTarget: true,
      directImageEditTarget: true,
      inputRole: 'source-image-edit-input',
      maskPolicy: 'mask only character subject pixels, non-target wardrobe slots, background, preview frame, and shadows',
      preservePolicy: 'preserve every clothing pixel already visible in Image 1 unchanged in the original canvas coordinate',
      occlusionPolicy: 'removed-subject occlusion holes must remain transparent instead of being filled with guessed garment fabric',
      mustPreserveVisiblePixels: true,
      rejectIfPoseMismatched: true,
      extractionRole: 'image-edit-visible-garment-only',
    },
    {
      role: 'current-draft-layer-audit-reference',
      path: `apps/web/public/live2d/study-companion/layers-imagegen/${slot}/${itemId}/q-companion-${pose}.png`,
      required: false,
      usage: createCurrentDraftLayerStyleReferenceUsage({ itemId, slot }),
      geometryAuthority: false,
      textureAuthority: false,
    },
  ];

  if (sourceReviewEvidencePath) {
    references.push({
      role: 'photoshop-overlay-rejection-evidence',
      path: sourceReviewEvidencePath,
      required: false,
      usage: 'avoid the shown mismatch; do not reproduce oversized sleeves or pose-detached sleeves',
      geometryAuthority: false,
      textureAuthority: false,
      reviewEvidence: true,
    });
  }

  return references;
}

function createDirectEditTargetReference({ batchDocument, pose }) {
  return createReferenceImages({
    batchDocument,
    pose,
    sourceReviewEvidencePath: null,
  }).find((referenceImage) => referenceImage.role === FULL_OUTFIT_VISIBLE_GARMENT_EXTRACTION_ROLE);
}

function appendRequestContractPromptBlock({
  itemId,
  pose,
  positivePrompt,
  slot,
  sourcePixelExtractionEvidence,
  verificationContract,
}) {
  const contractLines = [
    ...createVisibleGarmentExtractionPromptLines({ itemId, slot }),
    ...createSourcePixelExtractionEvidencePromptLines(sourcePixelExtractionEvidence),
    'Extraction geometry contract:',
    'All coordinates below are pixel coordinates on the exact 1024x1024 canvas.',
    ...createItemStyleContractLines({ itemId, positivePrompt }),
    `Slot-only target: output only ${slot} pixels for ${itemId}; every body, face, skin, hand, hair, bottom, legwear, shoe, background, and preview region must stay transparent.`,
    ...createVerificationContractPromptLines({ pose, verificationContract }),
  ];

  return `${positivePrompt}\n\n${contractLines.join('\n')}`;
}

function createSourcePixelExtractionEvidencePromptLines(sourcePixelExtractionEvidence) {
  if (!sourcePixelExtractionEvidence) {
    return [];
  }

  const promptLines = [
    'Existing source-pixel extraction evidence:',
    `Local source-pixel extraction ${sourcePixelExtractionEvidence.batchId} status is ${sourcePixelExtractionEvidence.status}; productionCopyAllowed is ${sourcePixelExtractionEvidence.productionCopyAllowed}.`,
    `Fit gate status is ${sourcePixelExtractionEvidence.fitGateStatus}; semantic gate status is ${sourcePixelExtractionEvidence.semanticGateStatus}.`,
  ];
  const blockingFindings = sourcePixelExtractionEvidence.blockingFindings ?? [];

  for (const finding of blockingFindings) {
    promptLines.push(`Blocking source-pixel finding ${finding.code}: ${finding.detail}`);
  }

  if (sourcePixelExtractionEvidence.status !== 'pass' || sourcePixelExtractionEvidence.productionCopyAllowed !== true) {
    promptLines.push(
      'If these findings show that Image 1 lacks visible clothing pixels for this slot, reject with source-image-mismatch or source-edit-not-supported; do not complete missing waist, hem, collar, sleeve, or occluded cloth pixels.',
    );
  }

  return promptLines;
}

function createTaskSourcePixelExtractionEvidence(sourcePixelExtractionEvidence) {
  return {
    batchId: sourcePixelExtractionEvidence.batchId,
    status: sourcePixelExtractionEvidence.status,
    productionCopyAllowed: sourcePixelExtractionEvidence.productionCopyAllowed,
    fitGateStatus: sourcePixelExtractionEvidence.fitGateStatus,
    semanticGateStatus: sourcePixelExtractionEvidence.semanticGateStatus,
    blockingFindings: sourcePixelExtractionEvidence.blockingFindings,
  };
}

function createVisibleGarmentExtractionPromptLines({ itemId, slot }) {
  return [
    'Visible worn garment extraction workflow:',
    'Direct image-to-image source edit task.',
    SINGLE_IMAGE_EDIT_TARGET_COMMAND,
    EXACT_PERSON_REMOVAL_COMMAND,
    'Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.',
    CHINESE_SOURCE_IMAGE_EDIT_COMMAND,
    TRUE_IMAGE_EDIT_EXECUTION_COMMAND,
    PHOTOSHOP_STYLE_SOURCE_EDIT_COMMAND,
    SOURCE_EDIT_COMMAND,
    ALPHA_ONLY_SOURCE_PIXEL_COMMAND,
    SOURCE_SEGMENTATION_NOT_GENERATION_COMMAND,
    ONLY_REMOVE_PIXELS_COMMAND,
    PRESERVED_RGB_SOURCE_MATCH_COMMAND,
    STANDALONE_GARMENT_SEMANTIC_FAILURE_COMMAND,
    SOURCE_PIXEL_COPY_COMMAND,
    'Direct image-to-image source edit the full-outfit source image for this exact pose.',
    'Use the full-outfit source image as the direct image-to-image edit input and pixel authority.',
    'Apply the removal mask only to character subject pixels, non-target wardrobe slots, background, preview frame, and shadows; never mask clothing pixels already visible in Image 1.',
    'The source image is the pixel authority for the visible worn garment. Remove only the character/person subject and non-target pixels; keep every visible garment pixel in its original canvas coordinate unless transparency is needed for removed-subject pixels.',
    `The extraction target must already match this target pose action and template body. ${SOURCE_IMAGE_MISMATCH_COMMAND} Do not guess, re-pose, redraw, or create a full-outfit pose-match draft in the garment extraction request.`,
    SOURCE_MISMATCH_FIT_REJECTION_NOTE,
    SOURCE_EDIT_UNSUPPORTED_REJECTION_NOTE,
    `Keep the currently visible worn garment pixels unchanged for ${slot} ${itemId}, including line art, folds, trim, occlusion boundaries, sleeve openings, hem position, color, and lighting.`,
    'Remove the character/person subject pixels: face, head, hair, skin, neck, hands, legs, body silhouette, non-target wardrobe slots, background, preview frame, and shadows must become transparent alpha.',
    NO_NEW_GARMENT_PIXELS_COMMAND,
    SOURCE_PIXEL_CUTOUT_ONLY_COMMAND,
    SAME_COORDINATE_PIXEL_COPY_COMMAND,
    SPARSE_SOURCE_CUTOUT_COMMAND,
    SOURCE_VISIBLE_FRAGMENT_MASK_COMMAND,
    SPARSE_SOURCE_FRAGMENT_FINAL_COMMAND,
    NO_POST_REMOVAL_INPAINT_COMMAND,
    VISIBLE_SOURCE_CLOTHING_PIXELS_ONLY_COMMAND,
    NO_WEARABLE_COMPLETION_COMMAND,
    NO_EMPTY_WEARABLE_OBJECT_COMMAND,
    'Do not add, redraw, repaint, or alter clothing pixels; this is an extraction task.',
    'Do not redraw, repaint, resize, rotate, crop, pad, shift, smooth, stylize, or reinterpret the garment pixels that are already visible in the source image.',
    'Do not infer any pixels hidden by body, hair, hands, other clothing, or camera angle.',
    FRONT_PIXELS_DO_NOT_AUTHORIZE_BACKSIDE_COMMAND,
    OPENING_BACKSIDE_REJECTION_COMMAND,
    TRANSPARENT_OPENING_CUTOUT_COMMAND,
    NO_REVERSE_SIDE_OPENING_COMMAND,
    BODY_REMOVAL_OPENING_TRANSPARENCY_COMMAND,
    REMOVED_AREAS_TRANSPARENT_NOT_GUESSED_FABRIC_COMMAND,
    'Do not fill transparent holes after removing the character/person subject; removal holes caused by body, skin, hands, hair, or other slots must stay transparent.',
    'Keep transparent holes where body, skin, hands, hair, or other slots occluded the garment; do not fill those holes with guessed fabric.',
    REFERENCE_ONLY_EXECUTOR_UNSUPPORTED_COMMAND,
    SOURCE_EDIT_UNSUPPORTED_NO_IMAGE_COMMAND,
  ];
}

function createItemStyleContractLines({ itemId, positivePrompt }) {
  if (positivePrompt.includes('Item identity contract:')) {
    return [];
  }

  return ITEM_STYLE_CONTRACTS[itemId] ?? [];
}

function createVerificationContractPromptLines({ pose, verificationContract }) {
  if (!verificationContract) {
    return [];
  }

  const promptLines = [
    `Pose contract: ${pose}.`,
    `Fit mask: ${verificationContract.fitMaskId}; forbidden body regions: ${(verificationContract.forbiddenMaskIds ?? []).join(', ') || 'none'}.`,
  ];

  if (verificationContract.allowedBBox) {
    const { minimumX, minimumY, maximumX, maximumY } = verificationContract.allowedBBox;
    promptLines.push(`Visible alpha bbox must stay inside allowedBBox (${minimumX},${minimumY})-(${maximumX},${maximumY}).`);
  }

  const requiredAnchorText = formatAnchorMap(verificationContract.templateAnchors ?? {});
  if (requiredAnchorText) {
    promptLines.push(`Required garment anchors: ${requiredAnchorText}.`);
  }

  const actionAnchorText = formatAnchorMap(verificationContract.actionTemplateAnchors ?? {});
  if (actionAnchorText) {
    promptLines.push(`Action anchors that sleeves/openings must follow without generating hand pixels: ${actionAnchorText}.`);
  }

  return promptLines;
}

function formatAnchorMap(anchors) {
  return Object.entries(anchors)
    .filter(([, anchor]) => Number.isFinite(anchor?.x) && Number.isFinite(anchor?.y))
    .map(([anchorName, anchor]) => `${anchorName} (${anchor.x},${anchor.y})`)
    .join(', ');
}

function appendRequestNegativePromptBlock({ itemId, negativePrompt, slot }) {
  const extraNegativePromptTerms = [
    ...EXTRACTION_NEGATIVE_PROMPT_TERMS,
    ...(SLOT_NEGATIVE_PROMPT_CONTRACTS[slot] ?? []),
    ...(ITEM_NEGATIVE_PROMPT_CONTRACTS[itemId] ?? []),
  ];
  const normalizedNegativePrompt = normalizeNegativePromptForExtraction(negativePrompt);
  const missingTerms = extraNegativePromptTerms.filter((term) => !negativePromptIncludesTerm(normalizedNegativePrompt, term));

  if (missingTerms.length === 0) {
    return normalizedNegativePrompt;
  }

  return `${normalizedNegativePrompt}, ${missingTerms.join(', ')}`;
}

function negativePromptIncludesTerm(negativePrompt, term) {
  return String(negativePrompt).toLowerCase().includes(String(term).toLowerCase());
}

function normalizeNegativePromptForExtraction() {
  return CLEAN_EXTRACTION_NEGATIVE_PROMPT;
}

function createCurrentDraftLayerStyleReferenceUsage({ itemId, slot }) {
  const readableItemName = String(itemId).replace(/-/gu, ' ');
  return `read-only rejected draft audit reference for ${readableItemName} ${slot}; do not use it as an edit target, visual source, or garment pixel source`;
}

function appendSafetyPromptBlock(positivePrompt) {
  if (typeof positivePrompt !== 'string' || positivePrompt.length === 0) {
    return SAFETY_PROMPT_BLOCK;
  }

  return `${normalizePositivePromptForExtraction(positivePrompt)}\n\n${SAFETY_PROMPT_BLOCK}`;
}

function normalizePositivePromptForExtraction(positivePrompt) {
  const normalizedPrompt = positivePrompt
    .replace(
      /Create an isolated layer for the requested study companion wardrobe asset\./gu,
      '',
    )
    .replace(/Prepare an isolated layer for the requested study companion wardrobe asset\./gu, '')
    .replace(
      /Generate only the isolated ([^\n]+?) pixels that belong inside the slot fit mask\./gu,
      '',
    )
    .replace(/Output only the isolated ([^\n]+?) pixels that belong inside the slot fit mask\./gu, '')
    .replace(/\bisolated ([^\n.]+?) layer regenerated from\b/gu, 'isolated $1 layer direct visible garment extraction from')
    .replace(/Regeneration correction:/gu, 'Extraction correction:')
    .replace(/Retry action: [^\n.]+\./gu, `Extraction action: ${DIRECT_EXTRACTION_ACTION}.`)
    .replace(/\bRegeneration\b/gu, 'Extraction')
    .replace(/\bregeneration\b/gu, 'extraction')
    .replace(/\bRegenerate\b/gu, 'Extract')
    .replace(/\bregenerate\b/gu, 'extract')
    .replace(/\bRegenerating\b/gu, 'Extracting')
    .replace(/\bregenerating\b/gu, 'extracting')
    .replace(/\bRegenerated\b/gu, 'Extracted')
    .replace(/\bregenerated\b/gu, 'extracted')
    .replace(/\bstyle reference\b/giu, 'audit warning')
    .replace(/\bfixing fit\b/giu, 'correcting extraction audit')
    .replace(/\bextract the clothing structure\b/giu, 'change the clothing structure')
    .replace(
      /\brequires coordinate repair\b/giu,
      'was rejected for coordinate mismatch; current task must only extract from a pose-matched full-outfit source or reject with source-image-mismatch',
    )
    .replace(/\bcoordinate repair\b/giu, 'coordinate mismatch')
    .replace(/\bexact body references\b/gu, 'pose-matched full-outfit source images')
    .replace(/\bexact pose base references\b/gu, 'pose-matched full-outfit source images')
    .replace(/\bpose base references\b/gu, 'pose-matched full-outfit source images')
    .replace(
      /Regenerate the current pose from the template; do not CSS-shift, crop, resize, pad, repaint body pixels, or reuse a different pose\./gu,
      'Use the target pose template only as a geometry check; do not CSS-shift, crop, resize, pad, repaint body pixels, recolor source-visible garment trim, or reuse a different pose.',
    )
    .replace(
      /Extract the current pose from the template; do not CSS-shift, crop, resize, pad, repaint body pixels, or reuse a different pose\./gu,
      'Use the target pose template only as a geometry check; do not CSS-shift, crop, resize, pad, repaint body pixels, recolor source-visible garment trim, or reuse a different pose.',
    );
  const retainedLines = normalizedPrompt
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .filter((line) => !isLegacyGenerationPromptLine(line));

  return ['Direct image-to-image source edit task.', ...retainedLines].join('\n');
}

function isLegacyGenerationPromptLine(line) {
  return [
    /^Item style:/u,
    /^Palette:/u,
    /^Material:/u,
    /^Confirmed source-image extraction \/ source image edit \/ source-pixel preserving task\.$/u,
    /^Operation type: source-image subject removal only;/u,
    /^Audit labels only:/u,
    /^Target item identity:/u,
    /^Palette authority:/u,
    /^Image 1 edit target path:/u,
    /^Image 1 role:/u,
    /^Image 2 geometry reference:/u,
    /^Use Image 1 as the direct source image edit target/u,
    /^Image 1 is not a loose reference/u,
    /^Input image requirement:/u,
    /^Use Image 2 only as a geometry check; Image 2 is not/u,
    /^Use Image 2 only to verify/u,
    /^Open Image 1 as the source-image edit target/u,
    /^Source edit command: remove the character subject/u,
    /^Mask-only edit protocol: build an alpha matte/u,
    /^The target garment pixels are not a generation target/u,
    /^Execution must be source image edit with a delete-to-transparent mask/u,
    /^Allowed operation: alpha-mask deletion only\. Delete the character subject/u,
    /^For every preserved target garment pixel/u,
    /^A standalone catalog garment/u,
    /^Do not remove the body first/u,
    /^The remaining output pixels must be preserved from Image 1/u,
    /^The remaining output pixels must be preserved from the source image/u,
    /^Do not output a complete wearable garment/u,
    /^Every non-transparent output pixel must be sampled/u,
    /^Keep every already visible/u,
    /^Delete to transparent alpha:/u,
    /^No newly generated garment pixels/u,
    /^For neck holes/u,
    /^Do not infer hidden/u,
    /^Back neckline,/u,
    /^All collar openings,/u,
    /^In every opening, never draw/u,
    /^Any holes left by removing body/u,
    /^If the image editor cannot preserve the visible source pixels.*generating replacement clothing/u,
    /^Visible worn garment extraction workflow:$/u,
    /^Direct source image edit the full-outfit source image/u,
    /^Use the full-outfit source image as the direct source-image edit input/u,
    /^Apply the removal mask only to character subject pixels/u,
    /^The source image is the pixel authority.*Remove only the character subject/u,
    /^Keep the currently visible worn garment pixels unchanged/u,
    /^Remove the character subject pixels:/u,
    /^Do not generate, redraw, repaint,/u,
    /^Do not redraw, repaint, resize,/u,
    /^Do not draw or infer hidden/u,
    /^Do not inpaint garment-shaped holes/u,
    /^Keep transparent holes where body/u,
    /^Use the provided same character template reference:/u,
    /^The output must be a transparent PNG layer/u,
    /^Preserve the same template alignment/u,
    /^Generate only/u,
    /^Output only/u,
    /^Keep all non-target regions fully transparent/u,
    /^Do not include body, face, skin,/u,
    /^Preserve clean alpha edges/u,
    /^Direct image-to-image source edit task\.$/u,
    /^Direct source image edit task\.$/u,
    /^Direct image-to-image source edit task\.$/u,
  ].some((legacyPattern) => legacyPattern.test(line));
}

function createJsonlRequest(task) {
  return {
    taskId: task.taskId,
    pose: task.pose,
    generationRole: task.generationRole,
    generatorModeRequirement: task.generatorModeRequirement,
    operationType: task.operationType,
    imageSize: task.imageSize,
    transparentOutputRequired: task.transparentOutputRequired,
    outputPath: task.outputPath,
    inputEditTargetPath: task.inputEditTargetPath,
    inputEditTargetRole: task.inputEditTargetRole,
    inputImages: task.inputImages,
    sourcePixelPolicy: task.sourcePixelPolicy,
    sourceImageEditContract: task.sourceImageEditContract,
    failureMode: task.failureMode,
    seed: task.seed,
    positivePrompt: task.positivePrompt,
    negativePrompt: task.negativePrompt,
    referenceImages: task.referenceImages,
    outputHardSpec: task.outputHardSpec,
    verificationContract: task.verificationContract,
    postGenerationPipeline: task.postGenerationPipeline,
  };
}

async function loadSourceReviewContext({ batchDocument, projectRoot }) {
  const sourceQueueRetryItem = await loadSourceQueueRetryItem({
    batchDocument,
    projectRoot,
  });
  const sourceReviewFile = batchDocument.regeneration?.sourceReviewFile ?? sourceQueueRetryItem?.sourceReviewFile ?? null;
  const sourceEvidenceFile = batchDocument.regeneration?.sourceEvidenceFile ?? sourceQueueRetryItem?.sourceEvidenceFile ?? null;

  if (!sourceReviewFile) {
    return {
      document: null,
      sourceReviewFile,
      sourceEvidenceFile,
    };
  }

  try {
    return {
      document: await loadJsonFile(resolveProjectInputPath(projectRoot, sourceReviewFile)),
      sourceReviewFile,
      sourceEvidenceFile,
    };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {
        document: null,
        sourceReviewFile,
        sourceEvidenceFile,
      };
    }

    throw error;
  }
}

async function loadLatestSourcePixelExtractionContext({ itemId, projectRoot, slot }) {
  const sourcePixelExtractionDirectory = path.join(projectRoot, path.relative(PROJECT_ROOT, DEFAULT_SOURCE_PIXEL_EXTRACTION_DIRECTORY));

  let directoryEntries;
  try {
    directoryEntries = await readdir(sourcePixelExtractionDirectory, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {
        batchPath: null,
        evidence: null,
      };
    }

    throw error;
  }

  const directoryPrefix = `${slot}-${itemId}-v`;
  const versionedDirectories = directoryEntries
    .filter((directoryEntry) => directoryEntry.isDirectory())
    .map((directoryEntry) => ({
      directoryName: directoryEntry.name,
      version: parseSourcePixelExtractionVersion({
        directoryName: directoryEntry.name,
        directoryPrefix,
      }),
    }))
    .filter((directoryEntry) => directoryEntry.version !== null)
    .sort((leftEntry, rightEntry) => rightEntry.version - leftEntry.version);

  for (const versionedDirectory of versionedDirectories) {
    const batchPath = path.join(sourcePixelExtractionDirectory, versionedDirectory.directoryName, 'source-pixel-extraction-batch.json');
    try {
      const batchDocument = await loadJsonFile(batchPath);
      const reviewDocument = await loadSourcePixelExtractionReviewDocument({
        batchDocument,
        projectRoot,
      });
      return {
        batchPath: normalizeProjectRelativePath(projectRoot, batchPath),
        evidence: createSourcePixelExtractionEvidence({ batchDocument, reviewDocument }),
      };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        continue;
      }

      throw error;
    }
  }

  return {
    batchPath: null,
    evidence: null,
  };
}

async function loadSourcePixelExtractionReviewDocument({ batchDocument, projectRoot }) {
  const reviewPath = batchDocument.reviewGate?.reviewPath;
  if (typeof reviewPath !== 'string' || reviewPath.length === 0) {
    return null;
  }

  try {
    return await loadJsonFile(resolveProjectInputPath(projectRoot, reviewPath));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

function parseSourcePixelExtractionVersion({ directoryName, directoryPrefix }) {
  if (!directoryName.startsWith(directoryPrefix)) {
    return null;
  }

  const versionText = directoryName.slice(directoryPrefix.length);
  if (!/^\d+$/u.test(versionText)) {
    return null;
  }

  return Number(versionText);
}

function createSourcePixelExtractionEvidence({ batchDocument, reviewDocument }) {
  const reviewGateDecision = batchDocument.reviewGate?.decision ?? {};
  const blockingFindings = reviewDocument?.blockingFindings ?? reviewGateDecision.blockingFindings ?? [];

  return {
    batchId: batchDocument.batchId ?? null,
    status: batchDocument.status ?? null,
    productionCopyAllowed: batchDocument.productionCopyAllowed === true,
    fitGateStatus: batchDocument.fitResult?.status ?? reviewGateDecision.fitGateStatus ?? null,
    semanticGateStatus: batchDocument.semanticGate?.status ?? reviewGateDecision.semanticGateStatus ?? null,
    sourcePattern: batchDocument.sourcePattern ?? null,
    outputDirectory: batchDocument.outputDirectory ?? null,
    outputLayers: isPlainObject(batchDocument.outputLayers) ? structuredClone(batchDocument.outputLayers) : {},
    reviewStatus: reviewGateDecision.status ?? null,
    blockingFindings: normalizeSourcePixelBlockingFindings(blockingFindings),
  };
}

function normalizeSourcePixelBlockingFindings(blockingFindings) {
  if (!Array.isArray(blockingFindings)) {
    return [];
  }

  return blockingFindings
    .filter((finding) => isPlainObject(finding))
    .map((finding) => ({
      code: typeof finding.code === 'string' ? finding.code : 'source-pixel-finding',
      severity: typeof finding.severity === 'string' ? finding.severity : null,
      detail: typeof finding.detail === 'string' ? finding.detail : '',
    }));
}

async function loadSourceQueueRetryItem({ batchDocument, projectRoot }) {
  const sourceQueuePath = batchDocument.regeneration?.sourceQueuePath ?? batchDocument.sourceQueuePath;

  if (!sourceQueuePath) {
    return null;
  }

  try {
    const sourceQueue = await loadJsonFile(resolveProjectInputPath(projectRoot, sourceQueuePath));
    const itemId = batchDocument.itemId ?? batchDocument.item;
    return sourceQueue.retryItems?.find((retryItem) => retryItem.itemId === itemId && retryItem.slot === batchDocument.slot) ?? null;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

function createSha256(text) {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}

async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function loadJsonFileIfExists(filePath, fallbackValue) {
  try {
    return await loadJsonFile(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function validateSummary(summary) {
  if (!summary || typeof summary !== 'object' || !Array.isArray(summary.batches)) {
    throw new Error('summary.batches must be an array');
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
    } else if (argumentName === '--execution-plan') {
      cliOptions.executionPlanPath = argumentValue;
    } else if (argumentName === '--out-dir') {
      cliOptions.outputDirectory = argumentValue;
    } else if (argumentName === '--package-summary') {
      cliOptions.packageSummaryPath = argumentValue;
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

function normalizeProjectRelativePath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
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
  const executionPlanPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.executionPlanPath ?? DEFAULT_EXECUTION_PLAN_PATH);
  const outputDirectory = resolveProjectInputPath(PROJECT_ROOT, cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY);
  const packageSummaryPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.packageSummaryPath ?? DEFAULT_PACKAGE_SUMMARY_PATH);
  const summary = await loadJsonFile(summaryPath);
  const executionPlan = await loadJsonFileIfExists(executionPlanPath, { status: LOCKED_STATUS, lockedItems: [] });
  const result = await createCompanionRegenerationRequestPackages({
    summary,
    executionPlan,
    projectRoot: PROJECT_ROOT,
  });
  const writeResult = await writeRequestPackages({
    result,
    outputDirectory,
    summaryPath: packageSummaryPath,
  });

  console.log(JSON.stringify({
    status: result.status,
    totalPackageCount: result.totalPackageCount,
    totalTaskCount: result.totalTaskCount,
    outputDirectory: normalizeMaybeProjectRelativePath(outputDirectory),
    summaryPath: normalizeMaybeProjectRelativePath(writeResult.summaryPath),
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

export {
  fileExists,
};
