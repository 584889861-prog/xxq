import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  createCompanionImagegenBatchPlan,
  loadCompanionImagegenPromptPack,
} from './create-companion-imagegen-batch.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-imagegen-batch.mjs', import.meta.url);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const MAX_SOURCE_EDIT_PROMPT_LENGTH = 3800;
const SAMPLE_BATCH_INPUT = {
  batchId: '2026-07-03-top-sailor-collar-v001',
  sourceOutfit: 'school-q',
  slot: 'top',
  item: 'sailor-collar-navy',
  partRole: 'base',
  itemStyle: 'navy sailor blouse',
  palette: 'navy, cream',
  material: 'cotton',
  templateReference: 'study-companion-v2',
  candidateCountPerPose: 6,
  seedBase: 7000,
};

test('creates four pose output paths and prompts from the prompt pack', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const batchPlan = createCompanionImagegenBatchPlan({
    promptPack,
    ...SAMPLE_BATCH_INPUT,
  });

  assert.equal(batchPlan.batchId, SAMPLE_BATCH_INPUT.batchId);
  assert.deepEqual(batchPlan.canvas, {
    width: 1024,
    height: 1024,
    background: 'transparent',
  });
  assert.equal(batchPlan.slot, SAMPLE_BATCH_INPUT.slot);
  assert.equal(batchPlan.item, SAMPLE_BATCH_INPUT.item);
  assert.equal(batchPlan.partRole, SAMPLE_BATCH_INPUT.partRole);
  assert.equal(batchPlan.sourceOutfit, SAMPLE_BATCH_INPUT.sourceOutfit);
  assert.deepEqual(batchPlan.poses, REQUIRED_POSES);
  assert.equal(batchPlan.candidateCountPerPose, SAMPLE_BATCH_INPUT.candidateCountPerPose);
  assert.equal(batchPlan.reviewPolicy.sourceMode, 'draft');
  assert.equal(batchPlan.reviewPolicy.approvedForMixAndMatch, false);
  assert.deepEqual(batchPlan.sourceEditPolicy, {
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
  });
  assert.equal(typeof batchPlan.negativePrompt, 'string');
  assert.equal(batchPlan.sourceEditPolicy.confirmedSourceImageRequired, true);
  assert.equal(batchPlan.sourceEditPolicy.editTarget, 'confirmed-full-character-source-image');
  assert.equal(batchPlan.sourceEditPolicy.singleImageEditTargetOnly, true);
  assert.equal(batchPlan.sourceEditPolicy.directImageToImageEditRequired, true);
  assert.equal(batchPlan.sourceEditPolicy.sourceImageAsEditTargetNotReference, true);
  assert.equal(batchPlan.sourceEditPolicy.sourceImageReferenceUsageAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.deletePersonKeepTargetWardrobeOnly, true);
  assert.equal(batchPlan.sourceEditPolicy.subjectRemovalOnly, true);
  assert.equal(batchPlan.sourceEditPolicy.sourcePixelPreserving, true);
  assert.equal(batchPlan.sourceEditPolicy.regenerateClothingStructureAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.preserveNothingElseChanged, true);
  assert.equal(batchPlan.sourceEditPolicy.backsideCompletionAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.completeWearableOutputAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.sourceVisibleFragmentMaskRequired, true);
  assert.equal(batchPlan.sourceEditPolicy.referenceOnlyPromptingAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.emptyWearableObjectOutputAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.hiddenBacksideStructureAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.pixelAdditionAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.productReadyGarmentCompletionAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.openingBacksideInferenceAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.segmentationOnlyNotGeneration, true);
  assert.equal(batchPlan.sourceEditPolicy.sourceClothingPixelsOnly, true);
  assert.equal(batchPlan.sourceEditPolicy.hiddenPixelInpaintingAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.generatedClothingPixelsAllowed, false);
  assert.equal(batchPlan.sourceEditPolicy.sameCoordinateCopyOnly, true);
  assert.equal(batchPlan.sourceEditPolicy.sameCoordinateAlphaSegmentationRequired, true);
  assert.equal(promptPack.version, '2026-07-05-direct-img2img-source-extraction.8');
  assert.doesNotMatch(promptPack.directImageEditPromptTemplate, /Image 2|geometry reference|template reference/iu);
  assert.doesNotMatch(promptPack.directImageEditPromptTemplate, /Audit labels|item style|palette|material/iu);
  assert.doesNotMatch(promptPack.positivePromptTemplate, /Image 2|geometry reference|template reference/iu);
  assert.doesNotMatch(promptPack.positivePromptTemplate, /Audit labels|item style|palette|material/iu);
  assert.match(promptPack.positivePromptTemplate, /去除人物主体，只保留当前源图里已经可见/u);
  assert.match(batchPlan.negativePrompt, /\bbody\b/u);
  assert.equal(Object.keys(batchPlan.outputPaths).length, REQUIRED_POSES.length);
  assert.equal(Object.keys(batchPlan.sourceImagePaths).length, REQUIRED_POSES.length);
  assert.equal(Object.keys(batchPlan.inputImages).length, REQUIRED_POSES.length);
  assert.equal(Object.keys(batchPlan.positivePrompts).length, REQUIRED_POSES.length);
  assert.equal(batchPlan.seeds.idle, SAMPLE_BATCH_INPUT.seedBase);
  assert.equal(batchPlan.seeds.thinking, SAMPLE_BATCH_INPUT.seedBase + 3);

  for (const pose of REQUIRED_POSES) {
    assert.equal(
      batchPlan.outputPaths[pose],
      `apps/web/public/live2d/study-companion/layers-imagegen/top/sailor-collar-navy/base/q-companion-${pose}.png`,
    );
    assert.equal(
      batchPlan.sourceImagePaths[pose],
      `apps/web/public/live2d/study-companion/outfits/school-q/q-companion-${pose}.png`,
    );
    assert.deepEqual(batchPlan.inputImages[pose][0], {
      id: 'full-outfit-source',
      inputRole: 'source-image-edit-input',
      path: `apps/web/public/live2d/study-companion/outfits/school-q/q-companion-${pose}.png`,
      usage:
        'single direct image-to-image edit target, not a reference image; remove the character/person subject and non-target pixels while preserving clothing pixels already visible in Image 1 unchanged at the same coordinates',
    });
    assert.equal(batchPlan.inputImages[pose].length, 1);
    assert.match(batchPlan.positivePrompts[pose], /Slot: top\./u);
    assert.match(batchPlan.positivePrompts[pose], new RegExp(`Pose: ${pose}\\.`, 'u'));
    assert.match(
      batchPlan.positivePrompts[pose],
      new RegExp(`Image 1 edit target path: apps/web/public/live2d/study-companion/outfits/school-q/q-companion-${pose}\\.png`, 'u'),
    );
    assert.match(batchPlan.positivePrompts[pose], /Use Image 1 as the direct image-to-image source edit target/u);
    assert.equal(batchPlan.positivePrompts[pose].length < MAX_SOURCE_EDIT_PROMPT_LENGTH, true);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /loose reference/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Image 2|geometry reference|template reference/iu);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Audit labels|item style|palette|material/iu);
    assert.match(
      batchPlan.positivePrompts[pose],
      /Confirmed direct image-to-image edit \/ source-pixel extraction task/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Single input contract: Image 1 is the edit target, not a reference image/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /Exact task: remove the character\/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Direct image-to-image edit only/u);
    assert.match(batchPlan.positivePrompts[pose], /remove the character\/person subject/u);
    assert.match(batchPlan.positivePrompts[pose], /keep only clothing pixels already visible in Image 1/u);
    assert.match(batchPlan.positivePrompts[pose], /change nothing else/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else/u,
    );
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /already-visible target wardrobe pixels/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /target garment pixels/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Operation type: source-image subject removal only/u);
    assert.match(batchPlan.positivePrompts[pose], /Mask-only edit protocol/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /This is source-image segmentation with an alpha matte, not garment generation, cleanup, or completion/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /The visible clothing pixels in Image 1 are not a generation target; they are the only pixels copied forward/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Allowed operation: alpha-mask deletion only/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Execution must be source image edit with a delete-to-transparent mask/u);
    assert.match(batchPlan.positivePrompts[pose], /direct image-to-image editing with delete-to-transparent alpha masking/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /not image-to-image/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /remove the character\/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Every unavailable, occluded, or removed-subject area must be transparent alpha/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /all occluded or unavailable areas must stay transparent/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Output only the source-visible slot pixel cutout from Image 1 for the current pose/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Every non-transparent output pixel must be sampled from the same coordinate of Image 1/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Visible front pixels do not authorize rear collar rims/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Sparse, holey source-visible fragments are correct; do not make a complete or product-ready garment/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Do not erase the person and then infer missing cloth/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /holes left by face, hair, neck, hands, arms, torso, legs, or other slots must stay transparent/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Keep only clothing pixels already visible in Image 1 at the same coordinate/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /covered, hidden, or ambiguous clothing must not appear in the output/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If any opening would need a hidden back rim, rear cuff, inner tube, collar interior, or backside pixel, leave transparent alpha or reject/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Every removed body\/person\/non-target area must become transparent alpha, not filled with garment backside, collar backs, sleeve interiors, or guessed fabric/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If a pixel cannot be copied exactly from Image 1, make it transparent or reject/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /do not recolor source pixels/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Create an isolated|Prepare an isolated|Generate only/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Material:/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Palette authority:/u);
    assert.doesNotMatch(
      batchPlan.positivePrompts[pose],
      /style sample|loose reference|regenerate/iu,
    );
    assert.match(batchPlan.hashInputs.positivePromptHashes[pose], /^sha256:[a-f0-9]{64}$/u);
    assert.match(batchPlan.hashInputs.outputPathHashes[pose], /^sha256:[a-f0-9]{64}$/u);
  }

  assert.match(batchPlan.negativePrompt, /non-source pixels/u);
  assert.match(batchPlan.negativePrompt, /filled transparent gaps/u);
  assert.match(batchPlan.negativePrompt, /changed source pixels/u);
  assert.match(batchPlan.negativePrompt, /no text-to-image fallback/u);
  assert.match(batchPlan.negativePrompt, /no source-free generation/u);
  assert.match(batchPlan.negativePrompt, /no source pixel mismatch/u);
  assert.match(batchPlan.negativePrompt, /checkerboard preview/u);
  assert.match(batchPlan.negativePrompt, /hidden back collar/u);
  assert.match(batchPlan.negativePrompt, /rear sleeve cuff/u);
  assert.match(batchPlan.negativePrompt, /sleeve tube interior/u);
  assert.match(batchPlan.negativePrompt, /inside collar wall/u);
  assert.match(batchPlan.negativePrompt, /reverse-side fabric/u);
  assert.match(batchPlan.negativePrompt, /complete empty wearable clothing/u);
  assert.match(batchPlan.negativePrompt, /standalone clothing/u);
  assert.match(batchPlan.negativePrompt, /symmetrical product garment/u);
  assert.match(batchPlan.negativePrompt, /filled neck hole/u);
  assert.match(batchPlan.negativePrompt, /filled sleeve opening/u);
  assert.match(batchPlan.negativePrompt, /empty wearable object/u);
  assert.match(batchPlan.negativePrompt, /hidden garment reconstruction/u);
  assert.match(batchPlan.negativePrompt, /reference-only prompting/u);
  assert.match(batchPlan.negativePrompt, /rear collar rim/u);
  assert.match(batchPlan.negativePrompt, /back neckline/u);
  assert.match(batchPlan.negativePrompt, /back sleeve opening/u);
  assert.match(batchPlan.negativePrompt, /non-source pixel addition/u);
  assert.match(batchPlan.negativePrompt, /product-ready empty garment/u);
  assert.match(batchPlan.negativePrompt, /garment backside/u);
  assert.doesNotMatch(
    batchPlan.negativePrompt,
    /style sample|loose reference|regenerated clothing|generated replacement clothing/iu,
  );
  assert.match(batchPlan.hashInputs.negativePromptHash, /^sha256:[a-f0-9]{64}$/u);
  assert.match(batchPlan.batchConfigHash, /^sha256:[a-f0-9]{64}$/u);
});

test('keeps slot guidance extraction-only instead of backside generation cues', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const slotGuidanceText = Object.values(promptPack.slots)
    .flatMap((slotDefinition) => slotDefinition.promptFocus ?? [])
    .join('\n');

  assert.match(slotGuidanceText, /preserve only source-visible/u);
  assert.doesNotMatch(slotGuidanceText, /back garment panel behind torso/u);
  assert.doesNotMatch(slotGuidanceText, /rear cape, hood, or ribbon perspective/u);
  assert.doesNotMatch(slotGuidanceText, /torso perspective and fabric details/u);
});

test('rejects slot values that do not exist in the prompt pack', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack,
        ...SAMPLE_BATCH_INPUT,
        slot: 'missingSlot',
      }),
    /slot must exist/u,
  );
});

test('rejects part roles that do not belong to the selected slot', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack,
        ...SAMPLE_BATCH_INPUT,
        partRole: 'collar',
      }),
    /partRole must belong/u,
  );
});

test('rejects malicious item path fragments without leaking the token', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const maliciousToken = 'secret-token';

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack,
        ...SAMPLE_BATCH_INPUT,
        item: `..%2F${maliciousToken}`,
      }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /item must be a safe path segment/u);
      assert.equal(error.message.includes(maliciousToken), false);
      assert.equal(error.message.includes('..%2F'), false);

      return true;
    },
  );
});

test('rejects malicious source outfit path fragments without leaking the token', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const maliciousToken = 'secret-source-token';

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack,
        ...SAMPLE_BATCH_INPUT,
        sourceOutfit: `..%2F${maliciousToken}`,
      }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /sourceOutfit must be a safe path segment/u);
      assert.equal(error.message.includes(maliciousToken), false);
      assert.equal(error.message.includes('..%2F'), false);

      return true;
    },
  );
});

test('rejects prompt packs whose output path resolves to production', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack: {
          ...promptPack,
          outputPathPattern:
            'apps/web/public/live2d/study-companion/layers-production/{slot}/{item}/{partRole}/q-companion-{pose}.png',
        },
        ...SAMPLE_BATCH_INPUT,
      }),
    /layers-imagegen/u,
  );
});

test('rejects prompt packs whose source image path resolves to a wardrobe layer', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();

  assert.throws(
    () =>
      createCompanionImagegenBatchPlan({
        promptPack: {
          ...promptPack,
          sourceImagePathPattern:
            'apps/web/public/live2d/study-companion/layers-imagegen/{sourceOutfit}/q-companion-{pose}.png',
        },
        ...SAMPLE_BATCH_INPUT,
      }),
    /full-outfit source images/u,
  );
});

test('prints parseable JSON from the CLI', async () => {
  const { stdout } = await execFileAsync('node', [
    fileURLToPath(SCRIPT_PATH),
    '--source-outfit',
    SAMPLE_BATCH_INPUT.sourceOutfit,
    '--slot',
    SAMPLE_BATCH_INPUT.slot,
    '--item',
    SAMPLE_BATCH_INPUT.item,
    '--part-role',
    SAMPLE_BATCH_INPUT.partRole,
    '--item-style',
    SAMPLE_BATCH_INPUT.itemStyle,
    '--palette',
    SAMPLE_BATCH_INPUT.palette,
    '--material',
    SAMPLE_BATCH_INPUT.material,
    '--template-reference',
    SAMPLE_BATCH_INPUT.templateReference,
    '--batch-id',
    SAMPLE_BATCH_INPUT.batchId,
  ]);
  const batchPlan = JSON.parse(stdout);

  assert.equal(batchPlan.batchId, SAMPLE_BATCH_INPUT.batchId);
  assert.equal(batchPlan.sourceOutfit, SAMPLE_BATCH_INPUT.sourceOutfit);
  assert.deepEqual(batchPlan.poses, REQUIRED_POSES);
  assert.equal(
    batchPlan.sourceImagePaths.idle,
    'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
  );
  assert.equal(batchPlan.outputPaths.idle.endsWith('/q-companion-idle.png'), true);
});
