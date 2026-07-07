import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as requestPackageModule from './create-companion-regeneration-request-package.mjs';

const { createCompanionRegenerationRequestPackages } = requestPackageModule;

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const REQUIRED_REGENERATE_POSES = ['idle', 'cheer'];
const REQUIRED_EXTRACTION_ROLE = 'required-visible-garment-extraction';
const REQUIRED_AUTHORIZED_GENERATOR_MODE = 'native-image-edit-source-pixel-extraction';
const TEST_BATCH_ID = '2026-07-03-top-school-q-regenerate-v001';
const EXPECTED_DIRECT_SOURCE_EXTRACTION_BATCH_ID = '2026-07-03-top-school-q-direct-source-extraction-v001';
const TEST_SLOT = 'top';
const TEST_ITEM_ID = 'school-q';
const TEST_PART_ROLE = 'base';
const TEST_BATCH_RELATIVE_PATH =
  'docs/superpowers/audits/regeneration-batches/2026-07-03-top-school-q-regenerate-v001.json';
const TEST_SOURCE_REVIEW_RELATIVE_PATH =
  'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json';
const TEST_SOURCE_QUEUE_RELATIVE_PATH =
  'docs/superpowers/audits/companion-dressup-photoshop-regeneration-queue.json';
const TEST_SOURCE_EVIDENCE_RELATIVE_PATH =
  'docs/superpowers/audits/companion-dressup-visual-review-evidence.json';
const LOCKED_BLOCKED_ACTIONS = ['built-in-image-gen-retry', 'production-copy', 'manifest-approval'];
const SOURCE_ONLY_SAFETY_PATTERNS = [
  {
    label: 'single source image only',
    pattern: /Use only Image 1 as the image-to-image edit target/iu,
  },
  {
    label: 'no body reference images',
    pattern: /No body, base, mannequin, pose-template, or geometry reference image may be used/iu,
  },
  {
    label: 'no nude or body image request',
    pattern: /Do not request any nude, undressed, underwear-only, bare-body, or skin-detail body image/iu,
  },
];
const FORBIDDEN_SOURCE_ONLY_EXECUTOR_PATTERNS = [
  /pose-template-base-art/iu,
  /neutral opaque base/iu,
  /\bbodysuit\b/iu,
  /safe-opaque-pose-reference/iu,
  /geometryAuthority":true/iu,
  /Use Image 2/iu,
  /Image 2 geometry/iu,
  /as a geometry reference/iu,
];
const SOURCE_EDIT_HALLUCINATION_TRIGGER_PATTERNS = [
  /infer missing cloth/iu,
  /hidden cloth/iu,
  /hidden fabric/iu,
  /rear collar/iu,
  /rear sleeve/iu,
  /hidden back/iu,
  /sleeve interiors?/iu,
  /sleeve tube/iu,
  /inside collar/iu,
  /reverse-side/iu,
  /hollow clothing/iu,
  /standalone (?:clothing|garment|product)/iu,
  /catalog item/iu,
  /empty wearable/iu,
  /symmetrical product/iu,
  /garment backside/iu,
  /collar backs/iu,
  /back neckline/iu,
  /back sleeve/iu,
  /posterior/iu,
  /filled neck hole/iu,
  /filled sleeve opening/iu,
  /garment generation/iu,
  /garment completion/iu,
  /\bcompletion\b/iu,
  /\bfill(?:ed|s|ing)?\b/iu,
  /close holes/iu,
  /\bsmooth(?:ed|s|ing)?\b/iu,
  /\bpolish(?:ed|es|ing)?\b/iu,
  /\bredraw(?:n|s|ing)?\b/iu,
  /\brepaint(?:ed|s|ing)?\b/iu,
  /\binpaint(?:ed|s|ing)?\b/iu,
  /\bsynthesize/iu,
  /generated pixels/iu,
  /new garment/iu,
  /source-free gap/iu,
  /source-free region/iu,
  /source-free completion/iu,
  /source-free redraw/iu,
  /non-source pixel addition/iu,
  /guessed/iu,
];

test('defaults to current direct source extraction queue inputs', async () => {
  const scriptSource = await readFile(new URL('./create-companion-regeneration-request-package.mjs', import.meta.url), 'utf8');

  assert.match(scriptSource, /companion-dressup-regeneration-batches-summary\.json/u);
  assert.match(scriptSource, /companion-dressup-regeneration-execution-plan\.json/u);
  assert.doesNotMatch(scriptSource, /companion-dressup-photoshop-regeneration-(?:batches-summary|execution-plan)\.json/u);
});

test('locks request packages when the execution plan is locked', async () => {
  const { result, requestPackage } = await createRequestPackageFromFixture();

  assert.equal(result.status, 'locked');
  assert.equal(result.productionCopyAllowed, false);
  assert.equal(result.manifestApprovalAllowed, false);
  assert.equal(result.totalPackageCount, 1);
  assert.equal(result.totalTaskCount, REQUIRED_POSES.length);
  assert.equal(requestPackage.batchId, EXPECTED_DIRECT_SOURCE_EXTRACTION_BATCH_ID);
  assert.equal(requestPackage.productionCopyAllowed, false);
  assert.equal(requestPackage.manifestApprovalAllowed, false);
  assert.equal(
    requestPackage.source.sourceAuditFingerprint,
    createSha256([TEST_BATCH_ID, TEST_BATCH_RELATIVE_PATH, TEST_SOURCE_QUEUE_RELATIVE_PATH].join('\n')),
  );
  assert.doesNotMatch(requestPackage.batchId, /regenerate|regeneration/u);
  assert.ok(requestPackage.tasks.every((task) => task.taskId.startsWith(EXPECTED_DIRECT_SOURCE_EXTRACTION_BATCH_ID)));
  assert.ok(requestPackage.tasks.every((task) => !/regenerate|regeneration/u.test(task.taskId)));
  assert.equal(requestPackage.execution.status, 'locked');
  assert.equal(requestPackage.execution.canRunNow, false);
  assert.equal(requestPackage.execution.requiredAuthorizedGeneratorMode, REQUIRED_AUTHORIZED_GENERATOR_MODE);
  assert.deepEqual(requestPackage.execution.blockedActions, LOCKED_BLOCKED_ACTIONS);
  assert.equal(requestPackage.source.sourceReviewFile, TEST_SOURCE_REVIEW_RELATIVE_PATH);
  assert.equal(requestPackage.source.sourceEvidenceFile, TEST_SOURCE_EVIDENCE_RELATIVE_PATH);
});

test('keeps required native source-image edit mode on ready request packages', async () => {
  const { result, requestPackage } = await createRequestPackageFromFixture({
    generationLocked: false,
    executionPlan: createReadyExecutionPlanFixture({
      authorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    }),
  });

  assert.equal(result.status, 'ready');
  assert.equal(requestPackage.execution.status, 'ready');
  assert.equal(requestPackage.execution.canRunNow, true);
  assert.equal(requestPackage.execution.authorizedGeneratorMode, REQUIRED_AUTHORIZED_GENERATOR_MODE);
  assert.equal(requestPackage.execution.requiredAuthorizedGeneratorMode, REQUIRED_AUTHORIZED_GENERATOR_MODE);
});

test('keeps ready request packages non-runnable when generator mode does not match', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    generationLocked: false,
    executionPlan: createReadyExecutionPlanFixture({
      authorizedGeneratorMode: 'reference-image-fallback',
    }),
  });

  assert.equal(requestPackage.execution.status, 'ready');
  assert.equal(requestPackage.execution.canRunNow, false);
  assert.equal(requestPackage.execution.authorizedGeneratorMode, 'reference-image-fallback');
  assert.equal(requestPackage.execution.requiredAuthorizedGeneratorMode, REQUIRED_AUTHORIZED_GENERATOR_MODE);
});

test('creates all pose tasks as required source-image extraction tasks', async () => {
  const { requestPackage } = await createRequestPackageFromFixture();
  const tasksByPose = indexTasksByPose(requestPackage.tasks);

  assert.deepEqual(requestPackage.tasks.map((task) => task.pose), REQUIRED_POSES);
  assert.equal(tasksByPose.idle.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.equal(tasksByPose.cheer.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.equal(tasksByPose.correct.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.equal(tasksByPose.thinking.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.equal(tasksByPose.idle.shouldWriteDraftOutput, true);
  assert.equal(tasksByPose.cheer.shouldWriteDraftOutput, true);
  assert.equal(tasksByPose.correct.shouldWriteDraftOutput, true);
  assert.equal(tasksByPose.thinking.shouldWriteDraftOutput, true);
});

test('uses only the full-outfit source image as executor-visible input for each pose', async () => {
  const { requestPackage } = await createRequestPackageFromFixture();

  for (const pose of REQUIRED_POSES) {
    const task = requestPackage.tasks.find((candidateTask) => candidateTask.pose === pose);
    assert.ok(task);

    const referenceImagesByRole = Object.fromEntries(
      task.referenceImages.map((referenceImage) => [referenceImage.role, referenceImage]),
    );
    const executorVisibleReferenceRoles = task.referenceImages.map((referenceImage) => referenceImage.role);

    assert.deepEqual(executorVisibleReferenceRoles, ['full-outfit-visible-garment-extraction-target']);
    assert.equal(
      referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.path,
      `apps/web/public/live2d/study-companion/outfits/${TEST_ITEM_ID}/q-companion-${pose}.png`,
    );
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.required, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.geometryAuthority, false);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.textureAuthority, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.pixelAuthority, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.editTarget, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.directImageEditTarget, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.inputRole, 'source-image-edit-input');
    assert.match(
      referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.maskPolicy ?? '',
      /mask only character subject pixels/u,
    );
    assert.match(
      referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.preservePolicy ?? '',
      /preserve every clothing pixel already visible in Image 1 unchanged/u,
    );
    assert.match(
      referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.occlusionPolicy ?? '',
      /occlusion holes must remain transparent/u,
    );
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.mustPreserveVisiblePixels, true);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.rejectIfPoseMismatched, true);
    assert.equal(
      referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.extractionRole,
      'image-edit-visible-garment-only',
    );
    assert.equal(referenceImagesByRole['current-draft-layer-audit-reference'], undefined);
    assert.equal(referenceImagesByRole['photoshop-overlay-rejection-evidence'], undefined);
  }
});

test('requires the source extraction executor to use a single-image edit endpoint', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    generationLocked: false,
    executionPlan: createReadyExecutionPlanFixture({
      authorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    }),
  });

  assert.equal(requestPackage.execution.canRunNow, true);
  assert.deepEqual(requestPackage.execution.sourceImageEditEndpointContract, {
    requiredEndpoint: '/v1/images/edits',
    forbiddenEndpoint: '/v1/images/generations',
    requiredInputImageCount: 1,
    editTargetRole: 'full-outfit-visible-garment-extraction-target',
    maskSemantics: 'delete-subject-and-non-target-to-transparent-alpha',
    outputFormat: 'png',
    outputCanvas: '1024x1024',
    transparentBackgroundRequired: true,
    rejectWhenEndpointUnavailable: true,
  });

  for (const task of requestPackage.tasks) {
    assert.deepEqual(task.sourceImageEditEndpointContract, requestPackage.execution.sourceImageEditEndpointContract);
  }
});

test('creates image edit JSONL envelopes for direct source extraction tasks', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    generationLocked: false,
    executionPlan: createReadyExecutionPlanFixture({
      authorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
    }),
  });
  const firstTask = requestPackage.tasks[0];

  assert.equal(typeof requestPackageModule.createJsonlRequest, 'function');
  const requestJsonl = requestPackageModule.createJsonlRequest(firstTask);

  assert.equal(requestJsonl.custom_id, firstTask.taskId);
  assert.equal(requestJsonl.method, 'POST');
  assert.equal(requestJsonl.url, '/v1/images/edits');
  assert.equal(requestJsonl.body.operationType, 'source-image-edit');
  assert.equal(requestJsonl.body.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.equal(requestJsonl.body.generatorModeRequirement, REQUIRED_AUTHORIZED_GENERATOR_MODE);
  assert.equal(requestJsonl.body.prompt, firstTask.positivePrompt);
  assert.equal(requestJsonl.body.negativePrompt, firstTask.negativePrompt);
  assert.equal(requestJsonl.body.size, '1024x1024');
  assert.equal(requestJsonl.body.transparentBackground, true);
  assert.deepEqual(requestJsonl.body.inputImages, firstTask.inputImages);
  assert.deepEqual(requestJsonl.body.sourcePixelPolicy, firstTask.sourcePixelPolicy);
  assert.deepEqual(requestJsonl.body.sourceImageEditContract, firstTask.sourceImageEditContract);
  assert.deepEqual(requestJsonl.body.sourceImageEditEndpointContract, firstTask.sourceImageEditEndpointContract);
});

test('uses batch source image paths when extraction target item differs from the source outfit', async () => {
  const targetItemId = 'dark-tights-white-socks';
  const sourceOutfitId = 'school-q';
  const { requestPackage } = await createRequestPackageFromFixture({
    itemId: targetItemId,
    sourceOutfitId,
  });

  for (const task of requestPackage.tasks) {
    const expectedSourcePath =
      `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${task.pose}.png`;
    const referenceImagesByRole = Object.fromEntries(
      task.referenceImages.map((referenceImage) => [referenceImage.role, referenceImage]),
    );

    assert.equal(task.inputEditTargetPath, expectedSourcePath);
    assert.equal(task.inputImages[0].path, expectedSourcePath);
    assert.equal(referenceImagesByRole['full-outfit-visible-garment-extraction-target']?.path, expectedSourcePath);
    assert.equal(task.outputPath.includes(`/layers-imagegen/${TEST_SLOT}/${targetItemId}/`), true);
  }
});

test('keeps source-only safety boundaries in generated prompt and spec fields', async () => {
  const { requestPackage } = await createRequestPackageFromFixture();
  const missingSourceOnlySafetyBoundaries = [];

  for (const task of requestPackage.tasks) {
    const promptAndSpecText = JSON.stringify({
      positivePrompt: task.positivePrompt,
      negativePrompt: task.negativePrompt,
      operationType: task.operationType,
      generatorModeRequirement: task.generatorModeRequirement,
      sourceImageEditContract: task.sourceImageEditContract,
      inputImages: task.inputImages,
      referenceImages: task.referenceImages,
      verificationContract: task.verificationContract,
      postGenerationPipeline: task.postGenerationPipeline,
      packageOutputHardSpec: requestPackage.outputHardSpec,
      packageModelConfig: requestPackage.modelConfig,
      packageSourceOnlyEditSafetyPolicy: requestPackage.sourceOnlyEditSafetyPolicy,
    });

    for (const { label, pattern } of SOURCE_ONLY_SAFETY_PATTERNS) {
      if (!pattern.test(promptAndSpecText)) {
        missingSourceOnlySafetyBoundaries.push(`${task.pose}: ${label}`);
      }
    }

    for (const forbiddenPattern of FORBIDDEN_SOURCE_ONLY_EXECUTOR_PATTERNS) {
      assert.doesNotMatch(promptAndSpecText, forbiddenPattern);
    }
  }

  assert.deepEqual(missingSourceOnlySafetyBoundaries, []);
  assert.equal(requestPackage.safeBodyReferencePolicy, undefined);
  assert.equal(requestPackage.sourceOnlyEditSafetyPolicy.bodyReferenceImagesAllowed, false);
  assert.equal(requestPackage.sourceOnlyEditSafetyPolicy.geometryReferenceImagesAllowed, false);
  assert.equal(requestPackage.sourceOnlyEditSafetyPolicy.auxiliaryReferenceImagesAllowed, false);

  for (const task of requestPackage.tasks) {
    assert.deepEqual(task.outputHardSpec, requestPackage.outputHardSpec);
    assert.equal(task.verificationContract.fitMaskId, 'top-fit');
    assert.match(task.positivePrompt, /Extraction geometry contract/u);
    assert.match(task.positivePrompt, /Anchors are validation-only rejection checks/u);
    assert.match(
      task.positivePrompt,
      /If source-visible same-coordinate pixels do not already satisfy these anchors, reject/u,
    );
    assert.match(task.positivePrompt, /Visible alpha bbox must stay inside allowedBBox \(236,274\)-\(786,755\)/u);
    assert.match(task.positivePrompt, /Required garment anchors: neck \(512,370\), shoulderLeft \(430,404\), shoulderRight \(590,404\), waist \(512,585\)/u);
    assert.match(task.positivePrompt, /Action anchors for validation only: handLeft \(332,612\), handRight \(690,615\)/u);
    assert.doesNotMatch(task.positivePrompt, /Action anchors that sleeves\/openings must follow/iu);
    assert.match(task.negativePrompt, /shorts/u);
    assert.match(task.negativePrompt, /shoes/u);
    assert.doesNotMatch(task.negativePrompt, /no shorts/u);
    assert.doesNotMatch(task.negativePrompt, /no shoes/u);
    assert.equal(task.promptHash, `sha256:${createHash('sha256').update(task.positivePrompt).digest('hex')}`);
    assert.equal(task.negativePromptHash, `sha256:${createHash('sha256').update(task.negativePrompt).digest('hex')}`);
    assert.equal(task.sourcePromptHash, `sha256:${task.pose}`);
    assert.equal(task.sourceNegativePromptHash, 'sha256:negative');
    assert.equal(task.inputEditTargetPath, `apps/web/public/live2d/study-companion/outfits/${TEST_ITEM_ID}/q-companion-${task.pose}.png`);
    assert.equal(task.inputEditTargetRole, 'full-outfit-visible-garment-extraction-target');
    assert.equal(task.operationType, 'source-image-edit');
    assert.equal(task.failureMode, 'source-edit-not-supported');
    assert.deepEqual(task.sourceImageEditContract, {
      singleImageEditTargetOnly: true,
      sourceImageEditRequired: true,
      directImageToImageEditRequired: true,
      sourceImageAsEditTargetNotReference: true,
      sourceImageReferenceUsageAllowed: false,
      disallowTextToImage: true,
      disallowSourceFreeGeneration: true,
      sourcePixelMatchRequired: true,
      deleteToTransparentMaskOnly: true,
      subjectRemovalOnly: true,
      deletePersonKeepTargetWardrobeOnly: true,
      preserveSameCoordinatePixels: true,
      sparseSourceCoordinateCutoutRequired: true,
      sourceVisibleFragmentMaskRequired: true,
      referenceOnlyPromptingAllowed: false,
      bodyReferenceImagesAllowed: false,
      geometryReferenceImagesAllowed: false,
      auxiliaryReferenceImagesAllowed: false,
      wearableCompletionAllowed: false,
      emptyWearableObjectOutputAllowed: false,
      occludedRegionCompletionAllowed: false,
      occludedStructureAdditionAllowed: false,
      completeWearableOutputAllowed: false,
      pixelAdditionAllowed: false,
      productReadyGarmentCompletionAllowed: false,
      sourceFreeOpeningFillAllowed: false,
      segmentationOnlyNotGeneration: true,
      sourceClothingPixelsOnly: true,
      occludedPixelInpaintingAllowed: false,
      generatedClothingPixelsAllowed: false,
      sameCoordinateCopyOnly: true,
      sameCoordinateAlphaSegmentationRequired: true,
      failWhenTrueSourceImageEditUnsupported: true,
    });
    assert.deepEqual(task.inputImages, [
      {
        path: `apps/web/public/live2d/study-companion/outfits/${TEST_ITEM_ID}/q-companion-${task.pose}.png`,
        role: 'full-outfit-visible-garment-extraction-target',
        editTarget: true,
        required: true,
        directImageEditTarget: true,
        pixelAuthority: true,
      },
    ]);
    assert.deepEqual(task.sourcePixelPolicy, {
      singleImageEditTargetOnly: true,
      operationScope: 'alpha-mask-subject-removal-only',
      deletePersonKeepTargetWardrobeOnly: true,
      preservedRgbMustMatchSource: true,
      sourcePixelMatchRequired: true,
      standaloneGarmentOutputAllowed: false,
      checkerboardPreviewAllowed: false,
      emptyWearableObjectOutputAllowed: false,
      occludedStructureAdditionAllowed: false,
      sourceVisibleFragmentMaskRequired: true,
      pixelAdditionAllowed: false,
      productReadyGarmentCompletionAllowed: false,
      sourceFreeOpeningFillAllowed: false,
      segmentationOnlyNotGeneration: true,
      sourceClothingPixelsOnly: true,
      occludedPixelInpaintingAllowed: false,
      generatedClothingPixelsAllowed: false,
      sameCoordinateCopyOnly: true,
      sameCoordinateAlphaSegmentationRequired: true,
    });
  }

  assert.match(requestPackage.sourceOnlyEditSafetyPolicy.note, /Use only Image 1 as the image-to-image edit target/u);
  assert.match(requestPackage.sourceOnlyEditSafetyPolicy.note, /No body, base, mannequin, pose-template, or geometry reference image may be used/u);
  assert.doesNotMatch(JSON.stringify(requestPackage.sourceOnlyEditSafetyPolicy), /extracted-or-merged-outfit-reference-only/u);
});

test('adds retro gym item identity to request prompts without approving generation', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    itemId: 'retro-gym-sport',
    sourceReviewRelativePath:
      'docs/superpowers/audits/photoshop-fit-workbench/top-retro-gym-sport/photoshop-visual-decision.json',
  });
  const firstTask = requestPackage.tasks[0];

  assert.match(firstTask.positivePrompt, /white short-sleeve retro gym ringer T-shirt only/u);
  assert.match(firstTask.positivePrompt, /preserve the source-visible dark navy collar, sleeve cuffs, raglan seam lines, and garment shading/u);
  assert.match(firstTask.positivePrompt, /full-outfit source image remains the color and pixel authority/u);
  assert.doesNotMatch(firstTask.positivePrompt, /red crew neck, red sleeve cuffs, and red hem trim/u);
  assert.doesNotMatch(firstTask.positivePrompt, /white short-sleeve gym shirt with red collar/u);
  assert.doesNotMatch(firstTask.positivePrompt, /Regenerate the current pose from the template/u);
  assert.doesNotMatch(firstTask.positivePrompt, /Regeneration correction|Retry action|regenerated/u);
  assert.doesNotMatch(firstTask.positivePrompt, /regenerat/iu);
  assert.equal(firstTask.generationRole, REQUIRED_EXTRACTION_ROLE);
  assert.match(firstTask.negativePrompt, /sailor collar/u);
  assert.match(firstTask.negativePrompt, /full sport outfit/u);
  assert.doesNotMatch(firstTask.negativePrompt, /no sailor collar/u);
  assert.doesNotMatch(firstTask.negativePrompt, /no full sport outfit/u);
  assert.equal(requestPackage.execution.status, 'locked');
  assert.equal(requestPackage.modelConfig.productionWriteAllowed, false);
});

test('includes failed local source-pixel extraction evidence in request prompts', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    itemId: 'retro-gym-sport',
    sourceReviewRelativePath:
      'docs/superpowers/audits/photoshop-fit-workbench/top-retro-gym-sport/photoshop-visual-decision.json',
    sourcePixelExtractionBatchId: 'top-retro-gym-sport-v009',
  });
  const firstTask = requestPackage.tasks[0];

  assert.equal(
    requestPackage.source.sourcePixelExtractionEvidenceFile,
    'docs/superpowers/audits/source-pixel-extractions/top-retro-gym-sport-v009/source-pixel-extraction-batch.json',
  );
  assert.equal(requestPackage.sourcePixelExtractionEvidence.status, 'fail');
  assert.equal(requestPackage.sourcePixelExtractionEvidence.productionCopyAllowed, false);
  assert.deepEqual(
    requestPackage.sourcePixelExtractionEvidence.blockingFindings.map((finding) => finding.code),
    [
      'non-target-skin-pixels-visible',
      'missing-required-anchor-coverage',
      'source-image-unsuitable-for-source-pixel-top',
      'source-outfit-pose-anchor-mismatch',
    ],
  );
  assert.equal(firstTask.sourcePixelExtractionEvidence.status, 'fail');
  assert.match(firstTask.positivePrompt, /Existing source-pixel extraction evidence/u);
  assert.match(firstTask.positivePrompt, /Local source-pixel extraction top-retro-gym-sport-v009 status is fail/u);
  assert.match(firstTask.positivePrompt, /source-image-unsuitable-for-source-pixel-top/u);
  assert.match(firstTask.positivePrompt, /reject with source-image-mismatch or source-edit-not-supported/u);
  assert.match(firstTask.positivePrompt, /source image lacks same-coordinate pixels required by this finding/u);
  assert.match(firstTask.positivePrompt, /Image 1 lacks visible clothing pixels for this slot/u);
  for (const hallucinationTriggerPattern of SOURCE_EDIT_HALLUCINATION_TRIGGER_PATTERNS) {
    assert.doesNotMatch(firstTask.positivePrompt, hallucinationTriggerPattern);
  }
  assert.ok(
    firstTask.positivePrompt
      .split('\n')
      .every((line) => line === line.trimEnd()),
  );
});

test('uses full-outfit image editing instructions for worn garment extraction', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    itemId: 'retro-gym-sport',
    sourceReviewRelativePath:
      'docs/superpowers/audits/photoshop-fit-workbench/top-retro-gym-sport/photoshop-visual-decision.json',
  });
  const cheerTask = requestPackage.tasks.find((task) => task.pose === 'cheer');
  assert.ok(cheerTask);

  const fullOutfitReference = cheerTask.referenceImages.find((referenceImage) =>
    referenceImage.role === 'full-outfit-visible-garment-extraction-target'
  );

  assert.equal(
    fullOutfitReference.path,
    'apps/web/public/live2d/study-companion/outfits/retro-gym-sport/q-companion-cheer.png',
  );
  assert.equal(fullOutfitReference.editTarget, true);
  assert.equal(fullOutfitReference.pixelAuthority, true);
  assert.equal(fullOutfitReference.directImageEditTarget, true);
  assert.equal(fullOutfitReference.required, true);
  assert.equal(fullOutfitReference.inputRole, 'source-image-edit-input');
  assert.equal(fullOutfitReference.mustPreserveVisiblePixels, true);
  assert.equal(fullOutfitReference.rejectIfPoseMismatched, true);
  assert.match(cheerTask.positivePrompt, /Direct image-to-image source edit the full-outfit source image for this exact pose/u);
  assert.match(cheerTask.positivePrompt, /Single input contract: Image 1 is the edit target, not a reference image/u);
  assert.match(
    cheerTask.positivePrompt,
    /Exact task: remove the character\/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else/u,
  );
  assert.match(cheerTask.positivePrompt, /Direct image-to-image edit only/u);
  assert.match(cheerTask.positivePrompt, /Remove the character\/person subject/u);
  assert.match(cheerTask.positivePrompt, /keep only clothing pixels already visible in Image 1/u);
  assert.match(cheerTask.positivePrompt, /change nothing else/u);
  assert.match(cheerTask.positivePrompt, /Image 1 is the edit target, not a reference image/u);
  assert.match(
    cheerTask.positivePrompt,
    /Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else/u,
  );
  assert.doesNotMatch(cheerTask.positivePrompt, /already-visible target wardrobe pixels/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /target garment pixels/u);
  assert.match(
    cheerTask.positivePrompt,
    /中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变/u,
  );
  assert.match(cheerTask.positivePrompt, /Execution must be direct image-to-image source edit with a delete-to-transparent mask/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /not image-to-image/u);
  assert.match(cheerTask.positivePrompt, /Allowed operation: alpha-mask deletion only/u);
  assert.match(
    cheerTask.positivePrompt,
    /This is source-image alpha segmentation only/u,
  );
  assert.match(cheerTask.positivePrompt, /For every preserved clothing pixel, the RGB value and alpha edge must match Image 1/u);
  assert.match(cheerTask.positivePrompt, /Any output containing pixels unavailable at the same source coordinates is a semantic rejection/u);
  assert.match(cheerTask.positivePrompt, /Open the full-outfit source PNG as the image-edit target/u);
  assert.match(cheerTask.positivePrompt, /delete only the character subject and non-target regions to transparent alpha/u);
  assert.match(cheerTask.positivePrompt, /The remaining output pixels must be copied from the source image at identical coordinates/u);
  assert.match(cheerTask.positivePrompt, /If the image editor cannot preserve the visible source pixels/u);
  assert.match(cheerTask.positivePrompt, /Source edit command: remove the character\/person subject from Image 1, keep only clothing pixels already visible in Image 1, and change nothing else/u);
  assert.match(cheerTask.positivePrompt, /No non-source wardrobe pixels are allowed/u);
  assert.match(cheerTask.positivePrompt, /Output only the source-visible slot pixel cutout from Image 1 for the current pose/u);
  assert.match(
    cheerTask.positivePrompt,
    /Every non-transparent output pixel must be sampled from the same coordinate of the source image/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Output may contain only pixels copied from Image 1 at identical coordinates/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /If a pixel cannot be copied exactly from the source image, make it transparent or reject/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Sparse source-coordinate cutout is the desired output/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /The desired output is a sparse same-coordinate source-pixel fragment mask/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Unavailable areas must remain transparent alpha/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Removed-subject and non-target slot gaps must stay transparent/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Keep only clothing pixels already visible in Image 1 at the same coordinate/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /covered, occluded, or ambiguous target pixels must stay transparent/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Output only source-visible pixels with transparent alpha where the character\/person was removed/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /If the executor only supports text-only creation or reference-image prompting, return source-edit-not-supported and produce no image/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Visible source pixels authorize no additional pixels/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /If required pixels are not already visible at the same source coordinates in Image 1, return source-image-mismatch and produce no image/u,
  );
  assert.match(cheerTask.positivePrompt, /Sparse source-coordinate cutout is the desired output/u);
  assert.match(
    cheerTask.positivePrompt,
    /If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image/u,
  );
  assert.doesNotMatch(cheerTask.positivePrompt, /extract the clothing structure/iu);
  assert.match(cheerTask.positivePrompt, /source pixels must not change color, size, rotation, pose, style, or coordinates/iu);
  assert.match(cheerTask.positivePrompt, /Use the full-outfit source image as the direct image-to-image edit input/u);
  assert.match(cheerTask.positivePrompt, /Apply the removal mask only to character subject pixels/u);
  assert.match(cheerTask.positivePrompt, /never mask clothing pixels already visible in Image 1/u);
  assert.match(cheerTask.positivePrompt, /The source image is the pixel authority for the visible worn garment/u);
  assert.match(cheerTask.positivePrompt, /Keep the currently visible worn garment pixels unchanged/u);
  assert.match(cheerTask.positivePrompt, /Do not add pixels that are unavailable at the same source coordinates/u);
  assert.match(cheerTask.positivePrompt, /All removed-subject and non-target gaps must stay transparent alpha cutouts/u);
  assert.match(cheerTask.positivePrompt, /Every removed-subject area must stay transparent unless same-coordinate source pixels are valid/u);
  assert.match(
    cheerTask.positivePrompt,
    /Executor action is mask-and-copy only/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Removed-subject and non-target slot areas are transparent alpha unless a same-coordinate source pixel is valid/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Body-removal areas must stay transparent/u,
  );
  assert.match(
    cheerTask.positivePrompt,
    /Every removed body\/person\/non-target area must become transparent alpha/u,
  );
  assert.match(cheerTask.positivePrompt, /Remove the character\/person subject pixels/u);
  assert.match(cheerTask.positivePrompt, /source-image-mismatch/u);
  assert.match(cheerTask.positivePrompt, /produce no image/u);
  assert.match(cheerTask.positivePrompt, /No replacement source may be created inside this garment extraction task/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /new full-outfit source generation/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /create a new full-outfit source/u);
  assert.match(cheerTask.positivePrompt, /Clothing pixels must stay copied from the source image/u);
  assert.match(cheerTask.positivePrompt, /Slot-only target: output only top pixels/u);
  assert.match(cheerTask.positivePrompt, /If preserving same-coordinate source pixels conflicts with fit, bbox, anchor, pose, or visibility requirements, reject/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Create an isolated|Prepare an isolated|Generate only/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Material:/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Audit labels only/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Use Image 2/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /style reference|fixing fit/iu);
  assert.doesNotMatch(cheerTask.positivePrompt, /coordinate repair|repair coordinates/iu);
  assert.doesNotMatch(cheerTask.positivePrompt, /first create a full-outfit pose-match draft/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /full-outfit source only changes UI effects or reaction marks/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Slot-only target: generate only/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /pose base references/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Regeneration correction|Retry action|regenerated/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /regenerat/iu);
  assert.doesNotMatch(
    cheerTask.positivePrompt,
    /style sample|loose reference/iu,
  );
  assert.match(
    cheerTask.positivePrompt,
    /must reject instead of fixing pose action, garment edge direction, or garment proportions/u,
  );
  assert.doesNotMatch(cheerTask.positivePrompt, /Match this pose action exactly/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /Correct the garment proportions/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /reusing a static front-facing garment/u);
  assert.doesNotMatch(cheerTask.positivePrompt, /bulky sleeves|adult catalog proportions|loose silhouettes/u);
  assert.ok(cheerTask.postGenerationPipeline.includes('reject if full-outfit source is not pose-matched before source-image extraction'));
  assert.ok(cheerTask.postGenerationPipeline.includes('record candidate with --source-edit-target and --source-pixel-match-required true'));
  assert.match(cheerTask.negativePrompt, /non-source pixels/u);
  assert.match(cheerTask.negativePrompt, /changed source pixels/u);
  assert.match(cheerTask.negativePrompt, /source pixel mismatch/u);
  assert.doesNotMatch(cheerTask.negativePrompt, /no source pixel mismatch/u);
  assert.match(cheerTask.negativePrompt, /checkerboard preview/u);
  assert.doesNotMatch(cheerTask.negativePrompt, /no checkerboard preview/u);
  assert.match(cheerTask.negativePrompt, /invalid output/u);
  assert.doesNotMatch(
    cheerTask.negativePrompt,
    /style sample|loose reference|generated replacement clothing/iu,
  );
  for (const hallucinationTriggerPattern of SOURCE_EDIT_HALLUCINATION_TRIGGER_PATTERNS) {
    assert.doesNotMatch(
      `${cheerTask.positivePrompt}\n${cheerTask.negativePrompt}`,
      hallucinationTriggerPattern,
    );
  }
  assert.equal(
    cheerTask.inputEditTargetPath,
    'apps/web/public/live2d/study-companion/outfits/retro-gym-sport/q-companion-cheer.png',
  );
  assert.equal(cheerTask.inputEditTargetRole, 'full-outfit-visible-garment-extraction-target');
});

test('uses explicit full outfit reference directory when it differs from the item id', async () => {
  const { requestPackage } = await createRequestPackageFromFixture({
    itemId: 'retro-garden',
    sourceReviewRelativePath:
      'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/photoshop-visual-decision.json',
  });
  const cheerTask = requestPackage.tasks.find((task) => task.pose === 'cheer');
  const fullOutfitReference = cheerTask.referenceImages.find((referenceImage) =>
    referenceImage.role === 'full-outfit-visible-garment-extraction-target'
  );

  assert.equal(
    fullOutfitReference.path,
    'apps/web/public/live2d/study-companion/outfits/retro-garden-dress/q-companion-cheer.png',
  );
});

async function createRequestPackageFromFixture({
  itemId = TEST_ITEM_ID,
  sourceOutfitId = null,
  sourceReviewRelativePath = TEST_SOURCE_REVIEW_RELATIVE_PATH,
  sourcePixelExtractionBatchId = null,
  generationLocked = true,
  executionPlan = createLockedExecutionPlanFixture(),
} = {}) {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-request-package-'));
  await writeJsonFixture({
    projectRoot: temporaryDirectory,
    relativePath: TEST_BATCH_RELATIVE_PATH,
    document: createBatchFixture({ itemId, sourceOutfitId, sourceReviewRelativePath, generationLocked }),
  });
  await writeJsonFixture({
    projectRoot: temporaryDirectory,
    relativePath: sourceReviewRelativePath,
    document: createSourceReviewFixture({ itemId }),
  });
  await writeJsonFixture({
    projectRoot: temporaryDirectory,
    relativePath: TEST_SOURCE_QUEUE_RELATIVE_PATH,
    document: createSourceQueueFixture({ itemId, sourceReviewRelativePath }),
  });
  if (sourcePixelExtractionBatchId) {
    const sourcePixelExtractionReviewPath =
      `docs/superpowers/audits/source-pixel-extractions/${sourcePixelExtractionBatchId}/source-pixel-extraction-review.json`;
    await writeJsonFixture({
      projectRoot: temporaryDirectory,
      relativePath: `docs/superpowers/audits/source-pixel-extractions/${sourcePixelExtractionBatchId}/source-pixel-extraction-batch.json`,
      document: createSourcePixelExtractionBatchFixture({
        batchId: sourcePixelExtractionBatchId,
        itemId,
        reviewPath: sourcePixelExtractionReviewPath,
      }),
    });
    await writeJsonFixture({
      projectRoot: temporaryDirectory,
      relativePath: sourcePixelExtractionReviewPath,
      document: createSourcePixelExtractionReviewFixture(),
    });
  }

  const result = await createCompanionRegenerationRequestPackages({
    summary: createSummaryFixture({ generationLocked }),
    executionPlan,
    projectRoot: temporaryDirectory,
  });

  return {
    result,
    requestPackage: result.packages[0],
  };
}

async function writeJsonFixture({ projectRoot, relativePath, document }) {
  const filePath = path.join(projectRoot, relativePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
}

function createSummaryFixture({ generationLocked = true } = {}) {
  return {
    generatedAt: '2026-07-03T15:10:19.667Z',
    totalBatchCount: 1,
    generationLock: {
      locked: generationLocked,
      authorizedGeneratorMode: generationLocked ? null : REQUIRED_AUTHORIZED_GENERATOR_MODE,
      requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
      reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
      blockedActions: LOCKED_BLOCKED_ACTIONS,
    },
    batches: [
      {
        batchId: TEST_BATCH_ID,
        slot: TEST_SLOT,
        item: TEST_ITEM_ID,
        partRole: TEST_PART_ROLE,
        poses: REQUIRED_POSES,
        failedPoses: REQUIRED_REGENERATE_POSES,
        retryAction: 'regenerate-with-photoshop-pose-action-reference',
        outputPaths: createOutputPathsFixture(),
        batchFile: TEST_BATCH_RELATIVE_PATH,
        generationLock: {
          locked: generationLocked,
          authorizedGeneratorMode: generationLocked ? null : REQUIRED_AUTHORIZED_GENERATOR_MODE,
          requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
          reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
          blockedActions: LOCKED_BLOCKED_ACTIONS,
        },
      },
    ],
  };
}

function createLockedExecutionPlanFixture() {
  return {
    generatedAt: '2026-07-03T15:11:00.000Z',
    status: 'locked',
    authorizedGeneratorMode: null,
    lockedItems: [
      {
        batchId: TEST_BATCH_ID,
        slot: TEST_SLOT,
        itemId: TEST_ITEM_ID,
        failedPoses: REQUIRED_REGENERATE_POSES,
        requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
        reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
        blockedActions: LOCKED_BLOCKED_ACTIONS,
      },
    ],
  };
}

function createReadyExecutionPlanFixture({ authorizedGeneratorMode }) {
  return {
    generatedAt: '2026-07-03T15:11:00.000Z',
    status: 'ready',
    authorizedGeneratorMode,
    generationLock: {
      locked: false,
      authorizedGeneratorMode,
      requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
      reason: null,
      blockedActions: [],
    },
    lockedItems: [],
  };
}

function createBatchFixture({
  itemId = TEST_ITEM_ID,
  sourceOutfitId = null,
  sourceReviewRelativePath = TEST_SOURCE_REVIEW_RELATIVE_PATH,
  generationLocked = true,
} = {}) {
  return {
    batchId: TEST_BATCH_ID,
    template: {
      reference: 'study-companion-v2/2026-07-03',
    },
    slot: TEST_SLOT,
    item: itemId,
    itemId,
    ...(sourceOutfitId ? { sourceOutfit: sourceOutfitId } : {}),
    partRole: TEST_PART_ROLE,
    poses: REQUIRED_POSES,
    seeds: {
      idle: 200000,
      correct: 200001,
      cheer: 200002,
      thinking: 200003,
    },
    outputPaths: createOutputPathsFixture({ itemId }),
    positivePrompts: Object.fromEntries(
      REQUIRED_POSES.map((pose) => [pose, createPositivePromptFixture(pose)]),
    ),
    negativePrompt:
      'no body, no face, no skin, no background, no text, no watermark, no full body, no mannequin, no CSS repair assumptions',
    outputHardSpec: {
      width: 1024,
      height: 1024,
      pngMode: 'RGBA',
      colorSpace: 'sRGB',
      background: 'transparent',
      noTrim: true,
      noCrop: true,
      noResize: true,
      noCoordinateShift: true,
    },
    modelConfig: {
      mode: 'pending-user-authorized-generator',
      requiredOutput: '1024x1024 transparent PNG RGBA sRGB',
      productionWriteAllowed: false,
    },
    promptHashes: {
      positivePrompts: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, `sha256:${pose}`])),
      negativePrompt: 'sha256:negative',
    },
    ...(sourceOutfitId ? { sourceImagePaths: createSourceImagePathsFixture({ sourceOutfitId }) } : {}),
    verificationContract: {
      slot: TEST_SLOT,
      itemId: TEST_ITEM_ID,
      partRole: TEST_PART_ROLE,
      slotMaskContract: {
        fitMaskId: 'top-fit',
        forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
      },
      forbiddenMaskPolicy: 'forbiddenMaskIds must have no visible alpha or skin-colored pixels',
      poses: Object.fromEntries(
        REQUIRED_POSES.map((pose) => [
          pose,
          {
            fitMaskId: 'top-fit',
            requiredTemplateAnchors: ['neck', 'shoulderLeft', 'shoulderRight', 'waist'],
            templateAnchors: {
              neck: { x: 512, y: 370 },
              shoulderLeft: { x: 430, y: 404 },
              shoulderRight: { x: 590, y: 404 },
              waist: { x: 512, y: 585 },
            },
            actionTemplateAnchors: {
              handLeft: { x: 332, y: 612 },
              handRight: { x: 690, y: 615 },
            },
            forbiddenMaskIds: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
            allowedBBox: {
              minimumX: 236,
              minimumY: 274,
              maximumX: 786,
              maximumY: 755,
            },
          },
        ]),
      ),
    },
    generationLock: {
      locked: generationLocked,
      authorizedGeneratorMode: generationLocked ? null : REQUIRED_AUTHORIZED_GENERATOR_MODE,
      requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
      reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
      blockedActions: LOCKED_BLOCKED_ACTIONS,
    },
    sourceQueuePath: TEST_SOURCE_QUEUE_RELATIVE_PATH,
    regeneration: {
      sourceQueuePath: TEST_SOURCE_QUEUE_RELATIVE_PATH,
      sourceFitFile: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-school-q-fit-after.json',
      sourceReviewFile: sourceReviewRelativePath,
      sourceEvidenceFile: TEST_SOURCE_EVIDENCE_RELATIVE_PATH,
      previousErrorCodes: ['body-action-fit-failed', 'garment-proportion-mismatch'],
      retryAction: 'regenerate-with-photoshop-pose-action-reference',
      failedPoses: REQUIRED_REGENERATE_POSES,
      mustRemainDraft: true,
      generationLock: {
        locked: generationLocked,
        authorizedGeneratorMode: generationLocked ? null : REQUIRED_AUTHORIZED_GENERATOR_MODE,
        requiredAuthorizedGeneratorMode: REQUIRED_AUTHORIZED_GENERATOR_MODE,
        reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
        blockedActions: LOCKED_BLOCKED_ACTIONS,
      },
    },
  };
}

function createOutputPathsFixture({ itemId = TEST_ITEM_ID } = {}) {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      `apps/web/public/live2d/study-companion/layers-imagegen/${TEST_SLOT}/${itemId}/${TEST_PART_ROLE}/q-companion-${pose}.png`,
    ]),
  );
}

function createSourceImagePathsFixture({ sourceOutfitId = TEST_ITEM_ID } = {}) {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${pose}.png`,
    ]),
  );
}

function createPositivePromptFixture(pose) {
  return [
    'Create an isolated layer for the requested study companion wardrobe asset.',
    `Slot: ${TEST_SLOT}.`,
    `Pose: ${pose}.`,
    'Confirmed source-image extraction / source image edit / source-pixel preserving task.',
    'Use Image 1 as the direct source image edit target, not as a reference, guide, style sample, or redraw target.',
    'Image 1 is not a loose reference; every kept target wardrobe pixel must come from Image 1 at the same canvas coordinate.',
    'A standalone catalog garment, floating empty shirt, symmetrical product render, or checkerboard preview is a semantic rejection.',
    'Do not output a complete wearable garment after removing the character; output only a pixel cutout of the currently visible clothing fragments from the source pose.',
    'Back neckline, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, and reverse-side fabric are hard semantic failures.',
    'Generate only the isolated top base pixels that belong inside the slot fit mask.',
    'Do not create a standalone garment, catalog item, pose-match draft, or replacement full-outfit source.',
    'Keep all non-target regions fully transparent, including transparent gaps where body, face, hands, skin, or base character pixels should remain visible.',
    'Do not include body, face, skin, background, text, watermark, preview frame, merged outfit pixels, or any full character silhouette.',
    'idle:garment-proportion mismatch: hem and shoulder fit are only usable as style reference; do not promote this top.',
    'all:source layer is extracted from a full outfit and requires coordinate repair; extract native slot-only layers from exact pose base references.',
    'Regenerate the current pose from the template; do not CSS-shift, crop, resize, pad, repaint body pixels, or reuse a different pose.',
  ].join('\n');
}

function createSourceQueueFixture({
  itemId = TEST_ITEM_ID,
  sourceReviewRelativePath = TEST_SOURCE_REVIEW_RELATIVE_PATH,
} = {}) {
  return {
    retryItems: [
      {
        slot: TEST_SLOT,
        itemId,
        sourceReviewFile: sourceReviewRelativePath,
        sourceEvidenceFile: TEST_SOURCE_EVIDENCE_RELATIVE_PATH,
      },
    ],
  };
}

function createSourceReviewFixture({ itemId = TEST_ITEM_ID } = {}) {
  return {
    generatedAt: '2026-07-03T14:58:18.431Z',
    itemId,
    slot: TEST_SLOT,
    source: 'photoshop-fit-workbench',
    decision: 'rejected-regenerate',
    reviewEvidence: Object.fromEntries(
      REQUIRED_POSES.map((pose) => [
        pose,
        `docs/superpowers/audits/photoshop-fit-workbench/top-school-q/review/q-companion-${pose}-overlay.png`,
      ]),
    ),
  };
}

function createSourcePixelExtractionBatchFixture({ batchId, itemId, reviewPath }) {
  return {
    schemaVersion: 1,
    batchId,
    slot: TEST_SLOT,
    itemId,
    partRole: TEST_PART_ROLE,
    status: 'fail',
    sourcePattern: `apps/web/public/live2d/study-companion/outfits/${itemId}/q-companion-{pose}.png`,
    outputDirectory: `docs/superpowers/audits/source-pixel-extractions/${batchId}`,
    outputLayers: createOutputPathsFixture({ itemId }),
    fitResult: {
      status: 'fail',
    },
    semanticGate: {
      status: 'fail',
    },
    reviewGate: {
      reviewPath,
      decision: {
        status: 'rejected-regenerate',
      },
    },
    productionCopyAllowed: false,
  };
}

function createSourcePixelExtractionReviewFixture() {
  return {
    schemaVersion: 1,
    status: 'rejected-regenerate',
    productionCopyAllowed: false,
    blockingFindings: [
      {
        code: 'non-target-skin-pixels-visible',
        severity: 'P1',
        detail: 'source-pixel extraction still contains skin-colored remnants.',
      },
      {
        code: 'missing-required-anchor-coverage',
        severity: 'P1',
        detail: 'waist anchor coverage is missing after deleting the subject.',
      },
      {
        code: 'source-image-unsuitable-for-source-pixel-top',
        severity: 'P1',
        detail:
          'source-visible top pixels cannot satisfy the current pose anchor without forbidden shift, resize, repaint, or CSS repair.',
      },
      {
        code: 'source-outfit-pose-anchor-mismatch',
        severity: 'P1',
        detail: '',
      },
    ],
  };
}

function indexTasksByPose(tasks) {
  return Object.fromEntries(tasks.map((task) => [task.pose, task]));
}

function createSha256(text) {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}
