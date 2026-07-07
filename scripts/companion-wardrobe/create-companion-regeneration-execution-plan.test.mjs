import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createCompanionRegenerationExecutionPlan } from './create-companion-regeneration-execution-plan.mjs';

test('does not create executable image generation tasks while the generation lock is active', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory);
  const summary = createSummaryFixture({ batchFile });

  const executionPlan = await createCompanionRegenerationExecutionPlan({
    summary,
    projectRoot: temporaryDirectory,
  });

  assert.equal(executionPlan.status, 'locked');
  assert.equal(executionPlan.executableTaskCount, 0);
  assert.equal(executionPlan.lockedItemCount, 1);
  assert.equal(executionPlan.generationLock.requiredAuthorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
  assert.deepEqual(executionPlan.lockedItems[0].blockedActions, [
    'built-in-image-gen-retry',
    'production-copy',
    'manifest-approval',
  ]);
});

test('creates failed-pose tasks only after native source-image edit mode is present', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory);
  const summary = createSummaryFixture({ batchFile });

  const executionPlan = await createCompanionRegenerationExecutionPlan({
    summary,
    authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
    projectRoot: temporaryDirectory,
  });

  assert.equal(executionPlan.status, 'ready-for-authorized-generator');
  assert.equal(executionPlan.generationLock.requiredAuthorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
  assert.equal(executionPlan.executableTaskCount, 2);
  assert.equal(executionPlan.lockedItemCount, 0);
  assert.deepEqual(
    executionPlan.executableTasks.map((task) => task.pose),
    ['idle', 'thinking'],
  );
  assert.equal(executionPlan.executableTasks[0].productionWriteAllowed, false);
  assert.equal(executionPlan.executableTasks[0].mustFitCheckBeforeProduction, true);
  assert.equal(executionPlan.executableTasks[0].sourceOutfit, 'rabbit-sleepwear');
  assert.equal(
    executionPlan.executableTasks[0].sourceImagePath,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
  );
  assert.equal(executionPlan.executableTasks[0].inputImages[0].inputRole, 'source-image-edit-input');
  assert.equal(
    executionPlan.executableTasks[0].inputImages[0].path,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
  );
  assert.equal(executionPlan.executableTasks[0].generatorModeRequirement, 'native-image-edit-source-pixel-extraction');
  assert.equal(executionPlan.executableTasks[0].operationType, 'source-image-edit');
  assert.equal(executionPlan.executableTasks[0].sourceImageEditContract.pixelAdditionAllowed, false);
  assert.equal(executionPlan.executableTasks[0].sourceImageEditContract.generatedClothingPixelsAllowed, false);
  assert.equal(executionPlan.executableTasks[0].sourceImageEditContract.hiddenPixelInpaintingAllowed, false);
  assert.equal(executionPlan.executableTasks[0].sourcePixelPolicy.segmentationOnlyNotGeneration, true);
  assert.equal(executionPlan.executableTasks[0].sourcePixelPolicy.sourceClothingPixelsOnly, true);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /Direct image-to-image edit only/u);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /delete-to-transparent mask/u);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /source-image-mismatch/u);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /source-edit-not-supported/u);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /hidden back collar/u);
  assert.match(executionPlan.executableTasks[0].positivePrompt, /rear sleeve cuff/u);
});

test('keeps the plan locked when a generic fallback generator mode is supplied', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory);
  const summary = createSummaryFixture({ batchFile });

  const executionPlan = await createCompanionRegenerationExecutionPlan({
    summary,
    authorizedGeneratorMode: 'cli-or-api-fallback',
    projectRoot: temporaryDirectory,
  });

  assert.equal(executionPlan.status, 'locked');
  assert.equal(executionPlan.executableTaskCount, 0);
});

test('keeps the plan locked when upstream lock is missing but native edit mode is absent', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory);
  const summary = createSummaryFixture({ batchFile });
  summary.generationLock.locked = false;
  summary.generationLock.authorizedGeneratorMode = null;
  summary.generationLock.reason = null;
  summary.generationLock.blockedActions = [];

  const executionPlan = await createCompanionRegenerationExecutionPlan({
    summary,
    projectRoot: temporaryDirectory,
  });

  assert.equal(executionPlan.status, 'locked');
  assert.equal(executionPlan.executableTaskCount, 0);
  assert.equal(executionPlan.generationLock.requiredAuthorizedGeneratorMode, 'native-image-edit-source-pixel-extraction');
  assert.match(executionPlan.generationLock.reason, /native source-image edit generator mode is required/u);
});

test('rejects executable tasks when legacy prompts do not contain source-image edit constraints', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory, {
    positivePrompts: {
      idle: 'Prompt idle',
      thinking: createSourceImageEditPromptFixture('thinking'),
    },
  });
  const summary = createSummaryFixture({ batchFile });

  await assert.rejects(
    () => createCompanionRegenerationExecutionPlan({
      summary,
      authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
      projectRoot: temporaryDirectory,
    }),
    /positive prompt is missing source-image edit constraints/u,
  );
});

test('rejects executable tasks when prompt omits strict source-pixel cutout constraints', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-execution-plan-'));
  const batchFile = await writeBatchFixture(temporaryDirectory, {
    positivePrompts: {
      idle: [
        'Pose: idle.',
        'Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.',
        'Execution must be direct image-to-image source edit with a delete-to-transparent mask on the full-outfit source PNG.',
        'If the source image is not pose-matched, stop with rejection status source-image-mismatch and produce no image.',
        'If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image.',
        'Body, neck, arm, sleeve, waist, hair, hand, and body removal areas are alpha holes, not openings of a hollow garment.',
      ].join('\n'),
    },
  });
  const summary = createSummaryFixture({ batchFile });

  await assert.rejects(
    () => createCompanionRegenerationExecutionPlan({
      summary,
      authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
      projectRoot: temporaryDirectory,
    }),
    /positive prompt is missing source-image edit constraints/u,
  );
});

async function writeBatchFixture(temporaryDirectory, overrides = {}) {
  const batchFile = path.join(temporaryDirectory, 'batch.json');
  await writeFile(batchFile, `${JSON.stringify({
    outputHardSpec: {
      width: 1024,
      height: 1024,
      pngMode: 'RGBA',
    },
    positivePrompts: {
      idle: createSourceImageEditPromptFixture('idle'),
      thinking: createSourceImageEditPromptFixture('thinking'),
      ...(overrides.positivePrompts ?? {}),
    },
    negativePrompt: 'No body',
    promptHashes: {
      positivePrompts: {
        idle: 'sha256:idle',
        thinking: 'sha256:thinking',
      },
    },
    verificationContract: {
      poses: {
        idle: { fitMaskId: 'top-fit' },
        thinking: { fitMaskId: 'top-fit' },
      },
    },
  }, null, 2)}\n`, 'utf8');

  return 'batch.json';
}

function createSourceImageEditPromptFixture(pose) {
  return [
    `Pose: ${pose}.`,
    'Single input contract: Image 1 is the edit target, not a reference image.',
    'Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.',
    'Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.',
    'Execution must be direct image-to-image source edit with a delete-to-transparent mask on the full-outfit source PNG.',
    'Executor action is mask-and-copy only: create an alpha matte from Image 1, copy allowed target-slot RGBA pixels from the exact same (x,y) coordinates, and set every other pixel to alpha 0.',
    'Every non-transparent output pixel must be sampled from the same coordinate of Image 1.',
    'Sparse source-visible fragments with transparent holes are correct; do not close holes or polish fragments into a standalone product.',
    'If any opening would need a hidden back rim, rear cuff, inner tube, collar interior, or backside pixel, leave transparent alpha or reject.',
    'Visible front pixels do not authorize hidden back collar, rear sleeve cuff, sleeve interiors, or backside fabric.',
    'If the source image is not pose-matched, stop with rejection status source-image-mismatch and produce no image.',
    'If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image.',
    'Body, neck, arm, sleeve, waist, hair, hand, and body removal areas are alpha holes, not openings of a hollow garment.',
  ].join('\n');
}

function createSummaryFixture({ batchFile }) {
  return {
    totalBatchCount: 1,
    generationLock: {
      locked: true,
      authorizedGeneratorMode: null,
      requiredAuthorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
      reason: 'built-in image generation has reached the repeated generator-output-spec failure threshold',
      blockedActions: [
        'built-in-image-gen-retry',
        'production-copy',
        'manifest-approval',
      ],
    },
    batches: [
      {
        batchId: '2026-07-03-top-rabbit-sleepwear-regenerate-v001',
        batchFile,
        slot: 'top',
        item: 'rabbit-sleepwear',
        partRole: 'base',
        poses: ['idle', 'correct', 'cheer', 'thinking'],
        failedPoses: ['idle', 'thinking'],
        retryAction: 'regenerate-with-forbidden-skin-negative-prompt-and-mask-reference',
        outputPaths: {
          idle: 'apps/web/public/live2d/study-companion/layers-imagegen/top/rabbit-sleepwear/base/q-companion-idle.png',
          thinking: 'apps/web/public/live2d/study-companion/layers-imagegen/top/rabbit-sleepwear/base/q-companion-thinking.png',
        },
        sourceOutfit: 'rabbit-sleepwear',
        sourceImagePaths: {
          idle: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
          thinking: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
        },
        inputImages: {
          idle: [
            {
              id: 'full-outfit-source',
              inputRole: 'source-image-edit-input',
              path: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
            },
          ],
          thinking: [
            {
              id: 'full-outfit-source',
              inputRole: 'source-image-edit-input',
              path: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-thinking.png',
            },
          ],
        },
      },
    ],
  };
}
