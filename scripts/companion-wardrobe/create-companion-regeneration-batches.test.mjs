import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { loadCompanionImagegenPromptPack } from './create-companion-imagegen-batch.mjs';
import {
  createCompanionRegenerationBatchPlans,
  createDefaultBatchDate,
  writeCompanionRegenerationBatchPlans,
} from './create-companion-regeneration-batches.mjs';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

test('formats default batch date from the current generator date', () => {
  assert.equal(createDefaultBatchDate(new Date('2026-07-04T15:30:45.000Z')), '2026-07-04');
});

test('creates draft regeneration batch plans from failed fit queue items', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const queueDocument = createQueueFixture();
  const manifest = createManifestFixture();

  const result = createCompanionRegenerationBatchPlans({
    queueDocument,
    manifest,
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
    seedBaseStart: 9000,
  });

  assert.equal(result.totalBatchCount, 1);
  assert.equal(result.batches.length, 1);
  assert.equal(result.batches[0].batchId, '2026-07-03-top-rabbit-sleepwear-regenerate-v001');
  assert.equal(result.batches[0].sourceOutfit, 'rabbit-sleepwear');
  assert.equal(
    result.batches[0].sourceImagePaths.thinking,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
  );
  assert.equal(result.batches[0].inputImages.thinking[0].inputRole, 'source-image-edit-input');
  assert.equal(result.batches[0].sourceQueueState, 'rejected-regenerate');
  assert.equal(result.batches[0].sourceQueuePath, 'docs/superpowers/audits/companion-dressup-regeneration-queue.json');
  assert.equal(result.batches[0].reviewPolicy.sourceMode, 'draft');
  assert.equal(result.batches[0].reviewPolicy.approvalStatus, 'draft');
  assert.equal(result.batches[0].reviewPolicy.approvedForMixAndMatch, false);
  assert.equal(result.batches[0].reviewPolicy.visibleInWardrobe, false);
  assert.equal(result.batches[0].reviewPolicy.renderPlanEnabled, false);
  assert.deepEqual(result.batches[0].poses, REQUIRED_POSES);
  assert.deepEqual(result.batches[0].outputHardSpec, {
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
  });
  assert.deepEqual(result.batches[0].verificationContract.poses.thinking.requiredTemplateAnchors, [
    'neck',
    'shoulderLeft',
    'shoulderRight',
    'waist',
  ]);
  assert.deepEqual(result.batches[0].verificationContract.template, {
    id: 'study-companion-v2',
    version: '2026-07-03',
    reference: 'study-companion-v2/2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    templateId: 'study-companion-v2',
    templateVersion: '2026-07-03',
    baseArtVersion: 'study-companion-v2-base-2026-07-03',
    referenceHash: `sha256:${createHash('sha256').update('study-companion-v2/2026-07-03').digest('hex')}`,
    baseArtHash: `sha256:${createHash('sha256').update('study-companion-v2-base-2026-07-03').digest('hex')}`,
    styleGuideVersion: 'companion-dressup-imagegen-spec-2026-07-03',
  });
  assert.equal(result.batches[0].verificationContract.slotMaskContract.slot, 'top');
  assert.equal(result.batches[0].verificationContract.slotMaskContract.fitMaskId, 'top-fit');
  assert.match(result.batches[0].verificationContract.slotMaskContract.maskHashesByPose.thinking.fitMask, /^sha256:[a-f0-9]{64}$/u);
  assert.match(result.batches[0].verificationContract.slotMaskContract.templateAnchorsHashByPose.thinking, /^sha256:[a-f0-9]{64}$/u);
  assert.equal(result.batches[0].verificationContract.poses.thinking.fitMaskId, 'top-fit');
  assert.equal(result.batches[0].verificationContract.poses.thinking.fitMaskSource, 'derived-slot-contract');
  assert.equal(result.batches[0].verificationContract.poses.thinking.legacyManifestMaskId, 'body-front');
  assert.match(result.batches[0].verificationContract.poses.thinking.fitMaskHash, /^sha256:[a-f0-9]{64}$/u);
  assert.match(result.batches[0].verificationContract.poses.thinking.forbiddenMaskHash, /^sha256:[a-f0-9]{64}$/u);
  assert.match(result.batches[0].verificationContract.poses.thinking.allowedBBoxHash, /^sha256:[a-f0-9]{64}$/u);
  assert.match(result.batches[0].hashInputs.verificationContractHash, /^sha256:[a-f0-9]{64}$/u);
  assert.deepEqual(result.batches[0].verificationContract.poses.thinking.actionTemplateAnchors, {
    handLeft: { x: 332, y: 612 },
    handRight: { x: 690, y: 615 },
  });
  assert.match(result.batches[0].verificationContract.poses.thinking.actionTemplateAnchorsHash, /^sha256:[a-f0-9]{64}$/u);
  assert.deepEqual(result.batches[0].verificationContract.poses.thinking.forbiddenMaskIds, [
    'head',
    'handLeft',
    'handRight',
    'kneeLeft',
    'kneeRight',
  ]);
  assert.equal(result.batches[0].verificationContract.poses.thinking.allowedBBox.minimumY < 370, true);
  assert.equal(result.batches[0].modelConfig.mode, 'pending-user-authorized-generator');
  assert.match(result.batches[0].modelConfigHash, /^sha256:[a-f0-9]{64}$/u);
  assert.equal(result.batches[0].generationAction, 'direct-visible-garment-extraction-from-full-outfit-source');
  assert.equal(result.batches[0].regeneration.retryAction, 'direct-visible-garment-extraction-from-full-outfit-source');
  assert.equal(
    result.batches[0].regeneration.previousRejectedAction,
    'regenerate-with-forbidden-skin-negative-prompt-and-mask-reference',
  );
  assert.equal('sourceRetryAction' in result.batches[0].regeneration, false);
  assert.equal(result.generatorModeStatus.retryEscalation.status, 'needs-authorized-native-transparent-generator');
  assert.equal(result.generatorModeStatus.retryEscalation.blocksBuiltInRetries, true);
  assert.equal(result.generatorModeStatus.retryEscalation.escalatedFamilies[0].failedProbeCount, 3);
  assert.equal(result.generationLock.locked, true);
  assert.equal(result.generationLock.requiredAuthorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
  assert.deepEqual(result.generationLock.blockedActions, ['built-in-image-gen-retry', 'production-copy', 'manifest-approval']);
  assert.equal(result.batches[0].generationLock.locked, true);
  assert.equal(result.batches[0].regeneration.generationLock.locked, true);
  assert.match(result.batches[0].negativePrompt, /no shorts/u);
  assert.match(result.batches[0].negativePrompt, /no shoes/u);
  assert.deepEqual(result.batches[0].regeneration.previousErrorCodes, [
    'bbox-outside-pose-fit',
    'forbidden-skin-pixels',
  ]);
  assert.equal(result.batches[0].regeneration.mustRemainDraft, true);
  assert.equal(result.batches[0].regeneration.generatorModeStatus.builtInImageGen, 'blocked-by-generator-output-spec');
  assert.equal(
    result.batches[0].regeneration.generatorModeStatus.requiredUserAuthorizationForNextGeneratorPath,
    'explicit native source-image edit authorization is required before using source-pixel extraction outside the built-in tool path.',
  );
  assert.deepEqual(result.batches[0].regeneration.poseRetryNotes.thinking, [
    'If source-visible target pixels fall outside the current slot bounds for this pose, reject as source-image-mismatch; do not tighten, shift, crop, resize, repaint, or CSS-repair the silhouette.',
    'Do not include skin, hands, fingers, face, neck, legs, or body-color pixels; leave those regions transparent.',
  ]);
  assert.equal(result.batches[0].inputImages.thinking.length, 1);
  assert.equal(result.batches[0].positivePrompts.thinking.length < 4600, true);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Extraction correction:/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Previous verifier or visual errors/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Photoshop visual findings/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Image 2|geometry reference|template reference/iu);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Audit labels|item style|palette|material/iu);
  assert.match(result.batches[0].positivePrompts.thinking, /Direct source image edit the full-outfit source image/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /image-to-image or inpainting/u);
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Source edit command: remove the character\/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变/u,
  );
  assert.match(result.batches[0].positivePrompts.thinking, /Image 1 is the edit target, not a reference image/u);
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else/u,
  );
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /already-visible target wardrobe pixels/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /target garment pixels/u);
  assert.match(result.batches[0].positivePrompts.thinking, /source-image-mismatch/u);
  assert.match(result.batches[0].positivePrompts.thinking, /produce no image/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /new full-outfit source generation/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /create a new full-outfit source/u);
  assert.match(result.batches[0].positivePrompts.thinking, /do not add or synthesize garment pixels/u);
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Every non-transparent output pixel must be sampled from the same coordinate of Image 1/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /If a pixel cannot be copied exactly from Image 1, make it transparent or reject/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Sparse, holey source-visible fragments are correct; do not make a complete or product-ready garment/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /If any opening would need a hidden back rim, rear cuff, inner tube, collar interior, or backside pixel, leave transparent alpha or reject/u,
  );
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /extract the clothing structure/iu);
  assert.match(result.batches[0].positivePrompts.thinking, /Use Image 1 as the direct image-to-image source edit target/u);
  assert.match(result.batches[0].positivePrompts.thinking, /Mask-only edit protocol/u);
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /The visible clothing pixels in Image 1 are not a generation target; they are the only pixels copied forward/u,
  );
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Do not remove the body first and then inpaint, hallucinate, complete, or synthesize cloth behind it/u,
  );
  assert.match(result.batches[0].positivePrompts.thinking, /Do not draw or infer hidden back collar, back sleeve openings/u);
  assert.match(
    result.batches[0].positivePrompts.thinking,
    /Body-removal openings must stay transparent: never draw hidden back collar, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, reverse-side fabric, or complete empty wearable clothing/u,
  );
  assert.match(result.batches[0].positivePrompts.thinking, /Every unavailable, occluded, or removed-subject area must be transparent alpha/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Use the target pose template only as a geometry check/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Create an isolated|Prepare an isolated|Generate only/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Material:/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /style reference|fixing fit/iu);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /coordinate repair|repair coordinates/iu);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /tighten the silhouette/iu);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Recover the missing/iu);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /Regeneration correction|Retry action|regenerated/u);
  assert.doesNotMatch(result.batches[0].positivePrompts.thinking, /regenerat/iu);
  assert.match(result.batches[0].negativePrompt, /no empty shirt/u);
  assert.match(result.batches[0].negativePrompt, /no back collar/u);
  assert.match(result.batches[0].negativePrompt, /no back sleeve openings/u);
  assert.match(result.batches[0].negativePrompt, /no rear collar rim/u);
  assert.match(result.batches[0].negativePrompt, /no inner cuff ellipse/u);
  assert.match(result.batches[0].negativePrompt, /no sleeve tube interior/u);
  assert.match(result.batches[0].negativePrompt, /no inpainted collar interior/u);
  assert.match(result.batches[0].negativePrompt, /no hallucinated cloth behind body/u);
  assert.match(result.batches[0].negativePrompt, /no reverse-side fabric/u);
  assert.match(result.batches[0].negativePrompt, /no invented occluded fabric/u);
  assert.match(result.batches[0].negativePrompt, /no inpainted garment holes/u);
  assert.match(result.batches[0].negativePrompt, /no filled occlusion holes/u);
  assert.match(result.batches[0].negativePrompt, /no complete wearable garment after subject removal/u);
  assert.match(result.batches[0].negativePrompt, /no product-ready empty garment/u);
  assert.match(result.batches[0].negativePrompt, /no empty wearable shirt/u);
  assert.match(result.batches[0].negativePrompt, /no back neckline/u);
  assert.match(result.batches[0].negativePrompt, /no back sleeve opening/u);
  assert.match(result.batches[0].negativePrompt, /no non-source pixel addition/u);
  assert.match(result.batches[0].negativePrompt, /no garment backside/u);
  assert.match(result.batches[0].negativePrompt, /no source pixel mismatch/u);
  assert.equal(
    result.batches[0].promptHashes.positivePrompts.thinking,
    `sha256:${createHash('sha256').update(result.batches[0].positivePrompts.thinking).digest('hex')}`,
  );
  assert.equal(
    result.batches[0].outputPaths.thinking,
    'apps/web/public/live2d/study-companion/layers-imagegen/top/rabbit-sleepwear/base/q-companion-thinking.png',
  );
  assert.equal(
    result.batches[0].referenceImages.thinking[1].path,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
  );
  assert.equal(result.batches[0].referenceImages.thinking[1].required, true);
  assert.equal(result.batches[0].referenceImages.thinking[1].pixelAuthority, true);
  assert.equal(result.batches[0].referenceImages.thinking[1].directImageEditTarget, true);
  assert.equal(result.batches[0].referenceImages.thinking[1].inputRole, 'source-image-edit-input');
  assert.match(result.batches[0].referenceImages.thinking[1].maskPolicy, /mask only character subject pixels/u);
  assert.match(result.batches[0].referenceImages.thinking[1].preservePolicy, /preserve every clothing pixel already visible in Image 1 unchanged/u);
  assert.match(result.batches[0].referenceImages.thinking[1].occlusionPolicy, /occlusion holes must remain transparent/u);
  assert.equal(
    result.batches[0].referenceImages.thinking[2].usage,
    'read-only rejected draft audit reference; do not use it as an edit target, visual source, or garment pixel source',
  );
  assert.match(result.batches[0].hashInputs.referenceImagesHash, /^sha256:[a-f0-9]{64}$/u);
});

test('rejects queue items missing from the manifest', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();

  assert.throws(
    () =>
      createCompanionRegenerationBatchPlans({
        queueDocument: createQueueFixture({ itemId: 'missing-item' }),
        manifest: createManifestFixture(),
        promptPack,
        batchDate: '2026-07-03',
        templateReference: 'study-companion-v2/2026-07-03',
        sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
      }),
    /retry item must exist in manifest/u,
  );
});

test('keeps generation locked until native source-image edit mode is present', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const manifest = createManifestFixture();
  const lockedResult = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture(),
    manifest,
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const genericFallbackResult = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({ authorizedGeneratorMode: 'cli-or-api-fallback' }),
    manifest,
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const textToImageResult = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({ authorizedGeneratorMode: 'text-to-image' }),
    manifest,
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const authorizedResult = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({ authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction' }),
    manifest,
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const authorizedOverrideResult = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture(),
    manifest,
    promptPack,
    authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });

  assert.equal(lockedResult.generationLock.locked, true);
  assert.equal(genericFallbackResult.generationLock.locked, true);
  assert.equal(textToImageResult.generationLock.locked, true);
  assert.deepEqual(genericFallbackResult.generationLock.blockedActions, ['built-in-image-gen-retry', 'production-copy', 'manifest-approval']);
  assert.deepEqual(textToImageResult.generationLock.blockedActions, ['built-in-image-gen-retry', 'production-copy', 'manifest-approval']);
  assert.equal(authorizedResult.generationLock.locked, false);
  assert.equal(authorizedResult.generationLock.authorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
  assert.deepEqual(authorizedResult.generationLock.blockedActions, []);
  assert.equal(authorizedOverrideResult.generationLock.locked, false);
  assert.equal(authorizedOverrideResult.generationLock.authorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
});

test('keeps retro gym prompt colors tied to the full outfit source pixels', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({
      itemId: 'retro-gym-sport',
      rejectionReasons: [
        'idle:garment-proportion mismatch: do not promote this top without regenerating all four pose-specific layers from exact body references.',
        'idle:garment-proportion mismatch: hem and shoulder fit are only usable as style reference; do not promote this top.',
        'idle:photoshop transform uses clamped scale; this is coordinate repair evidence, not a production-fit layer.',
        'all:source layer is extracted from a full outfit and requires coordinate repair; extract native slot-only layers from exact pose base references.',
      ],
    }),
    manifest: createManifestFixture({ itemId: 'retro-gym-sport' }),
    promptPack,
    batchDate: '2026-07-04',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const idlePrompt = result.batches[0].positivePrompts.idle;

  assert.doesNotMatch(idlePrompt, /source-visible dark navy collar, sleeve cuffs, raglan seam lines, and garment shading/u);
  assert.doesNotMatch(idlePrompt, /red crew neck, red sleeve cuffs, and red hem trim/u);
  assert.doesNotMatch(idlePrompt, /white short-sleeve gym shirt with red collar/u);
  assert.doesNotMatch(idlePrompt, /coordinate repair|repair coordinates/iu);
  assert.doesNotMatch(idlePrompt, /Regenerate the current pose from the template/u);
  assert.doesNotMatch(idlePrompt, /Regeneration correction|Retry action|regenerated/u);
  assert.doesNotMatch(idlePrompt, /regenerat/iu);
  assert.doesNotMatch(idlePrompt, /style reference/iu);
  assert.doesNotMatch(idlePrompt, /body references/u);
  assert.doesNotMatch(idlePrompt, /pose base references/u);
  assert.match(idlePrompt, /Direct visible garment extraction from/u);
  assert.doesNotMatch(idlePrompt, /full-outfit source image remains the color and pixel authority/u);
});

test('turns body-action and proportion retry notes into source mismatch rejection guidance', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({
      errorCodes: ['body-action-fit-failed', 'garment-proportion-mismatch'],
      errorsByPose: {
        idle: ['body-action-fit-failed', 'garment-proportion-mismatch'],
      },
    }),
    manifest: createManifestFixture(),
    promptPack,
    batchDate: '2026-07-04',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const idlePrompt = result.batches[0].positivePrompts.idle;

  assert.match(idlePrompt, /source-image-mismatch/u);
  assert.doesNotMatch(idlePrompt, /Match this pose action exactly/u);
  assert.doesNotMatch(idlePrompt, /Correct the garment proportions/u);
  assert.doesNotMatch(idlePrompt, /reusing a static front-facing garment/u);
  assert.doesNotMatch(idlePrompt, /bulky sleeves|adult catalog proportions|loose silhouettes/u);
});

test('records source map pose geometry failures as source-image mismatch blockers', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture(),
    manifest: createManifestFixture(),
    promptPack,
    sourceMapDocument: createSourceMapFixture({
      itemId: 'rabbit-sleepwear',
      slot: 'top',
      sourceOutfitId: 'rabbit-sleepwear',
      poseStatuses: {
        idle: 'pass',
        correct: 'fail',
        cheer: 'pass',
        thinking: 'fail',
      },
    }),
    batchDate: '2026-07-04',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });

  assert.equal(result.batches[0].regeneration.sourcePoseGeometryGate.status, 'fail');
  assert.deepEqual(result.batches[0].regeneration.sourcePoseGeometryGate.blockedPoses, [
    'correct',
    'thinking',
  ]);
  assert.equal(result.batches[0].regeneration.sourcePoseGeometryGate.sourceOutfitId, 'rabbit-sleepwear');
  assert.match(
    result.batches[0].regeneration.sourcePoseGeometryGate.retryNotes.correct,
    /source-image-mismatch/u,
  );
  assert.equal(
    result.batches[0].regeneration.sourcePoseGeometryGate.poses.correct.reason,
    'full-outfit-alpha-bbox-does-not-match-base-pose',
  );
});

test('uses source map full outfit ids before item-id fallback source directories', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({ itemId: 'pink-sailor' }),
    manifest: createManifestFixture({ itemId: 'pink-sailor' }),
    promptPack,
    sourceMapDocument: createSourceMapFixture({
      itemId: 'pink-sailor',
      slot: 'top',
      sourceOutfitId: 'street-sailor-pink',
      poseStatuses: {
        idle: 'pass',
        correct: 'fail',
        cheer: 'pass',
        thinking: 'fail',
      },
    }),
    batchDate: '2026-07-04',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });

  assert.equal(result.batches[0].sourceOutfit, 'street-sailor-pink');
  assert.equal(
    result.batches[0].sourceImagePaths.correct,
    'apps/web/public/live2d/study-companion/outfits/street-sailor-pink/q-companion-correct.png',
  );
  assert.equal(result.batches[0].regeneration.sourcePoseGeometryGate.sourceOutfitId, 'street-sailor-pink');
  assert.deepEqual(result.batches[0].regeneration.sourcePoseGeometryGate.blockedPoses, [
    'correct',
    'thinking',
  ]);
});

test('uses mapped full outfit source directory for batch image-edit targets', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture({ itemId: 'retro-garden' }),
    manifest: createManifestFixture({ itemId: 'retro-garden' }),
    promptPack,
    batchDate: '2026-07-04',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
  });
  const cheerReferenceImages = result.batches[0].referenceImages.cheer;
  const fullOutfitReference = cheerReferenceImages.find((referenceImage) =>
    referenceImage.role === 'full-outfit-visible-garment-extraction-target'
  );

  assert.equal(
    result.batches[0].sourceImagePaths.cheer,
    'apps/web/public/live2d/study-companion/outfits/retro-garden-dress/q-companion-cheer.png',
  );
  assert.equal(
    result.batches[0].inputImages.cheer[0].path,
    'apps/web/public/live2d/study-companion/outfits/retro-garden-dress/q-companion-cheer.png',
  );
  assert.equal(
    fullOutfitReference.path,
    'apps/web/public/live2d/study-companion/outfits/retro-garden-dress/q-companion-cheer.png',
  );
  assert.equal(fullOutfitReference.required, true);
  assert.equal(fullOutfitReference.directImageEditTarget, true);
  assert.equal(fullOutfitReference.pixelAuthority, true);
});

test('writes per-batch files and a parseable summary file', async () => {
  const promptPack = await loadCompanionImagegenPromptPack();
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-regeneration-batches-'));
  const outputDirectory = path.join(temporaryDirectory, 'batches');
  const summaryPath = path.join(temporaryDirectory, 'summary.json');
  const staleBatchPath = path.join(outputDirectory, '2026-07-02-stale-regenerate-v001.json');
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(staleBatchPath, '{}\n', 'utf8');
  const result = createCompanionRegenerationBatchPlans({
    queueDocument: createQueueFixture(),
    manifest: createManifestFixture(),
    promptPack,
    batchDate: '2026-07-03',
    templateReference: 'study-companion-v2/2026-07-03',
    sourceQueuePath: 'docs/superpowers/audits/companion-dressup-regeneration-queue.json',
    seedBaseStart: 9100,
  });

  const writeResult = await writeCompanionRegenerationBatchPlans({
    result,
    outputDirectory,
    summaryPath,
  });

  assert.equal(writeResult.batchFiles.length, 1);
  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.totalBatchCount, 1);
  assert.equal(summary.generationLock.locked, true);
  assert.equal(summary.batches[0].generationLock.locked, true);
  assert.equal(summary.batches[0].retryAction, 'direct-visible-garment-extraction-from-full-outfit-source');
  assert.equal(summary.batches[0].generationAction, 'direct-visible-garment-extraction-from-full-outfit-source');
  assert.equal(summary.batches[0].previousRejectedAction, 'regenerate-with-forbidden-skin-negative-prompt-and-mask-reference');
  assert.equal('sourceRetryAction' in summary.batches[0], false);
  assert.equal(summary.batches[0].sourceOutfit, 'rabbit-sleepwear');
  assert.equal(
    summary.batches[0].sourceImagePaths.thinking,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
  );
  assert.equal(summary.batches[0].inputImages.thinking[0].inputRole, 'source-image-edit-input');
  assert.equal(
    summary.batches[0].inputImages.thinking[0].path,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
  );
  assert.equal(summary.batches[0].referenceImages.thinking[1].directImageEditTarget, true);
  assert.equal(JSON.parse(await readFile(writeResult.batchFiles[0], 'utf8')).batchId, result.batches[0].batchId);
  assert.deepEqual(await readdir(outputDirectory), [path.basename(writeResult.batchFiles[0])]);
});

function createQueueFixture(overrides = {}) {
  const errorCodes = overrides.errorCodes ?? ['bbox-outside-pose-fit', 'forbidden-skin-pixels'];

  return {
    authorizedGeneratorMode: overrides.authorizedGeneratorMode,
    generatorModeStatus: {
      builtInImageGen: 'blocked-by-generator-output-spec',
      blockerReason: 'non-1024 output',
      requiredUserAuthorizationForNextGeneratorPath: 'explicit native source-image edit authorization is required',
      probes: [
        {
          file: 'docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-fit.json',
          status: 'fail',
          checkedPoseCount: 1,
          errorCodes: ['canvas-size-mismatch'],
        },
        {
          file: 'docs/superpowers/audits/2026-07-03-top-golden-placeholder-v002-fit.json',
          status: 'fail',
          checkedPoseCount: 1,
          errorCodes: ['canvas-size-mismatch'],
        },
        {
          file: 'docs/superpowers/audits/2026-07-03-top-golden-placeholder-v003-fit.json',
          status: 'fail',
          checkedPoseCount: 1,
          errorCodes: ['canvas-size-mismatch', 'missing-alpha-channel'],
        },
      ],
    },
    retryItems: [
      {
        slot: 'top',
        itemId: overrides.itemId ?? 'rabbit-sleepwear',
        sourceFitFile: 'docs/superpowers/audits/fit-top-rabbit-sleepwear.json',
        errorCodes,
        errorsByPose: overrides.errorsByPose ?? {
          idle: ['forbidden-skin-pixels'],
          correct: ['forbidden-skin-pixels'],
          cheer: ['forbidden-skin-pixels'],
          thinking: ['bbox-outside-pose-fit', 'forbidden-skin-pixels'],
        },
        nextState: 'rejected-regenerate',
        retryAction: 'regenerate-with-forbidden-skin-negative-prompt-and-mask-reference',
        rejectionReasons: overrides.rejectionReasons ?? [],
      },
    ],
  };
}

function createManifestFixture({ itemId = 'rabbit-sleepwear' } = {}) {
  return {
    templateAnchors: {
      idle: createPoseAnchorsFixture(),
      correct: createPoseAnchorsFixture(),
      cheer: createPoseAnchorsFixture(),
      thinking: createPoseAnchorsFixture(),
    },
    items: [
      {
        id: itemId,
        slot: 'top',
        label: itemId === 'retro-gym-sport' ? '复古运动服' : '兔耳睡衣',
        parts: [{
          id: 'top',
          maskId: 'body-front',
          seamIds: ['neckline', 'waist'],
        }],
      },
    ],
  };
}

function createSourceMapFixture({
  itemId,
  poseStatuses,
  slot,
  sourceOutfitId,
}) {
  return {
    items: [
      {
        itemId,
        slot,
        sourceOutfitId,
        poses: REQUIRED_POSES.map((pose) => ({
          pose,
          poseGeometryCompatibility: {
            pose,
            status: poseStatuses[pose],
            tolerancePx: 96,
            maximumAbsoluteDelta: poseStatuses[pose] === 'fail' ? 140 : 12,
            reason: poseStatuses[pose] === 'fail'
              ? 'full-outfit-alpha-bbox-does-not-match-base-pose'
              : null,
          },
        })),
      },
    ],
  };
}

function createPoseAnchorsFixture() {
  return {
    head: { x: 512, y: 206 },
    neck: { x: 512, y: 370 },
    shoulderLeft: { x: 430, y: 404 },
    shoulderRight: { x: 590, y: 404 },
    waist: { x: 512, y: 585 },
    hip: { x: 512, y: 665 },
    handLeft: { x: 332, y: 612 },
    handRight: { x: 690, y: 615 },
    kneeLeft: { x: 455, y: 792 },
    kneeRight: { x: 568, y: 792 },
    ankleLeft: { x: 430, y: 920 },
    ankleRight: { x: 590, y: 920 },
    footLeft: { x: 425, y: 970 },
    footRight: { x: 595, y: 970 },
  };
}
