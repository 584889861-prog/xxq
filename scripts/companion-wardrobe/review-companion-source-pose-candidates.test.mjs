import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';

import {
  createCompanionSourcePoseCandidateReview,
  writeCompanionSourcePoseCandidateReview,
} from './review-companion-source-pose-candidates.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./review-companion-source-pose-candidates.mjs', import.meta.url);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR = 2;
const PNG_COLOR_TYPE_GRAYSCALE_ALPHA = 4;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const PNG_RGBA_CHANNEL_COUNT = 4;
const CANONICAL_CANVAS_SIZE = 1024;
const BLUE_SOURCE_PIXEL = [82, 124, 220, 255];

test('accepts a pose candidate only as a draft source for later extraction when geometry matches the base pose', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [332, 24, 684, 998],
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    queuePath: 'docs/superpowers/audits/companion-source-pose-regeneration-queue.json',
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'ready-for-source-pixel-extraction');
  assert.equal(report.productionCopyAllowed, false);
  assert.equal(report.manifestApprovalAllowed, false);
  assert.equal(report.summary.readyCandidateCount, 1);
  assert.equal(report.summary.blockedCandidateCount, 0);
  assert.equal(report.candidates[0].status, 'ready-for-source-pixel-extraction');
  assert.equal(report.candidates[0].candidate.productionCopyAllowed, false);
  assert.equal(report.candidates[0].candidate.manifestApprovalAllowed, false);
  assert.deepEqual(report.candidates[0].candidate.bboxDelta, {
    minimumX: 2,
    minimumY: 2,
    maximumX: 2,
    maximumY: 2,
  });
  assert.deepEqual(report.candidates[0].affectedItems, [
    { slot: 'bottom', itemId: 'navy-pleated-skirt', label: '百褶裙' },
    { slot: 'top', itemId: 'school-q', label: '校服上衣' },
  ]);
  assert.equal('compatibility' in report.candidates[0].affectedItems[0], false);
  assert.match(report.candidates[0].nextAllowedAction, /source-pixel extraction/u);
});

test('blocks source-pose review when the generated candidate is missing', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeBaseAndCurrentSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'blocked');
  assert.equal(report.summary.readyCandidateCount, 0);
  assert.equal(report.summary.blockedCandidateCount, 1);
  assert.equal(report.candidates[0].status, 'blocked');
  assert.match(formatBlockers(report), /candidate-missing/u);
  assert.equal(formatBlockers(report).includes(projectRoot), false);
  assert.doesNotMatch(formatBlockers(report), /[A-Z]:\\/u);
});

test('surfaces the latest failed imagegen review when the canonical source-pose candidate is missing', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeBaseAndCurrentSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
    candidateReviewSummaryDocument: {
      sourcePoseAttemptStats: [
        {
          sourceOutfitId: 'school-q',
          pose: 'idle',
          attemptCount: 6,
          blockedAttemptCount: 6,
          generatorOutputSpecBlockedAttemptCount: 6,
          requiredGeneratorModeNotHonoredAttemptCount: 1,
          sourcePoseGeometryBlockedAttemptCount: 0,
          latestStatus: 'failed-hard-gate',
          latestReviewPath:
            'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
          retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
          nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
        },
      ],
      candidateReviews: [
        {
          generatedAt: '2026-07-05T07:00:00.000Z',
          sourceOutfitId: 'school-q',
          pose: 'idle',
          status: 'failed-hard-gate',
          blockingCategory: 'source-pose-geometry-mismatch',
          errorCodes: ['source-pose-bbox-mismatch'],
          reviewPath:
            'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v001/source-pose-imagegen-candidate-review.json',
        },
        {
          generatedAt: '2026-07-05T07:30:00.000Z',
          sourceOutfitId: 'school-q',
          pose: 'idle',
          status: 'failed-hard-gate',
          blockingCategory: 'blocked-by-generator-output-spec',
          errorCodes: [
            'canvas-size-mismatch',
            'missing-alpha-channel',
            'png-mode-not-rgba',
            'required-generator-mode-not-honored',
          ],
          reviewPath:
            'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
          workspaceSourcePath:
            'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source.png',
          generatorOutputSpecBlocker: {
            status: 'blocked-by-generator-output-spec',
            expectedCanvas: '1024x1024',
            actualCanvas: '1254x1254',
          },
          requiredGeneratorModeNotHonored: {
            status: 'required-generator-mode-not-honored',
            requiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
            switchGeneratorExecutorRequired: true,
          },
        },
      ],
    },
  });

  assert.equal(report.status, 'blocked');
  assert.equal(report.summary.imagegenCandidateFailedCount, 1);
  assert.equal(report.summary.generatorOutputSpecBlockedCandidateCount, 1);
  assert.equal(report.summary.repeatedGeneratorOutputSpecBlockedPoseCount, 1);
  assert.equal(report.summary.requiredGeneratorModeNotHonoredCandidateCount, 1);
  assert.equal(report.summary.requiredGeneratorModeNotHonoredAttemptCount, 1);
  assert.deepEqual(report.summary.requiredGeneratorModeChanges, [
    {
      sourceOutfitId: 'school-q',
      pose: 'idle',
      attemptCount: 6,
      generatorOutputSpecBlockedAttemptCount: 6,
      requiredGeneratorModeNotHonoredAttemptCount: 1,
      switchGeneratorExecutorRequired: true,
      nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
      latestReviewPath:
        'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
    },
  ]);
  assert.match(formatBlockers(report), /candidate-imagegen-review-failed/u);
  assert.match(formatBlockers(report), /blocked-by-generator-output-spec/u);
  assert.deepEqual(report.candidates[0].imagegenCandidateAttemptStat, {
    sourceOutfitId: 'school-q',
    pose: 'idle',
    attemptCount: 6,
    blockedAttemptCount: 6,
    generatorOutputSpecBlockedAttemptCount: 6,
    requiredGeneratorModeNotHonoredAttemptCount: 1,
    sourcePoseGeometryBlockedAttemptCount: 0,
    latestStatus: 'failed-hard-gate',
    latestReviewPath:
      'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
    retrySameGeneratorWithoutNativeSpecChangeAllowed: false,
    nextRequiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
  });
  assert.deepEqual(report.candidates[0].latestImagegenCandidateReview, {
    generatedAt: '2026-07-05T07:30:00.000Z',
    sourceOutfitId: 'school-q',
    pose: 'idle',
    status: 'failed-hard-gate',
    blockingCategory: 'blocked-by-generator-output-spec',
    errorCodes: [
      'canvas-size-mismatch',
      'missing-alpha-channel',
      'png-mode-not-rgba',
      'required-generator-mode-not-honored',
    ],
    reviewPath:
      'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source-pose-imagegen-candidate-review.json',
    workspaceSourcePath:
      'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-v002/source.png',
    generatorOutputSpecBlocker: {
      status: 'blocked-by-generator-output-spec',
      expectedCanvas: '1024x1024',
      actualCanvas: '1254x1254',
    },
    requiredGeneratorModeNotHonored: {
      status: 'required-generator-mode-not-honored',
      requiredGeneratorMode: 'native-1024x1024-transparent-png-rgba',
      switchGeneratorExecutorRequired: true,
    },
  });
});

test('blocks candidates that are not native 1024 RGBA transparent PNG files', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [300, 20, 700, 1000],
    candidateSize: 1254,
    candidateColorType: PNG_COLOR_TYPE_TRUECOLOR,
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'blocked');
  assert.match(formatBlockers(report), /canvas-size-mismatch/u);
  assert.match(formatBlockers(report), /missing-alpha-channel/u);
});

test('blocks candidates whose full-character alpha bbox still drifts away from the base pose', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [220, 24, 810, 998],
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'blocked');
  assert.match(formatBlockers(report), /source-pose-bbox-mismatch/u);
  assert.equal(report.candidates[0].candidate.maximumAbsoluteDelta > 24, true);
});

test('rejects queue candidate paths that point at production assets', async () => {
  const queueDocument = createQueueFixture({
    candidateOutputPath: 'apps/web/public/live2d/study-companion/layers-production/top/school-q/q-companion-idle.png',
  });

  await assert.rejects(
    () =>
      createCompanionSourcePoseCandidateReview({
        queueDocument,
        projectRoot: process.cwd(),
      }),
    /candidateOutputPath must stay under source-pose-regeneration-candidates/u,
  );
});

test('rejects queue base and current source paths outside their authority roots', async () => {
  await assert.rejects(
    () =>
      createCompanionSourcePoseCandidateReview({
        queueDocument: createQueueFixture({
          basePosePath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        }),
        projectRoot: process.cwd(),
      }),
    /basePosePath must stay under study-companion\/base/u,
  );

  await assert.rejects(
    () =>
      createCompanionSourcePoseCandidateReview({
        queueDocument: createQueueFixture({
          currentSourceImagePath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        }),
        projectRoot: process.cwd(),
      }),
    /currentSourceImagePath must stay under study-companion\/outfits/u,
  );
});

test('blocks candidates when the geometry authority base pose violates hard PNG specs', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [332, 24, 684, 998],
    baseRect: [330, 22, 682, 996],
    baseSize: 900,
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'blocked');
  assert.match(formatBlockers(report), /base-pose-canvas-size-mismatch/u);
});

test('requires true RGBA PNG candidates instead of grayscale alpha PNGs', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [332, 24, 684, 998],
    candidateColorType: PNG_COLOR_TYPE_GRAYSCALE_ALPHA,
    baseRect: [330, 22, 682, 996],
  });

  const report = await createCompanionSourcePoseCandidateReview({
    queueDocument,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });

  assert.equal(report.status, 'blocked');
  assert.match(formatBlockers(report), /png-mode-not-rgba/u);
});

test('rejects invalid source-pose bbox tolerance values', async () => {
  await assert.rejects(
    () =>
      createCompanionSourcePoseCandidateReview({
        queueDocument: createQueueFixture(),
        projectRoot: process.cwd(),
        tolerancePx: Number.NaN,
      }),
    /tolerancePx must be a finite non-negative number/u,
  );
});

test('writes the source-pose candidate report and prints parseable CLI JSON', async () => {
  const projectRoot = await createTemporaryProject();
  const queueDocument = createQueueFixture();
  const queuePath = path.join(projectRoot, 'docs/superpowers/audits/companion-source-pose-regeneration-queue.json');
  const outputPath = path.join(projectRoot, 'docs/superpowers/audits/companion-source-pose-candidate-review.json');
  await mkdir(path.dirname(queuePath), { recursive: true });
  await writeFile(queuePath, `${JSON.stringify(queueDocument, null, 2)}\n`, 'utf8');
  await writeFixtureSourceImages({
    projectRoot,
    queueItem: queueDocument.queueItems[0],
    candidateRect: [332, 24, 684, 998],
    baseRect: [330, 22, 682, 996],
  });

  const writeResult = await writeCompanionSourcePoseCandidateReview({
    queueDocument,
    queuePath,
    outputPath,
    projectRoot,
    generatedAt: '2026-07-05T08:00:00.000Z',
  });
  const writtenReport = JSON.parse(await readFile(writeResult.outputPath, 'utf8'));

  assert.equal(writtenReport.status, 'ready-for-source-pixel-extraction');

  const { stdout } = await execFileAsync('node', [
    fileURLToPath(SCRIPT_PATH),
    '--queue',
    queuePath,
    '--out',
    outputPath,
    '--project-root',
    projectRoot,
  ]);
  const cliSummary = JSON.parse(stdout);

  assert.equal(cliSummary.status, 'ready-for-source-pixel-extraction');
  assert.equal(cliSummary.readyCandidateCount, 1);
  assert.equal(cliSummary.outputPath.endsWith('companion-source-pose-candidate-review.json'), true);

  await rm(projectRoot, { recursive: true, force: true });
});

async function createTemporaryProject() {
  return mkdtemp(path.join(tmpdir(), 'source-pose-candidate-review-'));
}

function createQueueFixture({
  candidateOutputPath = 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
  basePosePath = 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
  currentSourceImagePath = 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
} = {}) {
  return {
    schemaVersion: 1,
    generatedAt: '2026-07-05T07:00:00.000Z',
    status: 'blocked-source-pose-regeneration-required',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    summary: {
      queueItemCount: 1,
      sourceOutfitCount: 1,
      affectedItemCount: 2,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    },
    generationContract: {
      outputBoundary: 'draft full-character source image candidate only',
      wardrobeLayerExtractionAllowed: false,
      sourcePixelExtractionAllowedAfterSourceApprovalOnly: true,
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
      outputHardSpec: {
        width: CANONICAL_CANVAS_SIZE,
        height: CANONICAL_CANVAS_SIZE,
        pngMode: 'RGBA',
        background: 'transparent',
      },
    },
    queueItems: [
      {
        sourceOutfitId: 'school-q',
        pose: 'idle',
        status: 'needs-pose-matched-full-outfit-source',
        currentSourceImagePath,
        basePosePath,
        candidateOutputPath,
        affectedItems: [
          { slot: 'top', itemId: 'school-q', label: '校服上衣' },
          { slot: 'bottom', itemId: 'navy-pleated-skirt', label: '百褶裙' },
        ],
        productionCopyAllowed: false,
        manifestApprovalAllowed: false,
      },
    ],
  };
}

async function writeFixtureSourceImages({
  projectRoot,
  queueItem,
  candidateRect,
  candidateSize = CANONICAL_CANVAS_SIZE,
  candidateColorType = PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
  baseRect,
  baseSize = CANONICAL_CANVAS_SIZE,
}) {
  await writeBaseAndCurrentSourceImages({
    projectRoot,
    queueItem,
    baseRect,
    baseSize,
  });
  await writePngFixture({
    filePath: path.join(projectRoot, queueItem.candidateOutputPath),
    width: candidateSize,
    height: candidateSize,
    colorType: candidateColorType,
    visibleRect: candidateRect,
  });
}

async function writeBaseAndCurrentSourceImages({
  projectRoot,
  queueItem,
  baseRect,
  baseSize = CANONICAL_CANVAS_SIZE,
}) {
  await writePngFixture({
    filePath: path.join(projectRoot, queueItem.basePosePath),
    width: baseSize,
    height: baseSize,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    visibleRect: baseRect,
  });
  await writePngFixture({
    filePath: path.join(projectRoot, queueItem.currentSourceImagePath),
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    colorType: PNG_COLOR_TYPE_TRUECOLOR_ALPHA,
    visibleRect: [300, 20, 700, 1000],
  });
}

async function writePngFixture({
  filePath,
  width,
  height,
  colorType,
  visibleRect,
}) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, encodePngFixture({
    width,
    height,
    colorType,
    visibleRect,
  }));
}

function encodePngFixture({
  width,
  height,
  colorType,
  visibleRect,
}) {
  const channelCount = resolvePngFixtureChannelCount(colorType);
  const pixels = Buffer.alloc(width * height * channelCount);
  const [minimumX, minimumY, maximumX, maximumY] = visibleRect;

  for (let y = minimumY; y <= maximumY && y < height; y += 1) {
    for (let x = minimumX; x <= maximumX && x < width; x += 1) {
      const offset = (y * width + x) * channelCount;
      pixels[offset] = BLUE_SOURCE_PIXEL[0];
      if (colorType === PNG_COLOR_TYPE_GRAYSCALE_ALPHA) {
        pixels[offset + 1] = BLUE_SOURCE_PIXEL[3];
        continue;
      }
      pixels[offset + 1] = BLUE_SOURCE_PIXEL[1];
      pixels[offset + 2] = BLUE_SOURCE_PIXEL[2];
      if (channelCount === PNG_RGBA_CHANNEL_COUNT) {
        pixels[offset + 3] = BLUE_SOURCE_PIXEL[3];
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = PNG_BIT_DEPTH;
  ihdr[9] = colorType;
  ihdr[10] = PNG_COMPRESSION_METHOD;
  ihdr[11] = PNG_FILTER_METHOD;
  ihdr[12] = PNG_INTERLACE_METHOD;

  const scanlineLength = width * channelCount;
  const scanlines = Buffer.alloc((scanlineLength + 1) * height);

  for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
    const scanlineOffset = rowIndex * (scanlineLength + 1);
    scanlines[scanlineOffset] = PNG_FILTER_NONE;
    pixels.copy(scanlines, scanlineOffset + 1, rowIndex * scanlineLength, (rowIndex + 1) * scanlineLength);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createPngChunk('IHDR', ihdr),
    createPngChunk('IDAT', deflateSync(scanlines)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function resolvePngFixtureChannelCount(colorType) {
  if (colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    return 4;
  }

  if (colorType === PNG_COLOR_TYPE_GRAYSCALE_ALPHA) {
    return 2;
  }

  return 3;
}

function createPngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(calculateCrc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function calculateCrc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function formatBlockers(report) {
  return report.candidates
    .flatMap((candidate) => candidate.blockers)
    .map((blocker) => `${blocker.code}: ${blocker.message}`)
    .join('\n');
}
