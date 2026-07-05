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
  assert.match(review.nextAction, /Do not copy to any candidate output path/u);
  assert.match(review.nextAction, /native 1024x1024 transparent PNG RGBA/u);

  await assert.rejects(() => readFile(candidateOutputPath), /ENOENT/u);
  assert.deepEqual(
    await readFile(path.join(outputDirectory, 'source.png')),
    await readFile(generatedSourcePath),
  );

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.status, 'blocked');
  assert.equal(summary.candidateReviews.length, 1);
  assert.equal(summary.candidateReviews[0].reviewPath, 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-built-in-full-outfit-v001/source-pose-imagegen-candidate-review.json');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, review.errorCodes);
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

function createRequestPackageFixture() {
  return {
    batchId: '2026-07-05-source-pose-school-q-idle-v001',
    sourceOutfitId: 'school-q',
    pose: 'idle',
    operationType: 'full-outfit-source-pose-regeneration',
    currentSourceImagePath: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    basePosePath: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
    sourcePoseCandidateOutputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
    candidateOutputPath: 'docs/superpowers/audits/source-pose-wardrobe-layer-candidates/school-q/q-companion-idle.png',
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
  };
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
