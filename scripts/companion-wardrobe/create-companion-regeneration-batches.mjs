import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createCompanionImagegenBatchPlan,
  loadCompanionImagegenPromptPack,
} from './create-companion-imagegen-batch.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-queue.json',
);
const DEFAULT_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_OUTPUT_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'regeneration-batches',
);
const DEFAULT_SUMMARY_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-batches-summary.json',
);
const DEFAULT_SOURCE_MAP_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-outfit-extraction-source-map.json',
);
const DEFAULT_TEMPLATE_METADATA_VERSION = '2026-07-03';
const DEFAULT_TEMPLATE_REFERENCE = 'study-companion-v2/2026-07-03';
const DEFAULT_BASE_ART_VERSION = 'study-companion-v2-base-2026-07-03';
const DEFAULT_STYLE_GUIDE_VERSION = 'companion-dressup-imagegen-spec-2026-07-03';
const DEFAULT_SEED_BASE_START = 100000;
const DEFAULT_CANDIDATE_COUNT_PER_POSE = 6;
const GENERATOR_PROBE_ESCALATION_THRESHOLD = 3;
const REQUIRED_AUTHORIZED_GENERATOR_MODE = 'native-image-edit-source-pixel-extraction';
const REQUIRED_USER_AUTHORIZATION_FOR_SOURCE_EDIT =
  'explicit native source-image edit authorization is required before using source-pixel extraction outside the built-in tool path.';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const DIRECT_EXTRACTION_ACTION = 'direct-visible-garment-extraction-from-full-outfit-source';
const SOURCE_EDIT_COMMAND =
  'Source edit command: remove the character/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else.';
const CHINESE_SOURCE_IMAGE_EDIT_COMMAND =
  '中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。';
const MASK_ONLY_EDIT_PROTOCOL_COMMAND =
  'Mask-only edit protocol: build an alpha matte for removal and copy source pixels; do not ask the model to design, redraw, complete, or create clothing.';
const TARGET_PIXELS_ONLY_COMMAND =
  'The visible clothing pixels in Image 1 are not a generation target; they are the only pixels copied forward from the full-outfit source image.';
const TRUE_IMAGE_EDIT_EXECUTION_COMMAND =
  'Execution must be source image edit with a delete-to-transparent mask on the full-outfit source PNG; inpainting, fill, completion, and using it only as a reference image are not allowed.';
const ALPHA_ONLY_SOURCE_PIXEL_COMMAND =
  'Allowed operation: alpha-mask deletion only. Delete the character subject and non-target pixels to transparency; do not create, complete, or synthesize garment pixels.';
const PRESERVED_RGB_SOURCE_MATCH_COMMAND =
  'For every preserved clothing pixel, the RGB value and alpha edge must match Image 1; source-visible clothing pixels may only be copied, never repainted.';
const STANDALONE_GARMENT_SEMANTIC_FAILURE_COMMAND =
  'A standalone catalog garment, floating empty shirt, symmetrical product render, or checkerboard preview is a semantic rejection.';
const NO_INPAINT_BEHIND_BODY_COMMAND =
  'Do not remove the body first and then inpaint, hallucinate, complete, or synthesize cloth behind it.';
const TRANSPARENT_HOLE_OUTPUT_COMMAND =
  'For neck holes, sleeve holes, armholes, and body-occluded gaps, output transparent alpha, not fabric.';
const BACKSIDE_STRUCTURE_HARD_FAILURE_COMMAND =
  'Back neckline, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, and reverse-side fabric are hard semantic failures.';
const BODY_REMOVAL_OPENING_TRANSPARENCY_COMMAND =
  'Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing.';
const NO_NEW_GARMENT_PIXELS_COMMAND =
  'No newly generated garment pixels are allowed; do not redraw, repaint, resize, rotate, re-pose, recolor, smooth, stylize, complete, reinterpret, or change the clothing structure.';
const SOURCE_PIXEL_CUTOUT_ONLY_COMMAND =
  'Do not output a complete wearable garment after removing the character; output only a pixel cutout of the currently visible clothing fragments from the source pose.';
const ONLY_REMOVE_PIXELS_COMMAND =
  'Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.';
const SPARSE_SOURCE_FRAGMENT_FINAL_COMMAND =
  'Sparse, holey source-visible fragments are correct; do not make a complete or product-ready garment.';
const OPENING_BACKSIDE_REJECTION_COMMAND =
  'If any opening would need a hidden back rim, rear cuff, inner tube, collar interior, or backside pixel, leave transparent alpha or reject.';
const SAME_COORDINATE_PIXEL_COPY_COMMAND =
  'Every non-transparent output pixel must be sampled from the same coordinate of the source image. If a pixel cannot be copied exactly from the source image, make it transparent or reject with source-edit-not-supported.';
const TRANSPARENT_OPENING_CUTOUT_COMMAND =
  'All collar openings, sleeve openings, armholes, and neckline gaps must stay transparent alpha cutouts where the character was removed; runtime body art must show through those openings.';
const NO_REVERSE_SIDE_OPENING_COMMAND =
  'In every opening, never draw rear collar rims, rear sleeve rims, inner cuff ellipses, or reverse-side fabric visible through those openings; also no inner collar walls or underside cloth.';
const SOURCE_IMAGE_MISMATCH_COMMAND =
  'If Image 1 is not pose-matched or does not already contain visible clothing pixels for this slot, stop with rejection status source-image-mismatch and produce no image. No replacement source may be created inside this garment extraction task.';
const SOURCE_MISMATCH_FIT_REJECTION_NOTE =
  'If the full-outfit source image does not already match this pose action and garment proportion, source-image-mismatch must reject instead of fixing pose action, sleeve direction, hem direction, or garment proportions.';
const SOURCE_POSE_GEOMETRY_MISMATCH_RETRY_NOTE =
  'Source map pose geometry check failed for this full-outfit source; reject with source-image-mismatch and regenerate a pose-matched full-outfit source before source-pixel extraction.';
const SAFE_BATCH_ID_PATTERN = /^[A-Za-z0-9-]+$/u;
const SHA256_PREFIX = 'sha256:';
const GENERATOR_OUTPUT_SPEC_ERROR_CODES = new Set([
  'canvas-size-mismatch',
  'missing-alpha-channel',
]);
const OUTPUT_HARD_SPEC = {
  width: 1024,
  height: 1024,
  pngMode: 'RGBA',
  colorSpace: 'sRGB',
  background: 'transparent',
  cornerAlphaMax: 0,
  noTrim: true,
  noCrop: true,
  noResize: true,
  noCoordinateShift: true,
};
const MODEL_CONFIG = {
  mode: 'pending-user-authorized-generator',
  requiredOutput: '1024x1024 transparent PNG RGBA sRGB',
  productionWriteAllowed: false,
};

const SLOT_MATERIALS = {
  top: 'anime garment fabric matched to the item identity',
  bottom: 'anime lower garment fabric with clean hem and seam edges',
  legwear: 'opaque or semi-opaque sock fabric without baked-in skin color',
  shoes: 'clean anime shoe material with no floor shadow',
  necklace: 'small neck accessory material with crisp alpha edges',
  jewelry: 'small jewelry material with crisp alpha edges',
  headwear: 'anime headwear fabric or accessory material with transparent inner gaps',
  hairAccessory: 'small hair ornament material with crisp silhouette edges',
  accessory: 'anime prop or bag material with transparent contact gaps',
};

const SLOT_FIT_MASK_IDS = {
  top: 'top-fit',
  bottom: 'bottom-fit',
  legwear: 'legwear-fit',
  shoes: 'shoes-fit',
  necklace: 'necklace-fit',
  jewelry: 'jewelry-fit',
  headwear: 'headwear-fit',
  hairAccessory: 'hairAccessory-fit',
  accessory: 'accessory-fit',
};

const RETRY_NOTES_BY_ERROR_CODE = {
  'bbox-outside-pose-fit': 'If source-visible target pixels fall outside the current slot bounds for this pose, reject as source-image-mismatch; do not tighten, shift, crop, resize, repaint, or CSS-repair the silhouette.',
  'bbox-touches-canvas-edge': 'Keep generous transparent padding around the canvas edges; do not touch or crop at any edge.',
  'canvas-size-mismatch': 'The extracted source-edit output must remain a native exact 1024x1024 full-canvas transparent PNG; do not resize, crop, pad, or re-sample after output.',
  'corner-alpha-visible': 'All four 16x16 corner samples must remain fully transparent with alpha 0.',
  'forbidden-skin-pixels': 'Do not include skin, hands, fingers, face, neck, legs, or body-color pixels; leave those regions transparent.',
  'body-action-fit-failed': SOURCE_MISMATCH_FIT_REJECTION_NOTE,
  'garment-proportion-mismatch': SOURCE_MISMATCH_FIT_REJECTION_NOTE,
  'image-read-failed': 'A readable pose-matched full-outfit source PNG set is required; if any source image is missing or unreadable, reject without producing a replacement image.',
  'missing-alpha-channel': 'Output a true PNG RGBA transparent layer with a real alpha channel.',
  'missing-required-anchor-coverage': 'Extracted visible garment pixels must already cover the required current-pose template anchor area in the source image.',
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
const EXTRACTION_NEGATIVE_PROMPT_TERMS = [
  'no standalone clothing',
  'no empty shirt',
  'no catalog clothing',
  'no complete wearable garment after subject removal',
  'no product-ready empty garment',
  'no empty wearable shirt',
  'no symmetrical product render',
  'no product mockup',
  'no pose-match draft',
  'no completed clothing',
  'no generated replacement clothing',
  'no source pixel mismatch',
  'no back collar',
  'no back neckline',
  'no back sleeve openings',
  'no back sleeve opening',
  'no rear collar rim',
  'no rear sleeve rim',
  'no rear sleeve cuff',
  'no sleeve tube interior',
  'no inner cuff ellipse',
  'no inner collar wall',
  'no inpainted collar interior',
  'no underside cloth',
  'no reverse-side fabric',
  'no garment backside',
  'no non-source pixel addition',
  'no hidden garment reconstruction',
  'no inferred clothing backside',
  'no hallucinated cloth behind body',
  'no invented occluded fabric',
  'no inpainted garment holes',
  'no filled occlusion holes',
  'no checkerboard preview',
];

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

const SLOT_CONTRACT_PROFILES = {
  top: {
    requiredTemplateAnchors: ['neck', 'shoulderLeft', 'shoulderRight', 'waist'],
    actionAnchorNames: ['handLeft', 'handRight'],
    forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
    boundsAnchorNames: ['neck', 'shoulderLeft', 'shoulderRight', 'waist', 'hip', 'handLeft', 'handRight'],
    horizontalMargin: 96,
    verticalTopMargin: 96,
    verticalBottomMargin: 90,
  },
  bottom: {
    requiredTemplateAnchors: ['waist', 'hip'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'footLeft', 'footRight'],
    boundsAnchorNames: ['waist', 'hip', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    horizontalMargin: 112,
    verticalTopMargin: 88,
    verticalBottomMargin: 92,
  },
  legwear: {
    requiredTemplateAnchors: ['ankleLeft', 'ankleRight'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['head', 'handLeft', 'handRight'],
    boundsAnchorNames: ['waist', 'hip', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight', 'footLeft', 'footRight'],
    horizontalMargin: 96,
    verticalTopMargin: 36,
    verticalBottomMargin: 44,
  },
  shoes: {
    requiredTemplateAnchors: ['footLeft', 'footRight'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
    boundsAnchorNames: ['ankleLeft', 'ankleRight', 'footLeft', 'footRight'],
    horizontalMargin: 128,
    verticalTopMargin: 96,
    verticalBottomMargin: 48,
  },
  necklace: {
    requiredTemplateAnchors: ['neck'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
    boundsAnchorNames: ['neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 96,
    verticalTopMargin: 72,
    verticalBottomMargin: 90,
  },
  jewelry: {
    requiredTemplateAnchors: ['handLeft', 'handRight', 'neck', 'head'],
    actionAnchorNames: ['handLeft', 'handRight'],
    forbiddenMaskIds: ['kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    boundsAnchorNames: ['head', 'neck', 'handLeft', 'handRight'],
    horizontalMargin: 88,
    verticalTopMargin: 88,
    verticalBottomMargin: 88,
  },
  headwear: {
    requiredTemplateAnchors: ['head'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['handLeft', 'handRight', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    boundsAnchorNames: ['head', 'neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 168,
    verticalTopMargin: 176,
    verticalBottomMargin: 112,
  },
  hairAccessory: {
    requiredTemplateAnchors: ['head'],
    actionAnchorNames: [],
    forbiddenMaskIds: ['handLeft', 'handRight', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    boundsAnchorNames: ['head', 'neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 152,
    verticalTopMargin: 152,
    verticalBottomMargin: 96,
  },
  accessory: {
    requiredTemplateAnchors: ['handLeft', 'handRight', 'shoulderLeft', 'shoulderRight', 'waist', 'hip'],
    actionAnchorNames: ['handLeft', 'handRight'],
    forbiddenMaskIds: ['head', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    boundsAnchorNames: ['head', 'shoulderLeft', 'shoulderRight', 'waist', 'hip', 'handLeft', 'handRight', 'footLeft', 'footRight'],
    horizontalMargin: 152,
    verticalTopMargin: 152,
    verticalBottomMargin: 64,
  },
};

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createDefaultBatchDate(currentDate = new Date()) {
  return currentDate.toISOString().slice(0, 10);
}

export function createCompanionRegenerationBatchPlans({
  queueDocument,
  manifest,
  promptPack,
  authorizedGeneratorMode = null,
  batchDate = createDefaultBatchDate(),
  templateReference = DEFAULT_TEMPLATE_REFERENCE,
  sourceQueuePath = null,
  candidateCountPerPose = DEFAULT_CANDIDATE_COUNT_PER_POSE,
  seedBaseStart = DEFAULT_SEED_BASE_START,
  sourceMapDocument = null,
}) {
  validateQueueDocument(queueDocument);
  validateManifest(manifest);
  const manifestItemsById = new Map(manifest.items.map((manifestItem) => [manifestItem.id, manifestItem]));
  const generatorModeStatus = createGeneratorModeStatus(queueDocument.generatorModeStatus);
  const generationLock = createGenerationLock({ authorizedGeneratorMode, generatorModeStatus, queueDocument });
  const templateMetadata = createTemplateMetadata(templateReference);
  const batches = queueDocument.retryItems.map((retryItem, retryItemIndex) => {
    const manifestItem = manifestItemsById.get(retryItem.itemId);

    if (!manifestItem || manifestItem.slot !== retryItem.slot) {
      throw new Error('retry item must exist in manifest with the same slot');
    }

    const partRole = resolvePartRole({ manifestItem, promptPack, retryItem });
    const sourceOutfit = resolveFullOutfitSourceId({
      itemId: retryItem.itemId,
      slot: retryItem.slot,
      sourceMapDocument,
    });
    const sourcePoseGeometryGate = createSourcePoseGeometryGate({
      retryItem,
      sourceMapDocument,
      sourceOutfit,
    });
    const batchPlan = createCompanionImagegenBatchPlan({
      promptPack,
      batchId: createBatchId({ batchDate, retryItem }),
      sourceOutfit,
      slot: retryItem.slot,
      item: retryItem.itemId,
      partRole,
      itemStyle: createItemStyle({ manifestItem, retryItem }),
      palette: createPaletteGuidance({ manifestItem, retryItem }),
      material: SLOT_MATERIALS[retryItem.slot] ?? 'anime wardrobe material with crisp transparent edges',
      templateReference,
      candidateCountPerPose,
      seedBase: Number(seedBaseStart) + retryItemIndex * 100,
    });
    const positivePrompts = appendRegenerationPromptNotes({
      positivePrompts: batchPlan.positivePrompts,
      retryItem,
    });
    const negativePrompt = appendRegenerationNegativePromptNotes({
      negativePrompt: batchPlan.negativePrompt,
      retryItem,
    });
    const promptHashes = createPromptHashes({ positivePrompts, negativePrompt });
    const reviewPolicy = {
      ...batchPlan.reviewPolicy,
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
      visibleInWardrobe: false,
      renderPlanEnabled: false,
    };
    const modelConfigHash = createSha256Hash(JSON.stringify(MODEL_CONFIG));
    const verificationContract = createVerificationContract({
      manifest,
      manifestItem,
      partRole,
      retryItem,
      templateMetadata,
    });
    const referenceImages = createReferenceImages({
      itemId: retryItem.itemId,
      outputPaths: batchPlan.outputPaths,
      sourceImagePaths: batchPlan.sourceImagePaths,
      slot: retryItem.slot,
      sourceOutfit,
    });
    const hashInputs = {
      ...batchPlan.hashInputs,
      templateMetadata,
      positivePromptHashes: promptHashes.positivePrompts,
      negativePromptHash: promptHashes.negativePrompt,
      modelConfigHash,
      outputHardSpecHash: createSha256Hash(JSON.stringify(OUTPUT_HARD_SPEC)),
      verificationContractHash: createSha256Hash(JSON.stringify(verificationContract)),
      referenceImagesHash: createSha256Hash(JSON.stringify(referenceImages)),
      sourcePoseGeometryGateHash: createSha256Hash(JSON.stringify(sourcePoseGeometryGate)),
    };

    return {
      ...batchPlan,
      generatedAt: new Date().toISOString(),
      sourceQueuePath,
      itemId: retryItem.itemId,
      sourceQueueState: retryItem.nextState,
      generationAction: DIRECT_EXTRACTION_ACTION,
      referenceImages,
      positivePrompts,
      negativePrompt,
      reviewPolicy,
      outputHardSpec: structuredClone(OUTPUT_HARD_SPEC),
      modelConfig: structuredClone(MODEL_CONFIG),
      generationLock: structuredClone(generationLock),
      modelConfigHash,
      promptHashes,
      hashInputs,
      batchConfigHash: createSha256Hash(JSON.stringify({
        batchId: batchPlan.batchId,
        hashInputs,
      })),
      verificationContract,
      regeneration: {
        sourceQueuePath,
        sourceFitFile: retryItem.sourceFitFile,
        sourceReviewFile: retryItem.sourceReviewFile ?? null,
        sourceEvidenceFile: retryItem.sourceEvidenceFile ?? null,
        sourceQueueState: retryItem.nextState,
        previousErrorCodes: [...retryItem.errorCodes],
        errorsByPose: structuredClone(retryItem.errorsByPose),
        sourcePoseGeometryGate,
        retryAction: DIRECT_EXTRACTION_ACTION,
        previousRejectedAction: retryItem.retryAction,
        retryNotes: createRetryNotes(retryItem.errorCodes),
        poseRetryNotes: createPoseRetryNotes(retryItem),
        failedPoses: Object.entries(retryItem.errorsByPose)
          .filter(([, errorCodes]) => errorCodes.length > 0)
          .map(([pose]) => pose),
        mustRemainDraft: true,
        generationLock: structuredClone(generationLock),
        productionApprovalBlockedUntil: [
          'generated',
          'alpha-cleaned',
          'fit-checked',
          'visually-reviewed',
          'production-copied',
          'manifest-approved',
        ],
        generatorModeStatus: structuredClone(generatorModeStatus),
      },
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    sourceQueueGeneratedAt: queueDocument.generatedAt ?? null,
    totalBatchCount: batches.length,
    generatorModeStatus: structuredClone(generatorModeStatus),
    generationLock: structuredClone(generationLock),
    batches,
  };
}

export async function writeCompanionRegenerationBatchPlans({ result, outputDirectory, summaryPath }) {
  await mkdir(outputDirectory, { recursive: true });
  const batchFiles = [];

  for (const batch of result.batches) {
    const batchFilePath = path.join(outputDirectory, `${batch.batchId}.json`);
    await writeFile(batchFilePath, `${JSON.stringify(batch, null, 2)}\n`, 'utf8');
    batchFiles.push(batchFilePath);
  }

  await removeStaleBatchFiles({ outputDirectory, batchFiles });

  if (summaryPath) {
    await mkdir(path.dirname(summaryPath), { recursive: true });
    await writeFile(summaryPath, `${JSON.stringify(createSummary(result, batchFiles), null, 2)}\n`, 'utf8');
  }

  return {
    batchFiles,
    summaryPath,
  };
}

async function removeStaleBatchFiles({ outputDirectory, batchFiles }) {
  const resolvedOutputDirectory = path.resolve(outputDirectory);
  const currentBatchFiles = new Set(batchFiles.map((batchFile) => path.resolve(batchFile)));
  const directoryEntries = await readdir(resolvedOutputDirectory, { withFileTypes: true });

  for (const directoryEntry of directoryEntries) {
    if (!directoryEntry.isFile() || !directoryEntry.name.endsWith('.json')) {
      continue;
    }

    const staleBatchPath = path.join(resolvedOutputDirectory, directoryEntry.name);
    if (currentBatchFiles.has(staleBatchPath)) {
      continue;
    }

    if (!isPathInsideDirectory(staleBatchPath, resolvedOutputDirectory)) {
      throw new Error('stale batch path resolves outside output directory');
    }

    await rm(staleBatchPath, { force: true });
  }
}

function createSummary(result, batchFiles) {
  return {
    generatedAt: result.generatedAt,
    sourceQueueGeneratedAt: result.sourceQueueGeneratedAt,
    totalBatchCount: result.totalBatchCount,
    generatorModeStatus: result.generatorModeStatus,
    generationLock: result.generationLock,
    batches: result.batches.map((batch, batchIndex) => ({
      batchId: batch.batchId,
      slot: batch.slot,
      item: batch.item,
      partRole: batch.partRole,
      poses: batch.poses,
      sourceOutfit: batch.sourceOutfit,
      sourceFitFile: batch.regeneration.sourceFitFile,
      sourceQueuePath: batch.sourceQueuePath,
      previousErrorCodes: batch.regeneration.previousErrorCodes,
      failedPoses: batch.regeneration.failedPoses,
      sourcePoseGeometryGate: batch.regeneration.sourcePoseGeometryGate,
      retryAction: batch.regeneration.retryAction,
      generationAction: batch.generationAction,
      previousRejectedAction: batch.regeneration.previousRejectedAction,
      referenceImages: batch.referenceImages,
      sourceImagePaths: batch.sourceImagePaths,
      inputImages: batch.inputImages,
      outputPaths: batch.outputPaths,
      batchFile: normalizeMaybeProjectRelativePath(batchFiles[batchIndex]),
      reviewPolicy: batch.reviewPolicy,
      generationLock: batch.generationLock,
    })),
  };
}

function createVerificationContract({ manifest, manifestItem, partRole, retryItem, templateMetadata }) {
  const slotContractProfile = SLOT_CONTRACT_PROFILES[retryItem.slot] ?? {
    requiredTemplateAnchors: [],
    actionAnchorNames: [],
    forbiddenMaskIds: [],
    boundsAnchorNames: [],
    horizontalMargin: 128,
    verticalTopMargin: 128,
    verticalBottomMargin: 128,
  };
  const selectedPart = (manifestItem.parts ?? []).find((part) => part.id === partRole)
    ?? (manifestItem.parts ?? [])[0]
    ?? {};
  const fitMaskId = SLOT_FIT_MASK_IDS[retryItem.slot] ?? `${retryItem.slot}-fit`;
  const anchorSetId = selectedPart.anchorSetId ?? `${retryItem.slot}-template`;
  const poses = Object.fromEntries(
    Object.entries(manifest.templateAnchors ?? {}).map(([pose, poseAnchors]) => [
      pose,
      createPoseVerificationContract({
        fitMaskId,
        forbiddenMaskIds: slotContractProfile.forbiddenMaskIds,
        manifestMaskId: selectedPart.maskId,
        pose,
        poseAnchors,
        requiredTemplateAnchors: slotContractProfile.requiredTemplateAnchors,
        seamIds: Array.isArray(selectedPart.seamIds) ? selectedPart.seamIds : [],
        slot: retryItem.slot,
        slotContractProfile,
        templateMetadata,
      }),
    ]),
  );
  const slotMaskContract = createSlotMaskContract({
    anchorSetId,
    fitMaskId,
    forbiddenMaskIds: slotContractProfile.forbiddenMaskIds,
    partRole,
    poses,
    slot: retryItem.slot,
  });

  return {
    slot: retryItem.slot,
    itemId: retryItem.itemId,
    partRole,
    template: structuredClone(templateMetadata),
    anchorSetId,
    slotMaskContract,
    alphaCoverageBudget: resolveAlphaCoverageBudget(retryItem.slot),
    bboxPolicy: 'visible alpha bbox must stay inside allowedBBox and must not touch canvas edge',
    forbiddenMaskPolicy: 'forbiddenMaskIds must have no visible alpha or skin-colored pixels',
    seamPolicy: 'seam gap or overlap must stay within 2px unless a stricter slot profile applies',
    fourPoseCompletenessPolicy: 'idle, correct, cheer, and thinking must all exist and be independently fit-checked',
    retryEscalationPolicy: 'same item and error family fails 3 times -> needs-human-production-decision',
    poses,
  };
}

function createSourcePoseGeometryGate({
  retryItem,
  sourceMapDocument,
  sourceOutfit,
}) {
  if (!sourceMapDocument) {
    return createSourcePoseGeometryGateNotInspected({
      reason: 'source-map-not-provided',
      retryItem,
      sourceOutfit,
    });
  }

  const sourceMapItem = findSourceMapItem({
    retryItem,
    sourceMapDocument,
    sourceOutfit,
  });

  if (!sourceMapItem) {
    return createSourcePoseGeometryGateNotInspected({
      reason: 'source-map-item-not-found',
      retryItem,
      sourceOutfit,
    });
  }

  const poses = Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      normalizeSourcePoseGeometryCompatibility({ pose, sourceMapItem }),
    ]),
  );
  const blockedPoses = Object.entries(poses)
    .filter(([, poseCompatibility]) => poseCompatibility.status === 'fail')
    .map(([pose]) => pose);
  const inspectedPoses = Object.values(poses)
    .filter((poseCompatibility) => poseCompatibility.status !== 'not-inspected');
  const status = blockedPoses.length > 0
    ? 'fail'
    : (inspectedPoses.length > 0 ? 'pass' : 'not-inspected');

  return {
    status,
    itemId: retryItem.itemId,
    slot: retryItem.slot,
    sourceOutfitId: sourceMapItem.sourceOutfitId ?? sourceOutfit,
    blockedPoses,
    poses,
    retryNotes: Object.fromEntries(
      blockedPoses.map((pose) => [
        pose,
        `${pose}: ${SOURCE_POSE_GEOMETRY_MISMATCH_RETRY_NOTE}`,
      ]),
    ),
  };
}

function createSourcePoseGeometryGateNotInspected({
  reason,
  retryItem,
  sourceOutfit,
}) {
  return {
    status: 'not-inspected',
    itemId: retryItem.itemId,
    slot: retryItem.slot,
    sourceOutfitId: sourceOutfit,
    blockedPoses: [],
    poses: Object.fromEntries(
      REQUIRED_POSES.map((pose) => [
        pose,
        {
          pose,
          status: 'not-inspected',
          reason,
        },
      ]),
    ),
    retryNotes: {},
    reason,
  };
}

function findSourceMapItem({
  retryItem,
  sourceMapDocument,
  sourceOutfit,
}) {
  if (!Array.isArray(sourceMapDocument.items)) {
    return null;
  }

  return sourceMapDocument.items.find((sourceMapItem) =>
    sourceMapItem?.itemId === retryItem.itemId &&
    sourceMapItem?.slot === retryItem.slot &&
    (sourceOutfit === null || sourceMapItem.sourceOutfitId === undefined || sourceMapItem.sourceOutfitId === sourceOutfit),
  ) ?? null;
}

function normalizeSourcePoseGeometryCompatibility({ pose, sourceMapItem }) {
  const sourcePoseRecord = (sourceMapItem.poses ?? [])
    .find((poseRecord) => poseRecord?.pose === pose);
  const poseGeometryCompatibility = sourcePoseRecord?.poseGeometryCompatibility;

  if (!isPlainObject(poseGeometryCompatibility)) {
    return {
      pose,
      status: 'not-inspected',
      reason: 'pose-geometry-compatibility-missing',
    };
  }

  return {
    pose,
    status: normalizeSourcePoseGeometryStatus(poseGeometryCompatibility.status),
    tolerancePx: poseGeometryCompatibility.tolerancePx ?? null,
    maximumAbsoluteDelta: poseGeometryCompatibility.maximumAbsoluteDelta ?? null,
    bboxDelta: poseGeometryCompatibility.bboxDelta ?? null,
    baseVisibleBBox: poseGeometryCompatibility.baseVisibleBBox ?? null,
    fullOutfitVisibleBBox: poseGeometryCompatibility.fullOutfitVisibleBBox ?? null,
    reason: poseGeometryCompatibility.reason ?? null,
  };
}

function normalizeSourcePoseGeometryStatus(status) {
  if (status === 'pass' || status === 'fail' || status === 'not-inspected') {
    return status;
  }

  return 'not-inspected';
}

function createPoseVerificationContract({
  fitMaskId,
  forbiddenMaskIds,
  manifestMaskId,
  pose,
  poseAnchors,
  requiredTemplateAnchors,
  seamIds,
  slot,
  slotContractProfile,
  templateMetadata,
}) {
  const templateAnchors = pickTemplateAnchors({ poseAnchors, anchorNames: requiredTemplateAnchors });
  const actionTemplateAnchors = pickTemplateAnchors({
    poseAnchors,
    anchorNames: slotContractProfile.actionAnchorNames ?? [],
  });
  const allowedBBox = createAllowedBBox({ poseAnchors, slotContractProfile });
  const seamIdsCopy = [...seamIds];
  const forbiddenMaskIdsCopy = [...forbiddenMaskIds];
  const fitMaskDefinition = {
    id: fitMaskId,
    source: 'derived-slot-contract',
    slot,
    pose,
    templateReference: templateMetadata.templateReference,
    requiredTemplateAnchors,
    allowedBBox,
  };
  const forbiddenMaskDefinition = {
    id: `${fitMaskId}-forbidden-body-regions`,
    source: 'derived-slot-contract',
    slot,
    pose,
    templateReference: templateMetadata.templateReference,
    forbiddenMaskIds: forbiddenMaskIdsCopy,
  };

  return {
    requiredTemplateAnchors: [...slotContractProfile.requiredTemplateAnchors],
    templateAnchors,
    templateAnchorsHash: createSha256Hash(JSON.stringify(templateAnchors)),
    actionTemplateAnchors,
    actionTemplateAnchorsHash: createSha256Hash(JSON.stringify(actionTemplateAnchors)),
    templateReferenceHash: createSha256Hash(templateMetadata.templateReference),
    fitMaskId,
    fitMaskSource: 'derived-slot-contract',
    fitMaskHash: createSha256Hash(JSON.stringify(fitMaskDefinition)),
    legacyManifestMaskId: manifestMaskId ?? null,
    forbiddenMaskIds: forbiddenMaskIdsCopy,
    forbiddenMaskBundleId: forbiddenMaskDefinition.id,
    forbiddenMaskHash: createSha256Hash(JSON.stringify(forbiddenMaskDefinition)),
    seamIds: seamIdsCopy,
    allowedBBox,
    allowedBBoxHash: createSha256Hash(JSON.stringify(allowedBBox)),
  };
}

function createSlotMaskContract({ anchorSetId, fitMaskId, forbiddenMaskIds, partRole, poses, slot }) {
  return {
    slot,
    partRole,
    anchorSetId,
    fitMaskId,
    forbiddenMaskIds: [...forbiddenMaskIds],
    maskHashesByPose: Object.fromEntries(
      Object.entries(poses).map(([pose, poseContract]) => [
        pose,
        {
          fitMask: poseContract.fitMaskHash,
          forbiddenMask: poseContract.forbiddenMaskHash,
          allowedBBox: poseContract.allowedBBoxHash,
        },
      ]),
    ),
    templateAnchorsHashByPose: Object.fromEntries(
      Object.entries(poses).map(([pose, poseContract]) => [pose, poseContract.templateAnchorsHash]),
    ),
  };
}

function createTemplateMetadata(templateReference) {
  const [templateId, templateVersion] = templateReference.split('/');

  return {
    id: templateId || DEFAULT_TEMPLATE_REFERENCE,
    version: templateVersion || DEFAULT_TEMPLATE_METADATA_VERSION,
    reference: templateReference,
    templateReference,
    templateId: templateId || DEFAULT_TEMPLATE_REFERENCE,
    templateVersion: templateVersion || DEFAULT_TEMPLATE_METADATA_VERSION,
    baseArtVersion: DEFAULT_BASE_ART_VERSION,
    referenceHash: createSha256Hash(templateReference),
    baseArtHash: createSha256Hash(DEFAULT_BASE_ART_VERSION),
    styleGuideVersion: DEFAULT_STYLE_GUIDE_VERSION,
  };
}

function createGeneratorModeStatus(generatorModeStatus) {
  const generatorProbeEscalation = createGeneratorProbeEscalation(generatorModeStatus.probes ?? []);

  return {
    ...structuredClone(generatorModeStatus),
    requiredUserAuthorizationForNextGeneratorPath: REQUIRED_USER_AUTHORIZATION_FOR_SOURCE_EDIT,
    retryEscalation: generatorProbeEscalation,
  };
}

function createGenerationLock({ authorizedGeneratorMode, generatorModeStatus, queueDocument }) {
  const effectiveAuthorizedGeneratorMode = authorizedGeneratorMode
    ?? queueDocument.authorizedGeneratorMode
    ?? generatorModeStatus.authorizedGeneratorMode
    ?? null;
  const locked = generatorModeStatus.retryEscalation.blocksBuiltInRetries
    && effectiveAuthorizedGeneratorMode !== REQUIRED_AUTHORIZED_GENERATOR_MODE;

  return {
    locked,
    authorizedGeneratorMode: effectiveAuthorizedGeneratorMode,
    requiredAuthorizedGeneratorMode: locked ? REQUIRED_AUTHORIZED_GENERATOR_MODE : null,
    reason: locked
      ? 'built-in image generation has reached the repeated generator-output-spec failure threshold'
      : null,
    blockedActions: locked
      ? ['built-in-image-gen-retry', 'production-copy', 'manifest-approval']
      : [],
  };
}

function createGeneratorProbeEscalation(probes) {
  const familyCounts = new Map();

  for (const probe of probes) {
    if (!isPlainObject(probe) || probe.status !== 'fail') {
      continue;
    }

    const errorCodes = Array.isArray(probe.errorCodes) ? probe.errorCodes : [];
    const familyKey = createProbeFailureFamilyKey({ filePath: probe.file, errorCodes });
    const familyCount = familyCounts.get(familyKey) ?? {
      familyKey,
      failedProbeCount: 0,
      files: [],
      errorCodes: new Set(),
    };

    familyCount.failedProbeCount += 1;
    familyCount.files.push(probe.file);
    for (const errorCode of errorCodes) {
      familyCount.errorCodes.add(errorCode);
    }
    familyCounts.set(familyKey, familyCount);
  }

  const escalatedFamilies = [...familyCounts.values()]
    .filter((familyCount) => familyCount.failedProbeCount >= GENERATOR_PROBE_ESCALATION_THRESHOLD)
    .map((familyCount) => ({
      familyKey: familyCount.familyKey,
      failedProbeCount: familyCount.failedProbeCount,
      threshold: GENERATOR_PROBE_ESCALATION_THRESHOLD,
      errorCodes: [...familyCount.errorCodes].sort(),
      files: [...familyCount.files],
    }));

  return {
    threshold: GENERATOR_PROBE_ESCALATION_THRESHOLD,
    status: escalatedFamilies.length > 0 ? 'needs-authorized-native-transparent-generator' : 'monitor',
    blocksBuiltInRetries: escalatedFamilies.length > 0,
    escalatedFamilies,
  };
}

function createProbeFailureFamilyKey({ filePath, errorCodes }) {
  const outputSpecErrorCodes = errorCodes.filter((errorCode) => GENERATOR_OUTPUT_SPEC_ERROR_CODES.has(errorCode));

  if (outputSpecErrorCodes.length > 0) {
    return `${createProbeSubjectKey(filePath)}:generator-output-spec`;
  }

  return `${createProbeSubjectKey(filePath)}:${[...errorCodes].sort().join('+') || 'unknown-error'}`;
}

function createProbeSubjectKey(filePath) {
  const fileName = path.basename(String(filePath ?? 'unknown-probe'));
  const withoutExtension = fileName.replace(/\.json$/u, '');

  return withoutExtension
    .replace(/^\d{4}-\d{2}-\d{2}-/u, '')
    .replace(/-v\d+.*$/u, '');
}

function pickTemplateAnchors({ poseAnchors, anchorNames }) {
  return Object.fromEntries(
    anchorNames
      .filter((anchorName) => isAnchor(poseAnchors?.[anchorName]))
      .map((anchorName) => [anchorName, poseAnchors[anchorName]]),
  );
}

function createAllowedBBox({ poseAnchors, slotContractProfile }) {
  const anchors = slotContractProfile.boundsAnchorNames
    .map((anchorName) => poseAnchors?.[anchorName])
    .filter(isAnchor);

  if (anchors.length === 0) {
    return {
      minimumX: 0,
      minimumY: 0,
      maximumX: OUTPUT_HARD_SPEC.width - 1,
      maximumY: OUTPUT_HARD_SPEC.height - 1,
    };
  }

  const xValues = anchors.map((anchor) => anchor.x);
  const yValues = anchors.map((anchor) => anchor.y);

  return {
    minimumX: clampCanvasCoordinate(Math.min(...xValues) - slotContractProfile.horizontalMargin),
    minimumY: clampCanvasCoordinate(Math.min(...yValues) - slotContractProfile.verticalTopMargin),
    maximumX: clampCanvasCoordinate(Math.max(...xValues) + slotContractProfile.horizontalMargin),
    maximumY: clampCanvasCoordinate(Math.max(...yValues) + slotContractProfile.verticalBottomMargin),
  };
}

function resolveAlphaCoverageBudget(slot) {
  const budgets = {
    top: { minimum: 0.02, maximum: 0.18 },
    bottom: { minimum: 0.02, maximum: 0.16 },
    legwear: { minimum: 0.01, maximum: 0.1 },
    shoes: { minimum: 0.005, maximum: 0.08 },
    necklace: { minimum: 0.002, maximum: 0.12 },
    jewelry: { minimum: 0.001, maximum: 0.05 },
    headwear: { minimum: 0.002, maximum: 0.12 },
    hairAccessory: { minimum: 0.001, maximum: 0.06 },
    accessory: { minimum: 0.002, maximum: 0.12 },
  };

  return budgets[slot] ?? { minimum: 0.001, maximum: 0.2 };
}

function appendRegenerationPromptNotes({ positivePrompts, retryItem }) {
  return Object.fromEntries(
    Object.entries(positivePrompts).map(([pose, positivePrompt]) => {
      const directExtractionPromptText = createDirectVisibleExtractionPromptText({
        itemId: retryItem.itemId,
        slot: retryItem.slot,
      });

      return [
        pose,
        `${normalizePositivePromptForExtraction(positivePrompt)}\n${directExtractionPromptText}`,
      ];
    }),
  );
}

function appendRegenerationNegativePromptNotes({ negativePrompt, retryItem }) {
  const extraNegativePromptTerms = [
    ...EXTRACTION_NEGATIVE_PROMPT_TERMS,
    ...(SLOT_NEGATIVE_PROMPT_CONTRACTS[retryItem.slot] ?? []),
    ...(retryItem.itemId === 'retro-gym-sport'
      ? ['no sailor collar', 'no hoodie', 'no scarf', 'no jacket', 'no full sport outfit']
      : []),
  ];

  if (extraNegativePromptTerms.length === 0) {
    return negativePrompt;
  }

  return `${negativePrompt}, ${[...new Set(extraNegativePromptTerms)].join(', ')}`;
}

function createItemStyleContractText(itemId) {
  return (ITEM_STYLE_CONTRACTS[itemId] ?? []).join('\n');
}

function createDirectVisibleExtractionPromptText({ itemId, slot }) {
  return [
    'Visible worn garment extraction workflow:',
    'Direct visible garment extraction from Image 1 only; Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.',
    'Direct source image edit the full-outfit source image for this exact pose; reject source-image-mismatch if Image 1 lacks pose-matched visible clothing pixels for this slot.',
    'Do not remove the body first and then inpaint, hallucinate, complete, or synthesize cloth behind it.',
    'Do not create a standalone garment, empty clothing product, catalog item, pose-match draft, or replacement full-outfit source.',
    'Do not draw or infer hidden back collar, back sleeve openings, sleeve interiors, backside fabric, or occluded cloth; keep them transparent or reject.',
  ].join('\n');
}

function createReferenceImages({ itemId, outputPaths, sourceImagePaths, slot, sourceOutfit }) {
  const fullOutfitReferenceId = sourceOutfit ?? resolveFullOutfitSourceId({ itemId, slot });

  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      [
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
          path:
            sourceImagePaths?.[pose] ??
            `apps/web/public/live2d/study-companion/outfits/${fullOutfitReferenceId}/q-companion-${pose}.png`,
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
          path: outputPaths?.[pose] ?? `apps/web/public/live2d/study-companion/layers-imagegen/${slot}/${itemId}/q-companion-${pose}.png`,
          required: false,
          usage: 'read-only rejected draft audit reference; do not use it as an edit target, visual source, or garment pixel source',
          geometryAuthority: false,
          textureAuthority: false,
        },
      ],
    ]),
  );
}

function resolveFullOutfitSourceId({ itemId, slot, sourceMapDocument = null }) {
  const sourceMapItem = sourceMapDocument
    ? findSourceMapItem({
      retryItem: { itemId, slot },
      sourceMapDocument,
      sourceOutfit: null,
    })
    : null;

  return sourceMapItem?.sourceOutfitId ?? ITEM_FULL_OUTFIT_REFERENCE_IDS[itemId] ?? itemId;
}

function normalizePositivePromptForExtraction(positivePrompt) {
  const normalizedPrompt = normalizeExtractionPromptText(positivePrompt)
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

  return ['Direct source image edit task.', ...retainedLines].join('\n');
}

function isLegacyGenerationPromptLine(line) {
  return [
    /^Create an isolated layer for the requested study companion wardrobe asset\.$/u,
    /^Prepare an isolated layer for the requested study companion wardrobe asset\.$/u,
    /^Item style:/u,
    /^Palette:/u,
    /^Material:/u,
    /^Use the provided same character template reference:/u,
    /^The output must be a transparent PNG layer/u,
    /^Preserve the same template alignment/u,
    /^Generate only the isolated/u,
    /^Output only the isolated/u,
    /^Keep all non-target regions fully transparent/u,
    /^Do not include body, face, skin,/u,
    /^Preserve clean alpha edges/u,
    /^Direct image-to-image source edit task\.$/u,
    /^Direct source image edit task\.$/u,
  ].some((legacyPattern) => legacyPattern.test(line));
}

function createPoseRejectionFindings({ pose, retryItem }) {
  return (retryItem.rejectionReasons ?? [])
    .filter((rejectionReason) => typeof rejectionReason === 'string')
    .flatMap((rejectionReason) => {
      const [reasonPose, ...messageParts] = rejectionReason.split(':');
      const message = messageParts.join(':').trim();

      if (reasonPose === pose && message.length > 0) {
        return [normalizeExtractionPromptText(message)];
      }

      if (!REQUIRED_POSES.includes(reasonPose) && rejectionReason.length > 0) {
        return [normalizeExtractionPromptText(rejectionReason)];
      }

      return [];
    });
}

function normalizeExtractionPromptText(promptText) {
  return String(promptText)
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
    .replace(/\bpose base references\b/gu, 'pose-matched full-outfit source images');
}

function createRetryNotes(errorCodes) {
  return [...new Set(errorCodes)]
    .sort()
    .map((errorCode) => RETRY_NOTES_BY_ERROR_CODE[errorCode] ?? `Resolve verifier error code ${errorCode} before the next fit check.`);
}

function createPoseRetryNotes(retryItem) {
  return Object.fromEntries(
    Object.entries(retryItem.errorsByPose).map(([pose, poseErrorCodes]) => [
      pose,
      createRetryNotes([...new Set([...retryItem.errorCodes, ...poseErrorCodes])]),
    ]),
  );
}

function createPromptHashes({ positivePrompts, negativePrompt }) {
  return {
    positivePrompts: Object.fromEntries(
      Object.entries(positivePrompts).map(([pose, positivePrompt]) => [pose, createSha256Hash(positivePrompt)]),
    ),
    negativePrompt: createSha256Hash(negativePrompt),
  };
}

function createSha256Hash(value) {
  return `${SHA256_PREFIX}${createHash('sha256').update(String(value)).digest('hex')}`;
}

function createBatchId({ batchDate, retryItem }) {
  const batchId = `${batchDate}-${retryItem.slot}-${retryItem.itemId}-regenerate-v001`;

  if (!SAFE_BATCH_ID_PATTERN.test(batchId)) {
    throw new Error('regeneration batchId must be a safe path segment');
  }

  return batchId;
}

function createItemStyle({ manifestItem, retryItem }) {
  const label = manifestItem.label ?? retryItem.itemId;
  const readableItemId = retryItem.itemId.replace(/-/gu, ' ');
  const failureSource = retryItem.sourceReviewFile
    ? 'Photoshop visual review failures'
    : 'fit-gate failures';

  return `${label} (${readableItemId}) isolated ${retryItem.slot} layer direct visible garment extraction from ${failureSource}`;
}

function createPaletteGuidance({ manifestItem, retryItem }) {
  return `preserve the existing palette identity for ${manifestItem.label ?? retryItem.itemId}; avoid skin tones, background colors, chroma-key colors, and full-body preview colors`;
}

function resolvePartRole({ manifestItem, promptPack, retryItem }) {
  const slotDefinition = promptPack.slots[retryItem.slot];

  if (!slotDefinition) {
    throw new Error('retry item slot must exist in prompt pack slots');
  }

  const manifestPartIds = (manifestItem.parts ?? []).map((part) => part.id).filter((partId) => typeof partId === 'string');
  const manifestPartRole = manifestPartIds.find((partId) => slotDefinition.partRoles.includes(partId));

  if (manifestPartRole) {
    return manifestPartRole;
  }

  const itemSpecificPartRole = resolveItemSpecificPartRole({ itemId: retryItem.itemId, slot: retryItem.slot });

  if (itemSpecificPartRole && slotDefinition.partRoles.includes(itemSpecificPartRole)) {
    return itemSpecificPartRole;
  }

  if (slotDefinition.partRoles.includes('base')) {
    return 'base';
  }

  return slotDefinition.partRoles[0];
}

function resolveItemSpecificPartRole({ itemId, slot }) {
  if (slot === 'hairAccessory') {
    if (itemId.includes('bow')) {
      return 'bow';
    }

    if (itemId.includes('flower')) {
      return 'flower';
    }

    return 'clip';
  }

  if (slot === 'necklace') {
    if (itemId.includes('choker')) {
      return 'choker';
    }

    return 'chain';
  }

  if (slot === 'jewelry') {
    if (itemId.includes('bracelet')) {
      return 'bracelet';
    }

    return 'ring';
  }

  return null;
}

function validateQueueDocument(queueDocument) {
  if (!isPlainObject(queueDocument)) {
    throw new Error('queueDocument must be an object');
  }

  if (!isPlainObject(queueDocument.generatorModeStatus)) {
    throw new Error('queueDocument.generatorModeStatus must be an object');
  }

  if (!Array.isArray(queueDocument.retryItems)) {
    throw new Error('queueDocument.retryItems must be an array');
  }

  for (const retryItem of queueDocument.retryItems) {
    validateRetryItem(retryItem);
  }
}

function validateRetryItem(retryItem) {
  if (!isPlainObject(retryItem)) {
    throw new Error('retry item must be an object');
  }

  for (const fieldName of ['slot', 'itemId', 'sourceFitFile', 'nextState', 'retryAction']) {
    if (typeof retryItem[fieldName] !== 'string' || retryItem[fieldName].length === 0) {
      throw new Error(`retry item ${fieldName} must be a non-empty string`);
    }
  }

  if (!Array.isArray(retryItem.errorCodes)) {
    throw new Error('retry item errorCodes must be an array');
  }

  if (!isPlainObject(retryItem.errorsByPose)) {
    throw new Error('retry item errorsByPose must be an object');
  }
}

function validateManifest(manifest) {
  if (!isPlainObject(manifest) || !Array.isArray(manifest.items)) {
    throw new Error('manifest.items must be an array');
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAnchor(anchor) {
  return Number.isFinite(anchor?.x) && Number.isFinite(anchor?.y);
}

function clampCanvasCoordinate(value) {
  return Math.max(0, Math.min(OUTPUT_HARD_SPEC.width - 1, Math.round(value)));
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const queueDocument = await loadJsonFile(resolveProjectInputPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH));
  const manifest = await loadJsonFile(resolveProjectInputPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH));
  const promptPack = await loadCompanionImagegenPromptPack(cliOptions.promptPackPath);
  const sourceMapDocument = await loadOptionalSourceMapDocument(cliOptions.sourceMapPath);
  const result = createCompanionRegenerationBatchPlans({
    queueDocument,
    manifest,
    promptPack,
    authorizedGeneratorMode: cliOptions.authorizedGeneratorMode ?? null,
    batchDate: cliOptions.batchDate ?? createDefaultBatchDate(),
    templateReference: cliOptions.templateReference ?? DEFAULT_TEMPLATE_REFERENCE,
    sourceQueuePath: normalizeProjectRelativePath(resolveProjectInputPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH)),
    candidateCountPerPose: cliOptions.candidateCountPerPose ?? DEFAULT_CANDIDATE_COUNT_PER_POSE,
    seedBaseStart: cliOptions.seedBaseStart ?? DEFAULT_SEED_BASE_START,
    sourceMapDocument,
  });
  const writeResult = await writeCompanionRegenerationBatchPlans({
    result,
    outputDirectory: resolveProjectInputPath(cliOptions.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY),
    summaryPath: resolveProjectInputPath(cliOptions.summaryPath ?? DEFAULT_SUMMARY_PATH),
  });

  console.log(JSON.stringify({
    totalBatchCount: result.totalBatchCount,
    outputDirectory: normalizeProjectRelativePath(writeResult.batchFiles.length > 0 ? path.dirname(writeResult.batchFiles[0]) : DEFAULT_OUTPUT_DIRECTORY),
    summaryPath: normalizeProjectRelativePath(writeResult.summaryPath ?? DEFAULT_SUMMARY_PATH),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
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
    } else if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--prompt-pack') {
      cliOptions.promptPackPath = resolveProjectInputPath(argumentValue);
    } else if (argumentName === '--authorized-generator-mode') {
      cliOptions.authorizedGeneratorMode = argumentValue;
    } else if (argumentName === '--out-dir') {
      cliOptions.outputDirectory = argumentValue;
    } else if (argumentName === '--summary') {
      cliOptions.summaryPath = argumentValue;
    } else if (argumentName === '--source-map') {
      cliOptions.sourceMapPath = argumentValue;
    } else if (argumentName === '--batch-date') {
      cliOptions.batchDate = argumentValue;
    } else if (argumentName === '--template-reference') {
      cliOptions.templateReference = argumentValue;
    } else if (argumentName === '--candidate-count-per-pose') {
      cliOptions.candidateCountPerPose = normalizePositiveInteger('candidate-count-per-pose', argumentValue);
    } else if (argumentName === '--seed-base-start') {
      cliOptions.seedBaseStart = normalizeSafeInteger('seed-base-start', argumentValue);
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function loadOptionalSourceMapDocument(sourceMapPath) {
  const resolvedSourceMapPath = resolveProjectInputPath(sourceMapPath ?? DEFAULT_SOURCE_MAP_PATH);

  try {
    return await loadJsonFile(resolvedSourceMapPath);
  } catch (error) {
    if (!sourceMapPath && error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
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

function normalizeMaybeProjectRelativePath(filePath) {
  if (!filePath) {
    return filePath;
  }

  const resolvedPath = path.resolve(filePath);
  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    return filePath;
  }

  return normalizeProjectRelativePath(resolvedPath);
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
