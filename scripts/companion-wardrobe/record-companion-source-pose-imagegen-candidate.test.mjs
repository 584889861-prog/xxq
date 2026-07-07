import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  recordCompanionSourcePoseImagegenCandidate,
} from './record-companion-source-pose-imagegen-candidate.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR = 2;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const PNG_TRUECOLOR_CHANNEL_COUNT = 3;
const PNG_RGBA_CHANNEL_COUNT = 4;

test('records a source-pose RGB chroma-key output as a failed hard gate without writing the candidate path', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-rgb-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-school-q-idle-v001',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'school-q-idle-built-in-full-outfit-v001',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );
  const candidateOutputPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-wardrobe-layer-candidates',
    'school-q',
    'q-companion-idle.png',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1254,
    height: 1254,
    colorType: PNG_COLOR_TYPE_TRUECOLOR,
    rgb: [0, 255, 0],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture(), null, 2)}\n`, 'utf8');

  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.blockingCategory, 'blocked-by-generator-output-spec');
  assert.equal(review.productionCopyAllowed, false);
  assert.equal(review.manifestApprovalAllowed, false);
  assert.equal(review.candidateOutputWriteAllowed, false);
  assert.equal(review.wardrobeLayerExtractionAllowed, false);
  assert.deepEqual(review.errorCodes, [
    'canvas-size-mismatch',
    'missing-alpha-channel',
    'png-mode-not-rgba',
    'chroma-key-background',
  ]);
  assert.deepEqual(review.expected, {
    width: 1024,
    height: 1024,
    pngMode: 'RGBA',
    alpha: true,
    background: 'transparent',
  });
  assert.deepEqual(review.actual, {
    width: 1254,
    height: 1254,
    bitDepth: 8,
    colorType: 2,
    hasAlpha: false,
  });
  assert.deepEqual(review.outputHardSpecEvidence, {
    status: 'fail',
    firstBlockingStage: 'output-hard-spec',
    expectedCanvas: '1024x1024',
    actualCanvas: '1254x1254',
    expectedPngMode: 'RGBA',
    actualPngMode: 'RGB',
    expectedAlpha: true,
    actualHasAlpha: false,
    resizeCropOrTransformRepairAllowed: false,
    retryRequired: true,
    candidateReviewMayContinue: false,
    failedChecks: [
      'canvas-size-mismatch',
      'missing-alpha-channel',
      'png-mode-not-rgba',
    ],
  });
  assert.deepEqual(review.generatorOutputSpecBlocker, {
    status: 'blocked-by-generator-output-spec',
    expectedCanvas: '1024x1024',
    actualCanvas: '1254x1254',
    expectedPngMode: 'RGBA',
    actualPngMode: 'RGB',
    expectedAlpha: true,
    actualHasAlpha: false,
    failedChecks: [
      'canvas-size-mismatch',
      'missing-alpha-channel',
      'png-mode-not-rgba',
    ],
    retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
    resizeCropOrTransformRepairAllowed: false,
  });
  assert.equal(review.sourceOutfitId, 'school-q');
  assert.equal(review.pose, 'idle');
  assert.equal(review.requestPackagePath, 'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/request-package.json');
  assert.equal(review.sourcePoseCandidateOutputPath, 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png');
  assert.equal(review.candidateOutputPath, 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/school-q/q-companion-idle.png');
  assert.equal(review.workspaceSourcePath, 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-v001/source.png');
  assert.equal(review.sourceGeneratedPath, path.basename(generatedSourcePath));
  assert.equal(review.chromaKeyEvidence.keyColor, '#00ff00');
  assert.equal(review.chromaKeyEvidence.borderPixelCount > 0, true);
  assert.equal(review.chromaKeyEvidence.matchingBorderPixelRatio, 1);
  assert.match(review.nextAction, /blocked-by-generator-output-spec/u);
  assert.match(review.nextAction, /native 1024x1024 transparent PNG RGBA/u);

  await assert.rejects(() => readFile(candidateOutputPath), /ENOENT/u);
  assert.deepEqual(
    await readFile(path.join(outputDirectory, 'source.png')),
    await readFile(generatedSourcePath),
  );

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.status, 'blocked-by-generator-output-spec');
  assert.equal(summary.summary.generatorOutputSpecBlockedCandidateCount, 1);
  assert.equal(summary.candidateReviews.length, 1);
  assert.equal(summary.candidateReviews[0].blockingCategory, 'blocked-by-generator-output-spec');
  assert.deepEqual(summary.candidateReviews[0].generatorOutputSpecBlocker, review.generatorOutputSpecBlocker);
  assert.equal(summary.candidateReviews[0].reviewPath, 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-v001/source-pose-imagegen-candidate-review.json');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, review.errorCodes);
});

test('keeps latest source-pose summary entry while preserving attempt history for the same outfit and pose', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-alpha-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-school-q-idle-v002',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'school-q-idle-built-in-v002',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1024,
    height: 1024,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    rgb: [255, 0, 0],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture({
    batchId: '2026-07-05-source-pose-school-q-idle-v002',
    candidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
  }), null, 2)}\n`, 'utf8');
  await writeFile(summaryPath, `${JSON.stringify({
    schemaVersion: 1,
    generatedAt: '2026-07-05T08:00:00.000Z',
    status: 'blocked',
    candidateReviewAttempts: [
      {
        generatedAt: '2026-07-05T08:00:00.000Z',
        sourceOutfitId: 'school-q',
        pose: 'idle',
        status: 'failed-hard-gate',
        blockingCategory: 'blocked-by-generator-output-spec',
        errorCodes: ['canvas-size-mismatch'],
        candidateOutputWriteAllowed: false,
        productionCopyAllowed: false,
        manifestApprovalAllowed: false,
        reviewPath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v001/source-pose-imagegen-candidate-review.json',
        workspaceSourcePath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v001/source.png',
        requestPackagePath: 'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/request-package.json',
        sourcePoseCandidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        candidateOutputPath: 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/school-q/q-companion-idle.png',
      },
    ],
    candidateReviews: [
      {
        generatedAt: '2026-07-05T08:00:00.000Z',
        sourceOutfitId: 'school-q',
        pose: 'idle',
        status: 'failed-hard-gate',
        blockingCategory: 'blocked-by-generator-output-spec',
        errorCodes: ['canvas-size-mismatch'],
        candidateOutputWriteAllowed: false,
        productionCopyAllowed: false,
        manifestApprovalAllowed: false,
        reviewPath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v001/source-pose-imagegen-candidate-review.json',
        workspaceSourcePath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v001/source.png',
        requestPackagePath: 'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/request-package.json',
        sourcePoseCandidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        candidateOutputPath: 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/school-q/q-companion-idle.png',
      },
    ],
  }, null, 2)}\n`, 'utf8');

  await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews.length, 1);
  assert.equal(summary.candidateReviewAttempts.length, 2);
  assert.equal(summary.summary.candidateReviewCount, 1);
  assert.equal(summary.summary.candidateReviewAttemptCount, 2);
  assert.equal(summary.summary.generatorOutputSpecBlockedAttemptCount, 1);
  assert.equal(summary.candidateReviews[0].reviewPath, 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json');
  assert.equal(summary.candidateReviews[0].candidateOutputPath, 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png');
  assert.deepEqual(summary.sourcePoseAttemptStats, [
    {
      sourceOutfitId: 'school-q',
      pose: 'idle',
      attemptCount: 2,
      blockedAttemptCount: 2,
      generatorOutputSpecBlockedAttemptCount: 1,
      requiredGeneratorModeNotHonoredAttemptCount: 0,
      sourcePoseGeometryBlockedAttemptCount: 1,
      latestStatus: 'failed-hard-gate',
      latestReviewPath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
      retrySameGeneratorWithoutNativeSpecChangeAllowed: true,
      nextRequiredGeneratorMode: null,
    },
  ]);
});

test('marks repeated generator-output-spec failures as requiring a native transparent generator mode', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-repeat-output-spec-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-white-lolita-cheer-v003',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'white-lolita-cheer-built-in-full-outfit-v003',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1254,
    height: 1254,
    colorType: PNG_COLOR_TYPE_TRUECOLOR,
    rgb: [255, 255, 255],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture({
    batchId: '2026-07-05-source-pose-white-lolita-cheer-v003',
    candidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/white-lolita/q-companion-cheer.png',
  }), null, 2)}\n`, 'utf8');
  await writeFile(summaryPath, `${JSON.stringify({
    schemaVersion: 1,
    generatedAt: '2026-07-05T08:00:00.000Z',
    status: 'blocked-by-generator-output-spec',
    candidateReviewAttempts: [
      createOutputSpecAttemptFixture({
        generatedAt: '2026-07-05T08:00:00.000Z',
        version: 'v001',
      }),
      createOutputSpecAttemptFixture({
        generatedAt: '2026-07-05T08:30:00.000Z',
        version: 'v002',
      }),
    ],
    candidateReviews: [
      createOutputSpecAttemptFixture({
        generatedAt: '2026-07-05T08:30:00.000Z',
        version: 'v002',
      }),
    ],
  }, null, 2)}\n`, 'utf8');

  await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));

  assert.equal(summary.summary.candidateReviewAttemptCount, 3);
  assert.equal(summary.summary.generatorOutputSpecBlockedAttemptCount, 3);
  assert.equal(summary.summary.repeatedGeneratorOutputSpecBlockedPoseCount, 1);
  assert.equal(summary.sourcePoseAttemptStats[0].sourceOutfitId, 'school-q');
  assert.equal(summary.sourcePoseAttemptStats[0].pose, 'idle');
  assert.equal(summary.sourcePoseAttemptStats[0].generatorOutputSpecBlockedAttemptCount, 3);
  assert.equal(summary.sourcePoseAttemptStats[0].retrySameGeneratorWithoutNativeSpecChangeAllowed, false);
  assert.equal(summary.sourcePoseAttemptStats[0].nextRequiredGeneratorMode, 'native-1024x1024-transparent-png-rgba');
});

test('marks native transparent generator mode as not honored when upgraded requests still fail output spec', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-native-mode-not-honored-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-white-lolita-cheer-v001',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'white-lolita-cheer-built-in-full-outfit-v007',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1254,
    height: 1254,
    colorType: PNG_COLOR_TYPE_TRUECOLOR,
    rgb: [255, 255, 255],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify({
    ...createRequestPackageFixture({
      batchId: '2026-07-05-source-pose-white-lolita-cheer-v001',
      candidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/white-lolita/q-companion-cheer.png',
    }),
    generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
    modelConfig: {
      mode: 'native-1024x1024-transparent-png-rgba',
      requiredNativeTransparentOutput: true,
      previousGeneratorOutputSpecFailureCount: 6,
    },
    generatorModeUpgrade: {
      reason: 'repeated-generator-output-spec-failures',
      attemptCount: 6,
      generatorOutputSpecBlockedAttemptCount: 6,
      latestReviewPath: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/white-lolita-cheer-built-in-full-outfit-v006/source-pose-imagegen-candidate-review.json',
    },
  }, null, 2)}\n`, 'utf8');

  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.blockingCategory, 'blocked-by-generator-output-spec');
  assert.deepEqual(review.errorCodes, [
    'canvas-size-mismatch',
    'missing-alpha-channel',
    'png-mode-not-rgba',
    'required-generator-mode-not-honored',
  ]);
  assert.deepEqual(review.requiredGeneratorModeNotHonored, {
    status: 'required-generator-mode-not-honored',
    requiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
    blockingCategory: 'blocked-by-generator-output-spec',
    expectedCanvas: '1024x1024',
    actualCanvas: '1254x1254',
    expectedPngMode: 'RGBA',
    actualPngMode: 'RGB',
    expectedAlpha: true,
    actualHasAlpha: false,
    failedChecks: [
      'canvas-size-mismatch',
      'missing-alpha-channel',
      'png-mode-not-rgba',
    ],
    retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
    switchGeneratorExecutorRequired: true,
    resizeCropAlphaRepairAllowed: false,
  });

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.summary.requiredGeneratorModeNotHonoredCandidateCount, 1);
  assert.equal(summary.summary.requiredGeneratorModeNotHonoredAttemptCount, 1);
  assert.equal(summary.candidateReviews[0].requiredGeneratorModeNotHonored.status, 'required-generator-mode-not-honored');
  assert.equal(summary.sourcePoseAttemptStats[0].requiredGeneratorModeNotHonoredAttemptCount, 1);
});

test('rejects a source-pose candidate when critical wardrobe anchor pixels are missing', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-missing-anchor-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-white-lolita-cheer-v001',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'white-lolita-cheer-built-in-v001',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1024,
    height: 1024,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    rgb: [255, 230, 230],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture({
    batchId: '2026-07-05-source-pose-white-lolita-cheer-v001',
    criticalAnchorChecks: [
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
  }), null, 2)}\n`, 'utf8');

  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.blockingCategory, 'critical-anchor-coverage-missing');
  assert.deepEqual(review.errorCodes, [
    'critical-anchor-coverage-missing:black-mary-janes-footRight',
  ]);
  assert.equal(review.criticalAnchorEvidence.length, 1);
  assert.equal(review.criticalAnchorEvidence[0].matchingPixelCount, 0);
  assert.equal(review.criticalAnchorEvidence[0].minimumMatchingPixelCount, 24);
  assert.equal(review.candidateOutputWriteAllowed, false);
});

test('records a 1254x1254 RGBA built-in source-pose output as canvas-size-mismatch before anchor and bbox checks', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-rgba-oversize-${Date.now()}.png`);
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-white-lolita-cheer-v001',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'white-lolita-cheer-built-in-v004',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1254,
    height: 1254,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    rgb: [255, 230, 230],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture({
    batchId: '2026-07-05-source-pose-white-lolita-cheer-v001',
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
    ],
  }), null, 2)}\n`, 'utf8');

  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.blockingCategory, 'blocked-by-generator-output-spec');
  assert.deepEqual(review.errorCodes, ['canvas-size-mismatch']);
  assert.equal(review.generatorOutputSpecBlocker.status, 'blocked-by-generator-output-spec');
  assert.deepEqual(review.outputHardSpecEvidence.failedChecks, ['canvas-size-mismatch']);
  assert.equal(review.outputHardSpecEvidence.firstBlockingStage, 'output-hard-spec');
  assert.equal(review.criticalAnchorEvidence.length, 0);
  assert.equal(review.criticalAnchorEvidenceSkippedReason, 'output-hard-spec-failed');
  assert.equal(review.sourcePoseGeometryEvidence.status, 'skipped');
  assert.equal(review.sourcePoseGeometryEvidence.reason, 'basic-source-pose-hard-gate-failed');
  assert.equal(review.candidateOutputWriteAllowed, false);
});

test('rejects a source-pose candidate when its full-character alpha bbox drifts from the base pose', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-bbox-drift-${Date.now()}.png`);
  const basePosePath = path.join(
    temporaryProjectRoot,
    'apps',
    'web',
    'public',
    'live2d',
    'study-companion',
    'base',
    'q-companion-base-cheer.png',
  );
  const requestPackagePath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-request-packages',
    '2026-07-05-source-pose-white-lolita-cheer-v001',
    'request-package.json',
  );
  const outputDirectory = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-reviews',
    'white-lolita-cheer-built-in-v002',
  );
  const summaryPath = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pose-imagegen-candidate-summary.json',
  );

  await mkdir(path.dirname(basePosePath), { recursive: true });
  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(basePosePath, createTransparentPngWithRect({
    width: 1024,
    height: 1024,
    rect: { minimumX: 300, minimumY: 100, maximumX: 700, maximumY: 900 },
    rgb: [255, 230, 230],
  }));
  await writeFile(generatedSourcePath, createTransparentPngWithRect({
    width: 1024,
    height: 1024,
    rect: { minimumX: 120, minimumY: 100, maximumX: 900, maximumY: 900 },
    rgb: [255, 230, 230],
  }));
  await writeFile(requestPackagePath, `${JSON.stringify(createRequestPackageFixture({
    batchId: '2026-07-05-source-pose-white-lolita-cheer-v001',
    basePosePath: 'apps/web/public/live2d/study-companion/base/q-companion-base-cheer.png',
    candidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/white-lolita/q-companion-cheer.png',
  }), null, 2)}\n`, 'utf8');

  const review = await recordCompanionSourcePoseImagegenCandidate({
    sourcePath: generatedSourcePath,
    requestPackagePath,
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-05T09:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.blockingCategory, 'source-pose-geometry-mismatch');
  assert.deepEqual(review.errorCodes, ['source-pose-bbox-mismatch']);
  assert.equal(review.sourcePoseGeometryEvidence.status, 'fail');
  assert.deepEqual(review.sourcePoseGeometryEvidence.baseVisibleBBox, {
    minimumX: 300,
    minimumY: 100,
    maximumX: 700,
    maximumY: 900,
  });
  assert.deepEqual(review.sourcePoseGeometryEvidence.candidateVisibleBBox, {
    minimumX: 120,
    minimumY: 100,
    maximumX: 900,
    maximumY: 900,
  });
  assert.deepEqual(review.sourcePoseGeometryEvidence.bboxDelta, {
    minimumX: -180,
    minimumY: 0,
    maximumX: 200,
    maximumY: 0,
  });
  assert.equal(review.sourcePoseGeometryEvidence.maximumAbsoluteDelta, 200);
  assert.equal(review.sourcePoseGeometryEvidence.tolerancePx, 24);
  assert.equal(review.candidateOutputWriteAllowed, false);
});

test('allows only project-local request packages and audit outputs', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const generatedSourcePath = path.join(tmpdir(), `source-pose-path-${Date.now()}.png`);

  await writeFile(generatedSourcePath, createFlatPngBuffer({
    width: 1024,
    height: 1024,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    rgb: [255, 0, 0],
  }));

  await assert.rejects(
    () =>
      recordCompanionSourcePoseImagegenCandidate({
        sourcePath: generatedSourcePath,
        requestPackagePath: path.join(tmpdir(), 'request-package.json'),
        outputDirectory: path.join(temporaryProjectRoot, 'docs', 'audits', 'candidate'),
        summaryPath: path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json'),
        projectRoot: temporaryProjectRoot,
      }),
    /request-package resolves outside project root/u,
  );

  await assert.rejects(
    () =>
      recordCompanionSourcePoseImagegenCandidate({
        sourcePath: generatedSourcePath,
        requestPackagePath: path.join(temporaryProjectRoot, 'docs', 'request-package.json'),
        outputDirectory: path.join(tmpdir(), 'candidate'),
        summaryPath: path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json'),
        projectRoot: temporaryProjectRoot,
      }),
    /out-dir resolves outside project root/u,
  );
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'source-pose-imagegen-candidate-'));
}

function createRequestPackageFixture({
  batchId = '2026-07-05-source-pose-school-q-idle-v001',
  basePosePath = 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
  candidateOutputPath = 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/school-q/q-companion-idle.png',
  criticalAnchorChecks = [],
} = {}) {
  return {
    batchId,
    sourceOutfitId: 'school-q',
    pose: 'idle',
    operationType: 'full-outfit-source-pose-regeneration',
    currentSourceImagePath: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    basePosePath,
    sourcePoseCandidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
    candidateOutputPath,
    outputHardSpec: {
      width: 1024,
      height: 1024,
      pngMode: 'RGBA',
      background: 'transparent',
    },
    generationContract: {
      outputBoundary: 'draft full-character source image candidate only',
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
      wardrobeLayerExtractionAllowed: false,
    },
    criticalAnchorChecks,
  };
}

function createOutputSpecAttemptFixture({
  generatedAt,
  version,
}) {
  return {
    generatedAt,
    sourceOutfitId: 'school-q',
    pose: 'idle',
    status: 'failed-hard-gate',
    blockingCategory: 'blocked-by-generator-output-spec',
    errorCodes: ['canvas-size-mismatch', 'missing-alpha-channel', 'png-mode-not-rgba'],
    candidateOutputWriteAllowed: false,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    reviewPath: `docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-${version}/source-pose-imagegen-candidate-review.json`,
    workspaceSourcePath: `docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-${version}/source.png`,
    requestPackagePath: `docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-${version}/request-package.json`,
    sourcePoseCandidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
    candidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
    generatorOutputSpecBlocker: {
      status: 'blocked-by-generator-output-spec',
      expectedCanvas: '1024x1024',
      actualCanvas: '1254x1254',
      expectedPngMode: 'RGBA',
      actualPngMode: 'RGB',
      expectedAlpha: true,
      actualHasAlpha: false,
      failedChecks: ['canvas-size-mismatch', 'missing-alpha-channel', 'png-mode-not-rgba'],
      retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
      resizeCropOrTransformRepairAllowed: false,
    },
  };
}

function createTransparentPngWithRect({ width, height, rect, rgb }) {
  const rawPixels = Buffer.alloc((1 + width * PNG_RGBA_CHANNEL_COUNT) * height);

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (1 + width * PNG_RGBA_CHANNEL_COUNT);
    rawPixels[rowOffset] = PNG_FILTER_NONE;

    for (let x = 0; x < width; x += 1) {
      const pixelOffset = rowOffset + 1 + x * PNG_RGBA_CHANNEL_COUNT;
      const isInsideRect = (
        x >= rect.minimumX &&
        x <= rect.maximumX &&
        y >= rect.minimumY &&
        y <= rect.maximumY
      );

      rawPixels[pixelOffset] = rgb[0];
      rawPixels[pixelOffset + 1] = rgb[1];
      rawPixels[pixelOffset + 2] = rgb[2];
      rawPixels[pixelOffset + 3] = isInsideRect ? 255 : 0;
    }
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk('IHDR', createIhdrChunkData({ width, height, colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA })),
    createChunk('IDAT', deflateSync(rawPixels)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createFlatPngBuffer({ width, height, colorType, rgb }) {
  const channelCount = colorType === PNG_COLOR_TYPE_TRUECOLOR ? PNG_TRUECOLOR_CHANNEL_COUNT : PNG_RGBA_CHANNEL_COUNT;
  const rowByteLength = width * channelCount;
  const scanlineByteLength = 1 + rowByteLength;
  const rawPixels = Buffer.alloc(scanlineByteLength * height);

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * scanlineByteLength;
    rawPixels[rowOffset] = PNG_FILTER_NONE;

    for (let x = 0; x < width; x += 1) {
      const pixelOffset = rowOffset + 1 + x * channelCount;
      rawPixels[pixelOffset] = rgb[0];
      rawPixels[pixelOffset + 1] = rgb[1];
      rawPixels[pixelOffset + 2] = rgb[2];

      if (channelCount === PNG_RGBA_CHANNEL_COUNT) {
        rawPixels[pixelOffset + 3] = 255;
      }
    }
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk('IHDR', createIhdrChunkData({ width, height, colorType })),
    createChunk('IDAT', deflateSync(rawPixels)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIhdrChunkData({ width, height, colorType }) {
  const ihdrChunkData = Buffer.alloc(13);
  ihdrChunkData.writeUInt32BE(width, 0);
  ihdrChunkData.writeUInt32BE(height, 4);
  ihdrChunkData[8] = PNG_BIT_DEPTH;
  ihdrChunkData[9] = colorType;
  ihdrChunkData[10] = PNG_COMPRESSION_METHOD;
  ihdrChunkData[11] = PNG_FILTER_METHOD;
  ihdrChunkData[12] = PNG_INTERLACE_METHOD;

  return ihdrChunkData;
}

function createChunk(type, data) {
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}
