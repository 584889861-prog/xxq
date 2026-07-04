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
    directImageEditOnly: true,
    confirmedSourceImageRequired: true,
    editTarget: 'confirmed-full-character-source-image',
    operationScope: 'alpha-mask-subject-removal-only',
    sourcePixelPreserving: true,
    pixelAuthority: 'full-outfit-source-image',
    preservedRgbMustMatchSource: true,
    visiblePixelsMustBeUnchanged: true,
    maskOnlySubjectRemoval: true,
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
  });
  assert.equal(typeof batchPlan.negativePrompt, 'string');
  assert.equal(batchPlan.sourceEditPolicy.confirmedSourceImageRequired, true);
  assert.equal(batchPlan.sourceEditPolicy.editTarget, 'confirmed-full-character-source-image');
  assert.equal(batchPlan.sourceEditPolicy.sourcePixelPreserving, true);
  assert.equal(batchPlan.sourceEditPolicy.regenerateClothingStructureAllowed, false);
  assert.equal(promptPack.version, '2026-07-05-source-image-edit-target.1');
  assert.ok(batchPlan.negativePrompt.includes('no body'));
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
        'edit target and pixel authority; remove non-target character pixels while preserving visible target wardrobe pixels unchanged',
    });
    assert.deepEqual(batchPlan.inputImages[pose][1], {
      id: 'same-character-template-reference',
      inputRole: 'geometry-reference-only',
      reference: SAMPLE_BATCH_INPUT.templateReference,
      usage: 'geometry check only; not a garment pixel source and not a redraw target',
    });
    assert.match(batchPlan.positivePrompts[pose], /Slot: top\./u);
    assert.match(batchPlan.positivePrompts[pose], new RegExp(`Pose: ${pose}\\.`, 'u'));
    assert.match(
      batchPlan.positivePrompts[pose],
      new RegExp(`Image 1 edit target path: apps/web/public/live2d/study-companion/outfits/school-q/q-companion-${pose}\\.png`, 'u'),
    );
    assert.match(batchPlan.positivePrompts[pose], /Use Image 1 as the direct source image edit target/u);
    assert.match(batchPlan.positivePrompts[pose], /Image 1 is not a loose reference/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /Confirmed source-image extraction \/ source image edit \/ source-pixel preserving task/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Operation type: source-image subject removal only/u);
    assert.match(batchPlan.positivePrompts[pose], /Mask-only edit protocol/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /The target garment pixels are not a generation target; they are the only pixels copied forward/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Allowed operation: alpha-mask deletion only/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /Execution must be source image edit with a delete-to-transparent mask/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /image-to-image or inpainting/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /A standalone catalog garment, floating empty shirt, symmetrical product render, or checkerboard preview is a semantic rejection/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /remove the character subject, keep only the visible target wardrobe pixels from the source image, and change nothing else/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Do not remove the body first and then inpaint, hallucinate, complete, or synthesize cloth behind it/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /For neck holes, sleeve holes, armholes, and body-occluded gaps, output transparent alpha, not fabric/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Back neckline, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, and reverse-side fabric are hard semantic failures/u,
    );
    assert.match(batchPlan.positivePrompts[pose], /No newly generated garment pixels are allowed/u);
    assert.match(
      batchPlan.positivePrompts[pose],
      /Do not output a complete wearable garment after removing the character/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /output only a pixel cutout of the currently visible clothing fragments/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Every non-transparent output pixel must be sampled from the same coordinate of Image 1/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If a pixel cannot be copied exactly from Image 1, make it transparent or reject/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Sparse source-coordinate cutout is the desired output/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /transparent holes after body removal are correct/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /Do not make the garment look wearable, complete, symmetrical, product-ready, or anatomically filled/u,
    );
    assert.match(
      batchPlan.positivePrompts[pose],
      /If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image/u,
    );
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Create an isolated|Prepare an isolated|Generate only/u);
    assert.doesNotMatch(batchPlan.positivePrompts[pose], /Material:/u);
    assert.match(batchPlan.hashInputs.positivePromptHashes[pose], /^sha256:[a-f0-9]{64}$/u);
    assert.match(batchPlan.hashInputs.outputPathHashes[pose], /^sha256:[a-f0-9]{64}$/u);
  }

  assert.match(batchPlan.negativePrompt, /no back collar/u);
  assert.match(batchPlan.negativePrompt, /no back sleeve openings/u);
  assert.match(batchPlan.negativePrompt, /no redesigning clothing/u);
  assert.match(batchPlan.negativePrompt, /no regenerated clothing/u);
  assert.match(batchPlan.negativePrompt, /no hidden garment reconstruction/u);
  assert.match(batchPlan.negativePrompt, /no inferred clothing backside/u);
  assert.match(batchPlan.negativePrompt, /no generated replacement clothing/u);
  assert.match(batchPlan.negativePrompt, /no sleeve tube interior/u);
  assert.match(batchPlan.negativePrompt, /no inpainted collar interior/u);
  assert.match(batchPlan.negativePrompt, /no hallucinated cloth behind body/u);
  assert.match(batchPlan.negativePrompt, /no text-to-image fallback/u);
  assert.match(batchPlan.negativePrompt, /no source-free generation/u);
  assert.match(batchPlan.negativePrompt, /no complete wearable garment after subject removal/u);
  assert.match(batchPlan.negativePrompt, /no source pixel mismatch/u);
  assert.match(batchPlan.negativePrompt, /no checkerboard preview/u);
  assert.match(batchPlan.negativePrompt, /no symmetrical product render/u);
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
