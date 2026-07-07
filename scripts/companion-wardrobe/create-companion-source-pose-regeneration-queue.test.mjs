import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  createCompanionSourcePoseRegenerationQueue,
  writeCompanionSourcePoseRegenerationQueue,
} from './create-companion-source-pose-regeneration-queue.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-source-pose-regeneration-queue.mjs', import.meta.url);

test('groups failed source pose geometry by source outfit and pose', () => {
  const queueDocument = createCompanionSourcePoseRegenerationQueue({
    sourceMapDocument: createSourceMapFixture(),
    sourceMapPath: 'docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json',
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(queueDocument.summary.queueItemCount, 3);
  assert.equal(queueDocument.summary.sourceOutfitCount, 2);
  assert.equal(queueDocument.summary.affectedItemCount, 3);
  assert.equal(queueDocument.summary.failedItemPoseCount, 4);
  assert.equal(queueDocument.summary.passItemPoseCount, 2);
  assert.equal(queueDocument.summary.notInspectedItemPoseCount, 1);
  assert.equal(queueDocument.productionCopyAllowed, false);
  assert.equal(queueDocument.manifestApprovalAllowed, false);
  assert.equal(queueDocument.queueItems[0].sourceOutfitId, 'cat-chef');
  assert.equal(queueDocument.queueItems[0].pose, 'cheer');
  assert.deepEqual(queueDocument.queueItems[0].affectedItems.map((item) => item.itemId), ['cat-chef']);
  assert.equal(queueDocument.queueItems[1].sourceOutfitId, 'rabbit-sleepwear');
  assert.equal(queueDocument.queueItems[1].pose, 'correct');
  assert.deepEqual(queueDocument.queueItems[1].affectedItems.map((item) => `${item.slot}:${item.itemId}`), [
    'bottom:rabbit-shorts',
    'top:rabbit-sleepwear',
  ]);
  assert.equal(
    queueDocument.queueItems[1].currentSourceImagePath,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(
    queueDocument.queueItems[1].basePosePath,
    'apps/web/public/live2d/study-companion/base/q-companion-base-correct.png',
  );
  assert.equal(
    queueDocument.queueItems[1].candidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.match(queueDocument.queueItems[1].promptContract.positivePrompt, /full outfit source pose regeneration/u);
  assert.match(queueDocument.queueItems[1].promptContract.positivePrompt, /不是衣物图层/u);
  assert.match(queueDocument.queueItems[1].promptContract.positivePrompt, /neutral opaque base/u);
  assert.match(queueDocument.queueItems[1].promptContract.negativePrompt, /nude body/u);
  assert.match(queueDocument.queueItems[1].promptContract.negativePrompt, /CSS repair/u);
  assert.equal(queueDocument.queueItems[1].blockedExtractionAction, 'source-pixel-extraction');
  assert.equal(
    queueDocument.queueItems[1].retryAction,
    'regenerate-pose-matched-full-outfit-source-before-layer-extraction',
  );
  assert.equal(queueDocument.queueItems[1].productionCopyAllowed, false);
  assert.equal(queueDocument.queueItems[1].manifestApprovalAllowed, false);
});

test('skips failed poses without a mapped source outfit', () => {
  const queueDocument = createCompanionSourcePoseRegenerationQueue({
    sourceMapDocument: {
      summary: {
        poseGeometryCompatibilityPassCount: 0,
        poseGeometryCompatibilityFailCount: 1,
        poseGeometryCompatibilityNotInspectedCount: 0,
      },
      scope: { poses: ['idle'] },
      items: [
        createSourceMapItemFixture({
          itemId: 'golden-placeholder-top',
          slot: 'top',
          sourceOutfitId: null,
          poseStatuses: { idle: 'fail' },
        }),
      ],
    },
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(queueDocument.summary.queueItemCount, 0);
  assert.equal(queueDocument.summary.skippedMissingSourceOutfitItemPoseCount, 1);
  assert.deepEqual(queueDocument.queueItems, []);
});

test('rejects unsafe source outfit path segments without leaking the token', () => {
  const secretToken = 'secret-token';

  assert.throws(
    () =>
      createCompanionSourcePoseRegenerationQueue({
        sourceMapDocument: {
          scope: { poses: ['idle'] },
          items: [
            createSourceMapItemFixture({
              itemId: 'rabbit-sleepwear',
              slot: 'top',
              sourceOutfitId: `..%2F${secretToken}`,
              poseStatuses: { idle: 'fail' },
            }),
          ],
        },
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

test('writes the queue file and prints parseable CLI JSON', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'companion-source-pose-queue-test-'),
  );
  const sourceMapPath = path.join(temporaryDirectory, 'source-map.json');
  const outputPath = path.join(temporaryDirectory, 'queue.json');

  try {
    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(sourceMapPath, `${JSON.stringify(createSourceMapFixture(), null, 2)}\n`, 'utf8');

    const writeResult = await writeCompanionSourcePoseRegenerationQueue({
      sourceMapDocument: createSourceMapFixture(),
      outputPath,
      sourceMapPath,
      generatedAt: '2026-07-05T00:00:00.000Z',
    });
    const writtenQueue = JSON.parse(await readFile(writeResult.outputPath, 'utf8'));

    assert.equal(writtenQueue.summary.queueItemCount, 3);

    const { stdout } = await execFileAsync('node', [
      fileURLToPath(SCRIPT_PATH),
      '--source-map',
      sourceMapPath,
      '--out',
      outputPath,
    ]);
    const cliSummary = JSON.parse(stdout);

    assert.equal(cliSummary.queueItemCount, 3);
    assert.equal(cliSummary.sourceOutfitCount, 2);
    assert.equal(cliSummary.outputPath.endsWith('/queue.json') || cliSummary.outputPath.endsWith('\\queue.json'), true);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

function createSourceMapFixture() {
  return {
    summary: {
      poseGeometryCompatibilityPassCount: 2,
      poseGeometryCompatibilityFailCount: 4,
      poseGeometryCompatibilityNotInspectedCount: 1,
    },
    scope: {
      poses: ['idle', 'correct', 'cheer', 'thinking'],
    },
    items: [
      createSourceMapItemFixture({
        itemId: 'rabbit-sleepwear',
        slot: 'top',
        label: '兔耳睡衣',
        sourceOutfitId: 'rabbit-sleepwear',
        poseStatuses: {
          idle: 'pass',
          correct: 'fail',
          cheer: 'not-inspected',
          thinking: 'fail',
        },
      }),
      createSourceMapItemFixture({
        itemId: 'rabbit-shorts',
        slot: 'bottom',
        label: '兔耳短裤',
        sourceOutfitId: 'rabbit-sleepwear',
        poseStatuses: {
          idle: 'pass',
          correct: 'fail',
        },
      }),
      createSourceMapItemFixture({
        itemId: 'cat-chef',
        slot: 'top',
        label: '猫咪厨师服',
        sourceOutfitId: 'cat-chef',
        poseStatuses: {
          cheer: 'fail',
        },
      }),
    ],
  };
}

function createSourceMapItemFixture({
  itemId,
  label = itemId,
  poseStatuses,
  slot,
  sourceOutfitId,
}) {
  return {
    itemId,
    slot,
    label,
    sourceOutfitId,
    approvalStatus: 'draft',
    sourceMode: 'draft',
    poses: Object.entries(poseStatuses).map(([pose, status]) => ({
      pose,
      fullOutfitSource: {
        path: sourceOutfitId
          ? `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${pose}.png`
          : null,
      },
      basePose: {
        path: `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`,
      },
      poseGeometryCompatibility: createCompatibilityFixture({ pose, status }),
    })),
  };
}

function createCompatibilityFixture({ pose, status }) {
  return {
    pose,
    status,
    tolerancePx: 96,
    maximumAbsoluteDelta: status === 'fail' ? 140 : 12,
    bboxDelta: status === 'fail'
      ? { minimumX: -40, minimumY: 8, maximumX: 140, maximumY: 16 }
      : { minimumX: 4, minimumY: 4, maximumX: 8, maximumY: 8 },
    baseVisibleBBox: { minimumX: 330, minimumY: 16, maximumX: 682, maximumY: 998 },
    fullOutfitVisibleBBox: { minimumX: 290, minimumY: 24, maximumX: 822, maximumY: 1014 },
    reason: status === 'fail'
      ? 'full-outfit-alpha-bbox-does-not-match-base-pose'
      : null,
  };
}
