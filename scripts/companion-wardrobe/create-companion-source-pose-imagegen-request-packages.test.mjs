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

test('creates wardrobe layer edit request packages from confirmed dressed source pose queue items', () => {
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
  assert.equal(requestPackage.operationType, 'source-pose-wardrobe-layer-edit');
  assert.equal(
    requestPackage.sourcePoseCandidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(
    requestPackage.candidateOutputPath,
    'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(requestPackage.outputPath, requestPackage.candidateOutputPath);
  assert.equal(requestPackage.outputPath.includes('/source-pose-regeneration-candidates/'), false);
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
  assert.equal(task.generationRole, 'source-pose-wardrobe-layer-edit');
  assert.equal(task.outputRole, 'same-pose-transparent-wardrobe-layer');
  assert.equal(task.operationType, 'source-pose-wardrobe-layer-edit');
  assert.equal(task.imageSize, '1024x1024');
  assert.equal(task.transparentOutputRequired, true);
  assert.equal(task.outputPath, 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/rabbit-sleepwear/q-companion-correct.png');
  assert.equal(task.candidateOutputPath, task.outputPath);
  assert.equal(
    task.sourcePoseCandidateOutputPath,
    'docs/superpowers/audits/source-pose-regeneration-candidates/rabbit-sleepwear/q-companion-correct.png',
  );
  assert.equal(task.inputImages.length, 2);
  assert.deepEqual(task.inputImages.map((inputImage) => inputImage.role), [
    'confirmed-dressed-source-edit-target',
    'baseline-geometry-reference',
  ]);
  assert.equal(task.inputImages[0].path, 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-correct.png');
  assert.equal(task.inputImages[0].textureAuthority, true);
  assert.equal(task.inputImages[0].geometryAuthority, true);
  assert.equal(task.inputImages[0].editTarget, true);
  assert.equal(task.inputImages[0].pixelAuthority, true);
  assert.equal(task.inputImages[1].path, 'apps/web/public/live2d/study-companion/base/q-companion-base-correct.png');
  assert.equal(task.inputImages[1].geometryAuthority, true);
  assert.equal(task.inputImages[1].safeBodyReference, true);
  assert.equal(task.inputImages[1].nudeOrUndressedBaseGenerationAllowed, false);
  assert.match(task.positivePrompt, /image-to-image edit/u);
  assert.match(task.positivePrompt, /confirmed full dressed source image/u);
  assert.match(task.positivePrompt, /remove the character subject/u);
  assert.match(task.positivePrompt, /keep only the clothing and accessory layer/u);
  assert.match(task.positivePrompt, /do not repaint, reinterpret, redesign, or regenerate the outfit/u);
  assert.match(task.positivePrompt, /preserve clothing texture, pose, perspective, folds, wrinkles, seams, trims, shadows, highlights, and accessories exactly/u);
  assert.match(task.positivePrompt, /no invented back collar, back sleeve opening, rear garment panel, or backside structure/u);
  assert.match(task.positivePrompt, /1024x1024 transparent PNG RGBA/u);
  assert.doesNotMatch(task.positivePrompt, /Generate a pose-matched full-character dressed source PNG|not an isolated garment|not a wardrobe layer/iu);
  assert.match(task.negativePrompt, /nude body/u);
  assert.match(task.negativePrompt, /new full-character generation/u);
  assert.match(task.negativePrompt, /invented back collar/u);
  assert.match(task.negativePrompt, /rear garment structure hallucination/u);
  assert.match(task.negativePrompt, /CSS repair/u);
  assert.equal(task.sourceImageEditContract.inputEditTargetPath, task.currentSourceImagePath);
  assert.equal(task.sourceImageEditContract.preserveSourcePixelsOutsideCharacterRemoval, true);
  assert.equal(task.sourcePixelPolicy.noBacksideHallucination, true);
  assert.equal(task.inputImages.some((inputImage) => inputImage.editTarget === true), true);
  assert.equal(task.inputImages.some((inputImage) => inputImage.pixelAuthority === true), true);
  assert.equal(requestPackage.generationContract.wardrobeLayerExtractionAllowed, true);
  assert.equal(requestPackage.generationContract.sourcePixelExtractionAllowedAfterSourceApprovalOnly, false);
  assert.equal(task.postGenerationPipeline.nextStep, 'review-transparent-wardrobe-layer-candidate');
  assert.equal(task.promptHash, `sha256:${createHash('sha256').update(task.positivePrompt).digest('hex')}`);
  assert.equal(task.negativePromptHash, `sha256:${createHash('sha256').update(task.negativePrompt).digest('hex')}`);
  assert.equal(requestPackage.packageHash, `sha256:${createHash('sha256').update(JSON.stringify(requestPackage.hashInputs)).digest('hex')}`);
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
  const outputDirectory = path.join(temporaryDirectory, 'packages');
  const summaryPath = path.join(temporaryDirectory, 'summary.json');

  try {
    await mkdir(temporaryDirectory, { recursive: true });
    await writeFile(queuePath, `${JSON.stringify(createQueueFixture(), null, 2)}\n`, 'utf8');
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
      'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/rabbit-sleepwear/q-companion-correct.png',
    );
    assert.match(positivePrompt, /image-to-image edit/u);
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
      '--batch-date',
      '2026-07-05',
    ]);
    const cliSummary = JSON.parse(stdout);

    assert.equal(cliSummary.totalPackageCount, 2);
    assert.equal(cliSummary.totalTaskCount, 2);
    assert.equal(cliSummary.summaryPath.endsWith('/summary.json') || cliSummary.summaryPath.endsWith('\\summary.json'), true);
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
      },
    })),
    promptContract: {
      positivePrompt: 'full outfit source pose regeneration task. Generate a pose-matched full-character dressed source PNG; 不是衣物图层. Use neutral opaque base.',
      negativePrompt: 'nude body, standalone garment, CSS repair',
    },
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}
