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
  assert.match(executionPlan.executableTasks[0].positivePrompt, /Prompt idle/u);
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

async function writeBatchFixture(temporaryDirectory) {
  const batchFile = path.join(temporaryDirectory, 'batch.json');
  await writeFile(batchFile, `${JSON.stringify({
    outputHardSpec: {
      width: 1024,
      height: 1024,
      pngMode: 'RGBA',
    },
    positivePrompts: {
      idle: 'Prompt idle',
      thinking: 'Prompt thinking',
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
