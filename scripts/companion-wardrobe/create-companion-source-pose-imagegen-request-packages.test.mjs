import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  createCompanionSourcePoseImagegenRequestPackages,
  writeCompanionSourcePoseImagegenRequestPackages,
} from './create-companion-source-pose-imagegen-request-packages.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-source-pose-imagegen-request-packages.mjs', import.meta.url);
const FORBIDDEN_SOURCE_POSE_PROMPT_VISUAL_CONCEPT_PATTERNS = [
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
  /redrawn outfit/iu,
  /changed clothing texture/iu,
  /changed clothing pattern/iu,
  /changed folds/iu,
  /changed wrinkles/iu,
];

test('creates full outfit source pose regeneration request packages from pose mismatch queue items', () => {
  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument: createQueueFixture(),
    batchDate: '2026-07-05',
    generatedAt: '2026-07-05T00:00:00.000Z',
  });
  const requestPackage = result.packages[0];
  const task = requestPackage.tasks[0];

  assert.equal(result.totalPackageCount, 2);
  assert.equal(result.totalTaskCount, 2);
  assert.equal(result.status, 'ready');
  assert.equal(requestPackage.batchId, '2026-07-05-source-pose-rabbit-sleepwear-correct-v001');
  assert.equal(requestPackage.sourceOutfitId, 'rabbit-sleepwear');
  assert.equal(requestPackage.pose, 'correct');
  assert.equal(requestPackage.operationType, 'full-outfit-source-pose-regeneration');
  assert.equal(
    requestPackage.sourcePoseCandidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(
    requestPackage.candidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(requestPackage.outputPath, requestPackage.sourcePoseCandidateOutputPath);
  assert.equal(requestPackage.outputPath.includes('/source-pose-regeneration-candidates/'), true);
  assert.equal(requestPackage.productionCopyAllowed, false);
  assert.equal(requestPackage.manifestApprovalAllowed, false);
  assert.deepEqual(requestPackage.outputHardSpec, {
    width: 1024,
    height: 1024,
    pngMode: 'RGBA',
    colorSpace: 'sRGB',
    background: 'transparent',
    noTrim: true,
    noCrop: true,
    noResize: true,
    noCoordinateShift: true,
  });
  assert.equal(task.taskId, '2026-07-05-source-pose-rabbit-sleepwear-correct-v001-correct');
  assert.equal(task.generationRole, 'full-outfit-source-pose-regeneration');
  assert.equal(task.outputRole, 'pose-matched-full-character-dressed-source');
  assert.equal(task.operationType, 'full-outfit-source-pose-regeneration');
  assert.equal(task.imageSize, '1024x1024');
  assert.equal(task.transparentOutputRequired, true);
  assert.equal(task.outputPath, 'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png');
  assert.equal(task.candidateOutputPath, task.outputPath);
  assert.equal(
    task.sourcePoseCandidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(task.inputImages.length, 2);
  assert.deepEqual(task.inputImages.map((inputImage) => inputImage.role), [
    'style-and-outfit-identity-reference',
    'safe-neutral-opaque-geometry-authority',
  ]);
  assert.equal(task.inputImages[0].path, 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-correct.png');
  assert.equal(task.inputImages[0].textureAuthority, true);
  assert.equal(task.inputImages[0].outfitIdentityAuthority, true);
  assert.equal(task.inputImages[0].geometryAuthority, false);
  assert.equal(task.inputImages[0].editTarget, false);
  assert.equal(task.inputImages[0].pixelAuthority, false);
  assert.equal(task.inputImages[1].path, 'apps/web/public/live2d/study-companion/base/q-companion-base-correct.png');
  assert.equal(task.inputImages[1].geometryAuthority, true);
  assert.equal(task.inputImages[1].safeBodyReference, true);
  assert.equal(task.inputImages[1].nudeOrUndressedBaseGenerationAllowed, false);
  assert.match(task.positivePrompt, /pose-aligned dressed reference audit task/u);
  assert.match(task.positivePrompt, /Create a draft pose-aligned dressed reference candidate/u);
  assert.match(task.positivePrompt, /Image 2 geometry authority/u);
  assert.match(task.positivePrompt, /neutral opaque base/u);
  assert.match(task.positivePrompt, /never generate nude, undressed, underwear-only, transparent anatomy, or skin-detail body references/u);
  assert.match(task.positivePrompt, /may proceed to later extraction only when naturally visible front-worn pixels pass review/u);
  assert.match(task.positivePrompt, /Affected wardrobe slots appear only where naturally visible on the Image 2 dressed body/u);
  assert.match(task.positivePrompt, /Image 2 body pose remains the geometry authority even when slot visibility is low/u);
  assert.match(task.positivePrompt, /Natural pose and body overlap take priority over extraction visibility/u);
  assert.match(task.positivePrompt, /Character subject remains present/u);
  assert.match(task.positivePrompt, /visible face, hair, skin, hands, legs, and front-visible worn clothing/u);
  assert.match(task.positivePrompt, /Show front-facing worn surfaces only where naturally visible on the matched dressed pose/u);
  assert.match(task.positivePrompt, /pose-aligned dressed reference candidate, not a layer/u);
  assert.match(task.positivePrompt, /1024x1024 transparent PNG RGBA/u);
  assert.match(task.positivePrompt, /A later source-pixel extraction script will isolate same-coordinate clothing pixels after approval/u);
  assert.match(task.positivePrompt, /this output remains the full dressed character source candidate/u);
  assert.doesNotMatch(task.positivePrompt, /source-pixel extraction that removes the character/iu);
  assert.doesNotMatch(task.positivePrompt, /(^|\n)Remove the character subject|keep only the clothing and accessory layer|transparent wardrobe layer/iu);
  assert.match(task.negativePrompt, /nude body/u);
  assert.match(task.negativePrompt, /wardrobe layer output/u);
  assert.match(task.negativePrompt, /layout workaround preview/u);
  assert.doesNotMatch(task.negativePrompt, /character subject remains|skin pixels remain|hair pixels remain/iu);
  for (const forbiddenPattern of FORBIDDEN_SOURCE_POSE_PROMPT_VISUAL_CONCEPT_PATTERNS) {
    assert.doesNotMatch(`${task.positivePrompt}\n${task.negativePrompt}`, forbiddenPattern);
  }
  assert.equal(task.sourcePoseRegenerationContract.currentSourceImagePath, task.currentSourceImagePath);
  assert.equal(task.sourcePoseRegenerationContract.basePosePath, task.basePosePath);
  assert.equal(task.sourcePoseRegenerationContract.outputPath, task.outputPath);
  assert.deepEqual(task.sourcePoseRegenerationContract.extractionVisibility, {
    required: true,
    affectedSlots: ['bottom', 'top'],
    noForegroundOccludersOverAffectedSlots: true,
    occluderRemovalAllowedForSourcePoseRegeneration: true,
    wardrobeLayerOutputAllowed: false,
    productionCopyAllowed: false,
  });
  assert.equal(task.inputImages.some((inputImage) => inputImage.editTarget === true), false);
  assert.equal(task.inputImages.some((inputImage) => inputImage.pixelAuthority === true), false);
  assert.equal(task.wardrobeLayerOutputAllowed, false);
  assert.equal(task.wardrobeLayerExtractionAllowed, false);
  assert.equal(task.sourcePoseRegenerationContract.wardrobeLayerOutputAllowed, false);
  assert.equal(task.sourcePoseRegenerationContract.sourceFreeNonVisibleOpeningAllowed, false);
  assert.equal(task.sourcePoseSafetyPolicy.sourceFreeNonVisibleOpeningAllowed, false);
  assert.equal(task.sourcePoseSafetyPolicy.occludedStructureVisibleWhileWornAllowed, false);
  assert.equal(requestPackage.generationContract.wardrobeLayerExtractionAllowed, false);
  assert.equal(requestPackage.generationContract.sourcePixelExtractionAllowedAfterSourceApprovalOnly, true);
  assert.equal(task.postGenerationPipeline.nextStep, 'review-source-pose-candidate');
  assert.deepEqual(task.postGenerationGate.requiredChecks.includes('only front-facing naturally visible worn surfaces on the matched dressed character'), true);
  assert.equal(task.promptHash, `sha256:${createHash('sha256').update(task.positivePrompt).digest('hex')}`);
  assert.equal(task.negativePromptHash, `sha256:${createHash('sha256').update(task.negativePrompt).digest('hex')}`);
  assert.equal(requestPackage.packageHash, `sha256:${createHash('sha256').update(JSON.stringify(requestPackage.hashInputs)).digest('hex')}`);
});

test('carries critical wardrobe anchor checks into source pose prompts and request bodies', () => {
  const queueDocument = createQueueFixture();
  queueDocument.queueItems = [
    createQueueItemFixture({
      pose: 'cheer',
      sourceOutfitId: 'white-lolita',
      affectedItems: [
        { slot: 'shoes', itemId: 'black-mary-janes', label: '黑色圆头鞋' },
      ],
      criticalAnchorChecks: [
        {
          code: 'black-mary-janes-footLeft',
          slot: 'shoes',
          itemId: 'black-mary-janes',
          anchorId: 'footLeft',
          x: 430,
          y: 970,
          radius: 48,
          minimumMatchingPixelCount: 24,
          rgbMaximum: [95, 85, 80],
          alphaMinimum: 120,
        },
        {
          code: 'black-mary-janes-footRight',
          slot: 'shoes',
          itemId: 'black-mary-janes',
          anchorId: 'footRight',
          x: 654,
          y: 858,
          radius: 48,
          minimumMatchingPixelCount: 24,
          rgbMaximum: [95, 85, 80],
          alphaMinimum: 120,
        },
      ],
    }),
  ];

  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate: '2026-07-05',
    generatedAt: '2026-07-05T00:00:00.000Z',
  });
  const requestPackage = result.packages[0];
  const task = requestPackage.tasks[0];
  const requestBody = JSON.parse(JSON.stringify({
    body: {
      criticalAnchorChecks: task.criticalAnchorChecks,
      prompt: task.positivePrompt,
    },
  })).body;

  assert.deepEqual(requestPackage.criticalAnchorChecks, queueDocument.queueItems[0].criticalAnchorChecks);
  assert.deepEqual(task.criticalAnchorChecks, queueDocument.queueItems[0].criticalAnchorChecks);
  assert.deepEqual(task.sourcePoseRegenerationContract.criticalAnchorChecks, queueDocument.queueItems[0].criticalAnchorChecks);
  assert.deepEqual(requestBody.criticalAnchorChecks, queueDocument.queueItems[0].criticalAnchorChecks);
  assert.match(task.positivePrompt, /Critical wardrobe extraction anchors/u);
  assert.match(task.positivePrompt, /black-mary-janes-footLeft/u);
  assert.match(task.positivePrompt, /\(430, 970\)/u);
  assert.match(task.positivePrompt, /black-mary-janes-footRight/u);
  assert.match(task.positivePrompt, /\(654, 858\)/u);
  assert.match(task.positivePrompt, /approval check near canvas coordinate/u);
  assert.match(task.positivePrompt, /Anchors are validation-only checks; if naturally visible source pixels are insufficient, reject/u);
  assert.match(task.positivePrompt, /Outputs with target pixels outside these anchor radii must be rejected/u);
});

test('carries base alpha bbox constraints into source pose prompts and contracts', () => {
  const queueDocument = createQueueFixture();
  queueDocument.queueItems = [
    createQueueItemFixture({
      pose: 'cheer',
      sourceOutfitId: 'white-lolita',
      affectedItems: [
        {
          slot: 'bottom',
          itemId: 'frilled-skirt',
          label: '荷叶边裙',
          compatibility: {
            tolerancePx: 24,
            baseVisibleBBox: {
              minimumX: 216,
              minimumY: 19,
              maximumX: 727,
              maximumY: 1003,
            },
            fullOutfitVisibleBBox: {
              minimumX: 130,
              minimumY: 0,
              maximumX: 897,
              maximumY: 1008,
            },
          },
        },
      ],
    }),
  ];

  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate: '2026-07-05',
    generatedAt: '2026-07-05T00:00:00.000Z',
  });
  const task = result.packages[0].tasks[0];

  assert.match(task.positivePrompt, /Source pose alpha bbox authority/u);
  assert.match(task.positivePrompt, /base alpha bbox minimumX=216, minimumY=19, maximumX=727, maximumY=1003/u);
  assert.match(task.positivePrompt, /bbox tolerance 24 px/u);
  assert.match(task.positivePrompt, /Hair, skirt, headwear, limbs, shoes, transparent fringe, and antialias glow must stay inside this bbox tolerance/u);
  assert.deepEqual(task.sourcePoseRegenerationContract.sourcePoseAlphaBBox, {
    baseVisibleBBox: {
      minimumX: 216,
      minimumY: 19,
      maximumX: 727,
      maximumY: 1003,
    },
    tolerancePx: 24,
  });
  assert.deepEqual(task.postGenerationGate.sourcePoseAlphaBBox, task.sourcePoseRegenerationContract.sourcePoseAlphaBBox);
});

test('applies required native transparent generator mode after repeated output spec failures', () => {
  const queueDocument = createQueueFixture();
  queueDocument.queueItems = [
    createQueueItemFixture({
      pose: 'cheer',
      sourceOutfitId: 'white-lolita',
      affectedItems: [
        { slot: 'top', itemId: 'white-lolita', label: '白色洛丽塔' },
      ],
    }),
  ];

  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate: '2026-07-05',
    generatedAt: '2026-07-05T00:00:00.000Z',
    candidateReviewSummaryDocument: {
      summary: {
        requiredGeneratorModeChanges: [
          {
            sourceOutfitId: 'white-lolita',
            pose: 'cheer',
            attemptCount: 6,
            generatorOutputSpecBlockedAttemptCount: 6,
            requiredGeneratorModeNotHonoredAttemptCount: 1,
            nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
            latestReviewPath:
              'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/white-lolita-cheer-built-in-full-outfit-v006/source-pose-imagegen-candidate-review.json',
          },
        ],
      },
    },
  });
  const requestPackage = result.packages[0];
  const task = requestPackage.tasks[0];

  assert.equal(requestPackage.modelConfig.mode, 'native-1024x1024-transparent-png-rgba');
  assert.equal(requestPackage.modelConfig.switchGeneratorExecutorRequired, true);
  assert.equal(task.generatorModeRequirement, 'native-1024x1024-transparent-png-rgba');
  assert.deepEqual(task.generatorModeUpgrade, {
    reason: 'repeated-generator-output-spec-failures',
    attemptCount: 6,
    generatorOutputSpecBlockedAttemptCount: 6,
    requiredGeneratorModeNotHonoredAttemptCount: 1,
    switchGeneratorExecutorRequired: true,
    latestReviewPath:
      'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/white-lolita-cheer-built-in-full-outfit-v006/source-pose-imagegen-candidate-review.json',
  });
  assert.match(task.positivePrompt, /Required generator mode: native-1024x1024-transparent-png-rgba/u);
  assert.match(task.positivePrompt, /Switch generator executor before retrying/u);
  assert.match(task.positivePrompt, /Previous non-native image output path/u);
  assert.match(task.positivePrompt, /invalid as the next source candidate/u);
  assert.equal(result.summary.generatorModeUpgradeCount, 1);
  assert.equal(result.summary.executorSwitchRequiredCount, 1);
});

test('writes source-pose executor switch requests to an image edit endpoint', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'source-pose-endpoint-test-'),
  );
  const outputDirectory = path.join(temporaryDirectory, 'packages');
  const summaryPath = path.join(temporaryDirectory, 'summary.json');

  try {
    await mkdir(temporaryDirectory, { recursive: true });

    const queueDocument = createQueueFixture();
    queueDocument.queueItems = [
      createQueueItemFixture({
        pose: 'cheer',
        sourceOutfitId: 'white-lolita',
        affectedItems: [
          { slot: 'top', itemId: 'white-lolita', label: '白色洛丽塔' },
        ],
      }),
    ];
    const writeResult = await writeCompanionSourcePoseImagegenRequestPackages({
      queueDocument,
      outputDirectory,
      summaryPath,
      batchDate: '2026-07-05',
      generatedAt: '2026-07-05T00:00:00.000Z',
      candidateReviewSummaryDocument: {
        summary: {
          requiredGeneratorModeChanges: [
            {
              sourceOutfitId: 'white-lolita',
              pose: 'cheer',
              attemptCount: 7,
              generatorOutputSpecBlockedAttemptCount: 7,
              requiredGeneratorModeNotHonoredAttemptCount: 1,
              switchGeneratorExecutorRequired: true,
              nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
              latestReviewPath:
                'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/white-lolita-cheer-built-in-full-outfit-v007/source-pose-imagegen-candidate-review.json',
            },
          ],
        },
      },
    });
    const requestJsonlPath = path.join(path.dirname(writeResult.packagePaths[0]), 'requests.jsonl');
    const requestBody = JSON.parse((await readFile(requestJsonlPath, 'utf8')).trim());

    assert.equal(requestBody.method, 'POST');
    assert.equal(requestBody.url, '/v1/images/edits');
    assert.equal(requestBody.body.generatorModeRequirement, 'native-1024x1024-transparent-png-rgba');
    assert.equal(requestBody.body.generatorModeUpgrade.switchGeneratorExecutorRequired, true);
    assert.deepEqual(requestBody.body.sourcePoseImageEditEndpointContract, {
      requiredEndpoint: '/v1/images/edits',
      forbiddenEndpoint: '/v1/images/generations',
      requiredInputImageCount: 2,
      outputFormat: 'png',
      outputCanvas: '1024x1024',
      transparentBackgroundRequired: true,
      nativeTransparentRgbaRequired: true,
      rejectWhenEndpointUnavailable: true,
    });
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('writes native transparent source-pose requests to an image edit endpoint before executor switch is required', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'source-pose-native-endpoint-test-'),
  );
  const outputDirectory = path.join(temporaryDirectory, 'packages');
  const summaryPath = path.join(temporaryDirectory, 'summary.json');

  try {
    await mkdir(temporaryDirectory, { recursive: true });

    const queueDocument = createQueueFixture();
    queueDocument.queueItems = [
      createQueueItemFixture({
        pose: 'idle',
        sourceOutfitId: 'school-q',
        affectedItems: [
          { slot: 'top', itemId: 'school-q', label: '校园 Q 版' },
        ],
      }),
    ];
    const writeResult = await writeCompanionSourcePoseImagegenRequestPackages({
      queueDocument,
      outputDirectory,
      summaryPath,
      batchDate: '2026-07-05',
      generatedAt: '2026-07-05T00:00:00.000Z',
      candidateReviewSummaryDocument: {
        summary: {
          requiredGeneratorModeChanges: [
            {
              sourceOutfitId: 'school-q',
              pose: 'idle',
              attemptCount: 4,
              generatorOutputSpecBlockedAttemptCount: 3,
              requiredGeneratorModeNotHonoredAttemptCount: 0,
              switchGeneratorExecutorRequired: false,
              nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
              latestReviewPath:
                'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-green-v002/source-pose-imagegen-candidate-review.json',
            },
          ],
        },
      },
    });
    const requestJsonlPath = path.join(path.dirname(writeResult.packagePaths[0]), 'requests.jsonl');
    const requestBody = JSON.parse((await readFile(requestJsonlPath, 'utf8')).trim());
    const requestPackage = JSON.parse(await readFile(writeResult.packagePaths[0], 'utf8'));

    assert.equal(requestBody.url, '/v1/images/edits');
    assert.equal(requestBody.body.generatorModeRequirement, 'native-1024x1024-transparent-png-rgba');
    assert.equal(requestBody.body.generatorModeUpgrade.switchGeneratorExecutorRequired, false);
    assert.deepEqual(requestBody.body.sourcePoseImageEditEndpointContract, {
      requiredEndpoint: '/v1/images/edits',
      forbiddenEndpoint: '/v1/images/generations',
      requiredInputImageCount: 2,
      outputFormat: 'png',
      outputCanvas: '1024x1024',
      transparentBackgroundRequired: true,
      nativeTransparentRgbaRequired: true,
      rejectWhenEndpointUnavailable: true,
    });
    assert.equal(requestPackage.tasks[0].sourcePoseImageEditEndpointContract.requiredEndpoint, '/v1/images/edits');
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('prioritizes source pose packages by affected wardrobe item count', () => {
  const queueDocument = createQueueFixture();
  queueDocument.queueItems.push(
    createQueueItemFixture({
      pose: 'cheer',
      sourceOutfitId: 'white-lolita',
      affectedItems: [
        { slot: 'top', itemId: 'white-lolita', label: '白色洛丽塔' },
        { slot: 'bottom', itemId: 'frilled-skirt', label: '荷叶边裙' },
        { slot: 'headwear', itemId: 'frilled-headband', label: '荷叶边发箍' },
        { slot: 'necklace', itemId: 'frilled-choker', label: '荷叶边颈饰' },
      ],
    }),
    createQueueItemFixture({
      pose: 'correct',
      sourceOutfitId: 'cat-chef',
      affectedItems: [
        { slot: 'top', itemId: 'cat-chef', label: '猫耳厨娘' },
        { slot: 'bottom', itemId: 'chef-apron-skirt', label: '厨娘围裙裙' },
        { slot: 'headwear', itemId: 'chef-hat', label: '厨娘帽' },
      ],
    }),
  );

  const result = createCompanionSourcePoseImagegenRequestPackages({
    queueDocument,
    batchDate: '2026-07-05',
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(result.packages[0].sourceOutfitId, 'white-lolita');
  assert.equal(result.packages[0].pose, 'cheer');
  assert.deepEqual(result.packages.map((requestPackage) => requestPackage.priority.priorityRank), [1, 2, 3, 4]);
  assert.equal(result.packages[0].priority.affectedItemCount, 4);
  assert.equal(result.packages[0].priority.affectedSlotCount, 4);
  assert.equal(result.packages[0].priority.priorityScore, 4004);
  assert.equal(result.packages[1].sourceOutfitId, 'cat-chef');
  assert.equal(result.packages[1].priority.affectedItemCount, 3);
  assert.equal(result.packages[2].sourceOutfitId, 'rabbit-sleepwear');
  assert.equal(result.packages[2].pose, 'correct');
});

test('rejects source pose queue paths that point at production assets', () => {
  const queueDocument = createQueueFixture();
  queueDocument.queueItems[0].candidateOutputPath =
    'apps/web/public/live2d/study-companion/layers-production/top/rabbit-sleepwear/base/q-companion-correct.png';

  assert.throws(
    () =>
      createCompanionSourcePoseImagegenRequestPackages({
        queueDocument,
        batchDate: '2026-07-05',
      }),
    /candidateOutputPath must stay under docs\/superpowers\/audits\/source-pose-regeneration-candidates/u,
  );
});

test('rejects unsafe source outfit path segments without leaking the token', () => {
  const queueDocument = createQueueFixture();
  const secretToken = 'secret-token';
  queueDocument.queueItems[0].sourceOutfitId = `..%2F${secretToken}`;

  assert.throws(
    () =>
      createCompanionSourcePoseImagegenRequestPackages({
        queueDocument,
        batchDate: '2026-07-05',
      }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /sourceOutfitId must be a safe path segment/u);
      assert.equal(error.message.includes(secretToken), false);
      assert.equal(error.message.includes('..%2F'), false);

      return true;
    },
  );
});

test('writes package prompts, jsonl requests, and summary from the CLI', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'source-pose-package-test-'),
  );
  const queuePath = path.join(temporaryDirectory, 'queue.json');
  const candidateReviewSummaryPath = path.join(temporaryDirectory, 'candidate-review-summary.json');
  const outputDirectory = path.join(temporaryDirectory, 'packages');
  const summaryPath = path.join(temporaryDirectory, 'summary.json');

  try {
    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(queuePath, `${JSON.stringify(createQueueFixture(), null, 2)}\n`, 'utf8');
    await writeFile(candidateReviewSummaryPath, `${JSON.stringify({
      summary: {
        requiredGeneratorModeChanges: [
          {
            sourceOutfitId: 'rabbit-sleepwear',
            pose: 'correct',
            attemptCount: 4,
            generatorOutputSpecBlockedAttemptCount: 4,
            nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
            latestReviewPath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/rabbit-correct-v004/source-pose-imagegen-candidate-review.json',
          },
        ],
      },
    }, null, 2)}\n`, 'utf8');
    const writeResult = await writeCompanionSourcePoseImagegenRequestPackages({
      queueDocument: createQueueFixture(),
      outputDirectory,
      summaryPath,
      batchDate: '2026-07-05',
      generatedAt: '2026-07-05T00:00:00.000Z',
    });

    assert.equal(writeResult.packagePaths.length, 2);
    const writtenPackage = JSON.parse(await readFile(writeResult.packagePaths[0], 'utf8'));
    const packageDirectory = path.dirname(writeResult.packagePaths[0]);
    const positivePrompt = await readFile(path.join(packageDirectory, 'prompts', 'correct.positive.txt'), 'utf8');
    const requestJsonl = await readFile(path.join(packageDirectory, 'requests.jsonl'), 'utf8');
    const summary = JSON.parse(await readFile(summaryPath, 'utf8'));

    assert.equal(writtenPackage.batchId, '2026-07-05-source-pose-rabbit-sleepwear-correct-v001');
    assert.equal(
      writtenPackage.outputPath,
      'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
    );
    assert.match(positivePrompt, /pose-aligned dressed reference audit/u);
    assert.equal(JSON.parse(requestJsonl.trim()).custom_id, writtenPackage.tasks[0].taskId);
    assert.equal(summary.totalPackageCount, 2);
    assert.equal(summary.packages[0].requestJsonlPath.endsWith('/requests.jsonl'), true);

    const { stdout } = await execFileAsync('node', [
      fileURLToPath(SCRIPT_PATH),
      '--queue',
      queuePath,
      '--out-dir',
      outputDirectory,
      '--summary',
      summaryPath,
      '--candidate-review-summary',
      candidateReviewSummaryPath,
      '--batch-date',
      '2026-07-05',
    ]);
    const cliSummary = JSON.parse(stdout);
    const cliWrittenPackage = JSON.parse(await readFile(writeResult.packagePaths[0], 'utf8'));

    assert.equal(cliSummary.totalPackageCount, 2);
    assert.equal(cliSummary.totalTaskCount, 2);
    assert.equal(cliSummary.summaryPath.endsWith('/summary.json') || cliSummary.summaryPath.endsWith('\\summary.json'), true);
    assert.equal(cliWrittenPackage.modelConfig.mode, 'native-1024x1024-transparent-png-rgba');
    assert.equal(cliWrittenPackage.tasks[0].generatorModeRequirement, 'native-1024x1024-transparent-png-rgba');
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

function createQueueFixture() {
  return {
    generatedAt: '2026-07-05T00:00:00.000Z',
    sourceMapPath: 'docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    queueItems: [
      createQueueItemFixture({
        pose: 'correct',
        sourceOutfitId: 'rabbit-sleepwear',
        affectedItems: [
          { slot: 'bottom', itemId: 'rabbit-shorts', label: '兔耳短裤' },
          { slot: 'top', itemId: 'rabbit-sleepwear', label: '兔耳睡衣' },
        ],
      }),
      createQueueItemFixture({
        pose: 'thinking',
        sourceOutfitId: 'rabbit-sleepwear',
        affectedItems: [
          { slot: 'top', itemId: 'rabbit-sleepwear', label: '兔耳睡衣' },
        ],
      }),
    ],
  };
}

function createQueueItemFixture({
  affectedItems,
  criticalAnchorChecks = [],
  pose,
  sourceOutfitId,
}) {
  return {
    sourceOutfitId,
    pose,
    status: 'needs-pose-matched-full-outfit-source',
    currentSourceImagePath: `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${pose}.png`,
    basePosePath: `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`,
    candidateOutputPath: `docs/superpowers/audits/source-pose-regeneration-candidates/${sourceOutfitId}/q-companion-${pose}.png`,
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
    affectedItems: affectedItems.map((affectedItem) => ({
      ...affectedItem,
      compatibility: {
        pose,
        status: 'fail',
        tolerancePx: 96,
        maximumAbsoluteDelta: 140,
        reason: 'full-outfit-alpha-bbox-does-not-match-base-pose',
        ...(affectedItem.compatibility ?? {}),
      },
    })),
    criticalAnchorChecks,
    promptContract: {
      positivePrompt: 'pose-aligned dressed reference audit task. Create a draft pose-aligned dressed reference candidate; 不是衣物图层. Use neutral opaque base.',
      negativePrompt: 'nude body, standalone garment, CSS repair',
    },
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}
