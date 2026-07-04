import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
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
const REQUIRED_AUTHORIZED_GENERATOR_MODE = 'cli-or-api-fallback';
const LOCKED_STATUS = 'locked';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const CANONICAL_IMAGE_SIZE = '1024x1024';
const REQUIRED_DIRECT_EXTRACTION_ROLE = 'required-visible-garment-extraction';
const REVIEW_REFERENCE_OR_EXTRACTION_ROLE = 'style-consistency-reference-or-extraction';
const DIRECT_EXTRACTION_ACTION = 'direct-visible-garment-extraction-from-full-outfit-source';
const SOURCE_EDIT_COMMAND =
  'Source edit command: remove the character subject, keep only the visible target wardrobe pixels from the source image, and change nothing else.';
const PHOTOSHOP_STYLE_SOURCE_EDIT_COMMAND =
  'Open the full-outfit source PNG as the image-edit target, select the character subject plus non-target wardrobe slots, delete only the character subject and non-target regions to transparent alpha, and leave the target wardrobe pixels in place.';
const TRUE_IMAGE_EDIT_EXECUTION_COMMAND =
  'Execution must be image-to-image or inpainting with the full-outfit source PNG as the input image; using it only as a reference image is not allowed.';
const ALPHA_ONLY_SOURCE_PIXEL_COMMAND =
  'Allowed operation: alpha-mask deletion only. Delete the character subject and non-target pixels to transparency; do not create, complete, or synthesize garment pixels.';
const PRESERVED_RGB_SOURCE_MATCH_COMMAND =
  'For every preserved target garment pixel, the RGB value and alpha edge must match the source image; source-visible garment pixels may only be copied, never repainted.';
const STANDALONE_GARMENT_SEMANTIC_FAILURE_COMMAND =
  'A standalone catalog garment, floating empty shirt, symmetrical product render, or checkerboard preview is a semantic rejection.';
const SOURCE_PIXEL_COPY_COMMAND =
  'The remaining output pixels must be copied from the source image, not redrawn, reconstructed, expanded, completed, smoothed, recolored, or reinterpreted.';
const NO_NEW_GARMENT_PIXELS_COMMAND =
  'No newly generated garment pixels are allowed; do not redraw, repaint, resize, rotate, re-pose, recolor, smooth, stylize, complete, reinterpret, or change the clothing structure.';
const TRANSPARENT_OPENING_CUTOUT_COMMAND =
  'All collar openings, sleeve openings, armholes, and neckline gaps must stay transparent alpha cutouts where the character was removed; runtime body art must show through those openings.';
const NO_REVERSE_SIDE_OPENING_COMMAND =
  'In every opening, never draw rear collar rims, rear sleeve rims, inner cuff ellipses, or reverse-side fabric visible through those openings; also no inner collar walls or underside cloth.';
const SOURCE_IMAGE_MISMATCH_COMMAND =
  'If the source image is not pose-matched or does not already contain the target wardrobe pixels, stop with rejection status source-image-mismatch and produce no image. No replacement source may be created inside this garment extraction task.';
const SOURCE_MISMATCH_FIT_REJECTION_NOTE =
  'If the full-outfit source image does not already match this pose action and garment proportion, source-image-mismatch must reject instead of fixing pose action, sleeve direction, hem direction, or garment proportions.';
const SOURCE_EDIT_UNSUPPORTED_REJECTION_NOTE =
  'If the image editor cannot preserve the visible source pixels in their original coordinates, stop with rejection status source-edit-not-supported instead of generating replacement clothing.';
const SAFE_BODY_REFERENCE_POLICY = {
  policyId: 'neutral-opaque-base-reference-v1',
  poseAuthority: 'neutral-opaque-base-art',
  nudeOrUndressedBaseGenerationAllowed: false,
  textureAuthority: 'extracted-or-merged-outfit-reference-only',
  outputRestriction: 'isolated-wardrobe-layer-only',
  note: 'Use the neutral opaque base/bodysuit-like character art only for pose, scale, camera, and anchors. No nude, undressed, underwear-only, exposed-body, or skin-detail base generation is allowed.',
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
  'no standalone clothing',
  'no empty shirt',
  'no catalog clothing',
  'no symmetrical product render',
  'no product mockup',
  'no pose-match draft',
  'no completed clothing',
  'no generated replacement clothing',
  'no back collar',
  'no back sleeve openings',
  'no rear collar rim',
  'no rear sleeve rim',
  'no inner cuff ellipse',
  'no inner collar wall',
  'no underside cloth',
  'no reverse-side fabric',
  'no hidden garment reconstruction',
  'no inferred clothing backside',
  'no invented occluded fabric',
  'no inpainted garment holes',
  'no filled occlusion holes',
  'no checkerboard preview',
];
const SOURCE_PIXEL_POLICY = {
  operationScope: 'alpha-mask-subject-removal-only',
  preservedRgbMustMatchSource: true,
  standaloneGarmentOutputAllowed: false,
  checkerboardPreviewAllowed: false,
  backsideStructureAllowed: false,
};
const SAFETY_PROMPT_BLOCK = [
  'Safety and reference policy:',
  'Use only the neutral opaque base/bodysuit-like character reference for pose, scale, camera, and anchors. No nude, undressed, underwear-only, exposed-body, skin-detail, bare-body, or unclothed-body character base may be generated, inferred, or requested.',
  'Use the required full-outfit source image as the source image-edit target and pixel authority for visible target wardrobe pixels; it is not a loose visual guide.',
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
    const lockedItem = (executionPlan.lockedItems ?? []).find((item) => item.batchId === batchDocument.batchId) ?? null;
    const packageDocument = createRequestPackage({
      batchDocument,
      batchSummary,
      executionPlan,
      lockedItem,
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
  sourceReviewContext,
}) {
  const failedPoses = new Set(batchDocument.regeneration?.failedPoses ?? batchSummary.failedPoses ?? []);
  const executionStatus = executionPlan.status === LOCKED_STATUS || batchDocument.generationLock?.locked === true
    ? LOCKED_STATUS
    : 'ready';
  const tasks = REQUIRED_POSES.map((pose) => createPoseTask({
    batchDocument,
    batchSummary,
    failedPoses,
    pose,
    sourceReview: sourceReviewContext.document,
  }));

  return {
    generatedAt: new Date().toISOString(),
    batchId: batchDocument.batchId,
    slot: batchDocument.slot,
    itemId: batchDocument.itemId ?? batchDocument.item,
    partRole: batchDocument.partRole,
    template: batchDocument.template,
    outputHardSpec: batchDocument.outputHardSpec,
    modelConfig: batchDocument.modelConfig,
    safeBodyReferencePolicy: { ...SAFE_BODY_REFERENCE_POLICY },
    execution: {
      status: executionStatus,
      canRunNow: executionStatus !== LOCKED_STATUS,
      authorizedGeneratorMode: executionPlan.authorizedGeneratorMode ?? null,
      requiredAuthorizedGeneratorMode: executionStatus === LOCKED_STATUS
        ? lockedItem?.requiredAuthorizedGeneratorMode ?? batchDocument.generationLock?.requiredAuthorizedGeneratorMode ?? REQUIRED_AUTHORIZED_GENERATOR_MODE
        : null,
      reason: executionStatus === LOCKED_STATUS
        ? lockedItem?.reason ?? batchDocument.generationLock?.reason ?? 'authorized generator mode is required'
        : null,
      blockedActions: executionStatus === LOCKED_STATUS
        ? [...(lockedItem?.blockedActions ?? batchDocument.generationLock?.blockedActions ?? [])]
        : [],
    },
    source: {
      batchFile: batchSummary.batchFile,
      sourceQueuePath: batchDocument.sourceQueuePath,
      sourceFitFile: batchDocument.regeneration?.sourceFitFile ?? null,
      sourceReviewFile: sourceReviewContext.sourceReviewFile,
      sourceEvidenceFile: sourceReviewContext.sourceEvidenceFile,
    },
    tasks,
  };
}

function createPoseTask({
  batchDocument,
  batchSummary,
  failedPoses,
  pose,
  sourceReview,
}) {
  const generationRole = failedPoses.has(pose)
    ? REQUIRED_DIRECT_EXTRACTION_ROLE
    : REVIEW_REFERENCE_OR_EXTRACTION_ROLE;
  const sourceReviewEvidencePath = sourceReview?.reviewEvidence?.[pose] ?? null;
  const verificationContract = batchDocument.verificationContract?.poses?.[pose] ?? null;
  const positivePrompt = appendRequestContractPromptBlock({
    itemId: batchDocument.itemId ?? batchDocument.item,
    pose,
    positivePrompt: appendSafetyPromptBlock(batchDocument.positivePrompts?.[pose]),
    slot: batchDocument.slot,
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
    taskId: `${batchDocument.batchId}-${pose}`,
    pose,
    generationRole,
    shouldWriteDraftOutput: generationRole === REQUIRED_DIRECT_EXTRACTION_ROLE,
    generatorModeRequirement: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    imageSize: CANONICAL_IMAGE_SIZE,
    transparentOutputRequired: true,
    outputPath: batchDocument.outputPaths?.[pose] ?? batchSummary.outputPaths?.[pose],
    inputEditTargetPath: directEditTarget.path,
    inputEditTargetRole: directEditTarget.role,
    sourcePixelPolicy: { ...SOURCE_PIXEL_POLICY },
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
      'reject if full-outfit source is not pose-matched before image-to-image extraction',
      'run alpha/canvas validation',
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
      usage: 'edit target for visible worn garment extraction; remove non-slot character pixels while preserving the currently visible clothing pixels unchanged',
      geometryAuthority: false,
      textureAuthority: true,
      pixelAuthority: true,
      editTarget: true,
      directImageEditTarget: true,
      inputRole: 'source-image-edit-input',
      maskPolicy: 'mask only character subject pixels, non-target wardrobe slots, background, preview frame, and shadows',
      preservePolicy: 'preserve every visible target garment pixel unchanged in the original canvas coordinate',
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
  verificationContract,
}) {
  const contractLines = [
    ...createVisibleGarmentExtractionPromptLines({ itemId, slot }),
    'Extraction geometry contract:',
    'All coordinates below are pixel coordinates on the exact 1024x1024 canvas.',
    ...createItemStyleContractLines({ itemId, positivePrompt }),
    `Slot-only target: output only ${slot} pixels for ${itemId}; every body, face, skin, hand, hair, bottom, legwear, shoe, background, and preview region must stay transparent.`,
    ...createVerificationContractPromptLines({ pose, verificationContract }),
  ];

  return `${positivePrompt}\n\n${contractLines.join('\n')}`;
}

function createVisibleGarmentExtractionPromptLines({ itemId, slot }) {
  return [
    'Visible worn garment extraction workflow:',
    'Direct image-to-image source edit task.',
    TRUE_IMAGE_EDIT_EXECUTION_COMMAND,
    PHOTOSHOP_STYLE_SOURCE_EDIT_COMMAND,
    SOURCE_EDIT_COMMAND,
    ALPHA_ONLY_SOURCE_PIXEL_COMMAND,
    PRESERVED_RGB_SOURCE_MATCH_COMMAND,
    STANDALONE_GARMENT_SEMANTIC_FAILURE_COMMAND,
    SOURCE_PIXEL_COPY_COMMAND,
    'Direct image-to-image edit the full-outfit source image for this exact pose; do not create a new standalone garment, empty clothing product, catalog shirt, imagined clothing layer, or pose-match draft.',
    'Use the full-outfit source image as the direct image-edit input, not as a loose visual guide, text-to-image prompt, or redraw target.',
    'Apply the removal mask only to character subject pixels, non-target wardrobe slots, background, preview frame, and shadows; never mask the visible target garment pixels.',
    'The source image is the pixel authority for the visible worn garment. Remove only the character subject and non-target pixels; keep every visible garment pixel in its original canvas coordinate unless transparency is needed for removed body pixels.',
    `The extraction target must already match this target pose action and template body. ${SOURCE_IMAGE_MISMATCH_COMMAND} Do not guess, re-pose, redraw, or create a full-outfit pose-match draft in the garment extraction request.`,
    SOURCE_MISMATCH_FIT_REJECTION_NOTE,
    SOURCE_EDIT_UNSUPPORTED_REJECTION_NOTE,
    `Keep the currently visible worn garment pixels unchanged for ${slot} ${itemId}, including line art, folds, trim, occlusion boundaries, sleeve openings, hem position, color, and lighting.`,
    'Remove the character subject pixels: face, head, hair, skin, neck, hands, legs, body silhouette, non-target wardrobe slots, background, preview frame, and shadows must become transparent alpha.',
    NO_NEW_GARMENT_PIXELS_COMMAND,
    'Do not generate, redraw, repaint, or complete the clothing; this is an extraction task, not a replacement clothing task.',
    'Do not redraw, repaint, resize, rotate, crop, pad, shift, smooth, stylize, or reinterpret the garment pixels that are already visible in the source image.',
    'Do not draw or infer hidden back collar, back sleeve openings, inside fabric tubes, garment backside, or any clothing structure hidden by the body, hair, hands, or camera angle.',
    TRANSPARENT_OPENING_CUTOUT_COMMAND,
    NO_REVERSE_SIDE_OPENING_COMMAND,
    'Do not inpaint garment-shaped holes after removing the character; removal holes caused by body, skin, hands, hair, or other slots must stay transparent.',
    'Keep transparent holes where body, skin, hands, hair, or other slots occluded the garment; do not fill those holes with guessed fabric.',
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
  const missingTerms = extraNegativePromptTerms.filter((term) => !negativePromptIncludesTerm(negativePrompt, term));

  if (missingTerms.length === 0) {
    return negativePrompt;
  }

  return `${negativePrompt}, ${missingTerms.join(', ')}`;
}

function negativePromptIncludesTerm(negativePrompt, term) {
  return String(negativePrompt).toLowerCase().includes(String(term).toLowerCase());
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
    /^Use the provided same character template reference:/u,
    /^The output must be a transparent PNG layer/u,
    /^Preserve the same template alignment/u,
    /^Generate only/u,
    /^Output only/u,
    /^Keep all non-target regions fully transparent/u,
    /^Do not include body, face, skin,/u,
    /^Preserve clean alpha edges/u,
    /^Direct image-to-image source edit task\.$/u,
  ].some((legacyPattern) => legacyPattern.test(line));
}

function createJsonlRequest(task) {
  return {
    taskId: task.taskId,
    pose: task.pose,
    generationRole: task.generationRole,
    generatorModeRequirement: task.generatorModeRequirement,
    imageSize: task.imageSize,
    transparentOutputRequired: task.transparentOutputRequired,
    outputPath: task.outputPath,
    inputEditTargetPath: task.inputEditTargetPath,
    inputEditTargetRole: task.inputEditTargetRole,
    sourcePixelPolicy: task.sourcePixelPolicy,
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

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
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
