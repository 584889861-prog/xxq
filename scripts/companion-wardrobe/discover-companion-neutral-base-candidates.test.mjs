import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';

import {
  discoverCompanionNeutralBaseCandidates,
} from './discover-companion-neutral-base-candidates.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;
const execFileAsync = promisify(execFile);

test('ranks a clean same-pose candidate that preserves canvas, alpha, bbox, and low bow overlap', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const candidatePath = path.join(scanRoot, 'q-companion-base-idle.png');

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(bowLayerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 1, y: 1, rgba: [180, 20, 45, 255] },
      { x: 1, y: 2, rgba: [190, 25, 50, 255] },
    ],
  }));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['candidates'],
    referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
    layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
    canvasSize: 8,
    maximumBBoxDriftPx: 0,
    maximumOverlapRatio: 0.02,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.productionPromotionAllowed, false);
  assert.equal(report.manifestApprovalAllowed, false);
  assert.equal(report.candidateCount, 1);
  assert.equal(report.numericPassCandidateCount, 1);
  assert.equal(report.promotionCandidateCount, 0);
  assert.equal(report.poses.idle.numericPassCandidateCount, 1);
  assert.equal(report.poses.idle.candidates[0].status, 'numeric-pass-review-required');
  assert.equal(report.poses.idle.candidates[0].path, 'candidates/q-companion-base-idle.png');
  assert.equal(report.poses.idle.candidates[0].bowOverlapRatio, 0);
  assert.deepEqual(report.poses.idle.candidates[0].bboxDriftPx, {
    minimumX: 0,
    minimumY: 0,
    maximumX: 0,
    maximumY: 0,
  });
});

test('blocks candidates whose red-side-bow overlap is above the neutral base threshold', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const candidatePath = path.join(scanRoot, 'q-companion-base-idle.png');
  const bodyPixels = createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 });
  const bowPixels = [
    { x: 1, y: 1, rgba: [180, 20, 45, 255] },
    { x: 1, y: 2, rgba: [190, 25, 50, 255] },
  ];

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({ width: 8, height: 8, pixels: bodyPixels }));
  await writeFile(candidatePath, createFixturePng({ width: 8, height: 8, pixels: [...bodyPixels, ...bowPixels] }));
  await writeFile(bowLayerPath, createFixturePng({ width: 8, height: 8, pixels: bowPixels }));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['candidates'],
    referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
    layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
    canvasSize: 8,
    maximumBBoxDriftPx: 2,
    maximumOverlapRatio: 0.02,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.numericPassCandidateCount, 0);
  assert.equal(report.poses.idle.candidates[0].status, 'blocked');
  assert.equal(report.poses.idle.candidates[0].bowOverlapRatio, 1);
  assert.deepEqual(report.poses.idle.candidates[0].blockers, ['red-side-bow-overlap']);
});

test('uses a strict default bow residue threshold so small visible fragments do not pass discovery', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const candidatePath = path.join(scanRoot, 'q-companion-base-idle.png');
  const bodyPixels = createBodyPixels({ minimumX: 0, minimumY: 0, maximumX: 9, maximumY: 9 });
  const bowPixels = createBodyPixels({ minimumX: 0, minimumY: 0, maximumX: 9, maximumY: 9 })
    .map((pixel) => ({ ...pixel, rgba: [180, 20, 45, 255] }));

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({ width: 10, height: 10, pixels: bodyPixels }));
  await writeFile(candidatePath, createFixturePng({
    width: 10,
    height: 10,
    pixels: [
      ...bodyPixels,
      { x: 0, y: 0, rgba: [180, 20, 45, 255] },
    ],
  }));
  await writeFile(bowLayerPath, createFixturePng({ width: 10, height: 10, pixels: bowPixels }));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['candidates'],
    referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
    layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
    canvasSize: 10,
    maximumBBoxDriftPx: 0,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.numericPassCandidateCount, 0);
  assert.equal(report.poses.idle.candidates[0].bowOverlapRatio, 0.01);
  assert.deepEqual(report.poses.idle.candidates[0].blockers, ['red-side-bow-overlap']);
});

test('blocks candidates whose visible body bbox drifts away from the reference pose', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const candidatePath = path.join(scanRoot, 'q-companion-base-idle.png');

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 4, minimumY: 1, maximumX: 7, maximumY: 6 }),
  }));
  await writeFile(bowLayerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['candidates'],
    referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
    layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
    canvasSize: 8,
    maximumBBoxDriftPx: 1,
    maximumOverlapRatio: 0.02,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.numericPassCandidateCount, 0);
  assert.equal(report.poses.idle.candidates[0].status, 'blocked');
  assert.deepEqual(report.poses.idle.candidates[0].bboxDriftPx, {
    minimumX: 2,
    minimumY: 0,
    maximumX: 2,
    maximumY: 0,
  });
  assert.deepEqual(report.poses.idle.candidates[0].blockers, ['bbox-drift']);
});

test('blocks numeric pass candidates when a sibling visual decision rejects the base art', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const candidatePath = path.join(scanRoot, 'q-companion-base-idle.png');
  const visualDecisionPath = path.join(scanRoot, 'base-neutrality-visual-decision.json');

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(bowLayerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));
  await writeFile(visualDecisionPath, JSON.stringify({
    schemaVersion: 1,
    status: 'rejected-regenerate',
    productionPromotionAllowed: false,
    rejectionReasons: [
      'visual-patch-blocking-eye-and-glasses',
      'face-region-contamination',
    ],
  }, null, 2));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['candidates'],
    referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
    layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
    canvasSize: 8,
    maximumBBoxDriftPx: 0,
    maximumOverlapRatio: 0.02,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.numericPassCandidateCount, 0);
  assert.equal(report.poses.idle.candidates[0].status, 'visual-decision-rejected');
  assert.deepEqual(report.poses.idle.candidates[0].blockers, ['visual-decision-rejected']);
  assert.deepEqual(report.poses.idle.candidates[0].visualDecision.rejectionReasons, [
    'visual-patch-blocking-eye-and-glasses',
    'face-region-contamination',
  ]);
});

test('rejects scan roots that resolve outside the project root', async () => {
  const projectRoot = await createTemporaryProjectRoot();

  await assert.rejects(
    () => discoverCompanionNeutralBaseCandidates({
      projectRoot,
      poses: ['idle'],
      scanRoots: ['../outside'],
      referenceBasePaths: { idle: 'base/q-companion-base-idle.png' },
      layerImagePaths: { idle: 'layers-production/hairAccessory/red-side-bow/q-companion-idle.png' },
      canvasSize: 8,
    }),
    /scanRoots\.0 resolves outside project root/u,
  );
});

test('uses default reference and layer patterns without losing the pose id list', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const baseDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base');
  const layerDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'layers-production', 'hairAccessory', 'red-side-bow');

  await mkdir(baseDirectory, { recursive: true });
  await mkdir(layerDirectory, { recursive: true });
  await writeFile(path.join(baseDirectory, 'q-companion-base-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(path.join(layerDirectory, 'q-companion-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));

  const report = await discoverCompanionNeutralBaseCandidates({
    projectRoot,
    poses: ['idle'],
    scanRoots: ['apps/web/public/live2d/study-companion/base'],
    canvasSize: 8,
    maximumBBoxDriftPx: 0,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.deepEqual(report.poseIds, ['idle']);
  assert.equal(report.numericPassCandidateCount, 1);
  assert.equal(report.poses.idle.candidateCount, 1);
});

test('writes a discovery report from the CLI', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const scanRoot = path.join(projectRoot, 'candidates');
  const referenceBasePath = path.join(projectRoot, 'base', 'q-companion-base-idle.png');
  const bowLayerPath = path.join(projectRoot, 'layers-production', 'hairAccessory', 'red-side-bow', 'q-companion-idle.png');
  const outputPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'neutral-base-candidates.json');

  await mkdir(path.dirname(referenceBasePath), { recursive: true });
  await mkdir(path.dirname(bowLayerPath), { recursive: true });
  await mkdir(scanRoot, { recursive: true });
  await writeFile(referenceBasePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(path.join(scanRoot, 'q-companion-base-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: createBodyPixels({ minimumX: 2, minimumY: 1, maximumX: 5, maximumY: 6 }),
  }));
  await writeFile(bowLayerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));

  const result = await execFileAsync('node', [
    fileURLToPath(new URL('./discover-companion-neutral-base-candidates.mjs', import.meta.url)),
    '--project-root',
    projectRoot,
    '--poses',
    'idle',
    '--scan-roots',
    'candidates',
    '--reference-base-pattern',
    'base/q-companion-base-{pose}.png',
    '--layer-pattern',
    'layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png',
    '--canvas-size',
    '8',
    '--maximum-bbox-drift-px',
    '0',
    '--out',
    outputPath,
  ]).catch((error) => error);

  assert.equal(result.code, 1);
  const cliSummary = JSON.parse(result.stdout);
  const report = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'fail');
  assert.equal(cliSummary.numericPassCandidateCount, 1);
  assert.equal(cliSummary.promotionCandidateCount, 0);
  assert.equal(report.poses.idle.candidates[0].path, 'candidates/q-companion-base-idle.png');
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-neutral-base-candidates-'));
}

function createBodyPixels({ minimumX, minimumY, maximumX, maximumY }) {
  const pixels = [];

  for (let y = minimumY; y <= maximumY; y += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      pixels.push({ x, y, rgba: [255, 210, 190, 255] });
    }
  }

  return pixels;
}

function createFixturePng({ width, height, pixels }) {
  const scanlineByteLength = 1 + width * RGBA_CHANNEL_COUNT;
  const rawPixels = Buffer.alloc(scanlineByteLength * height);

  for (let y = 0; y < height; y += 1) {
    rawPixels[y * scanlineByteLength] = PNG_FILTER_NONE;
  }

  for (const pixel of pixels) {
    const pixelOffset = pixel.y * scanlineByteLength + 1 + pixel.x * RGBA_CHANNEL_COUNT;
    rawPixels[pixelOffset] = pixel.rgba[0];
    rawPixels[pixelOffset + 1] = pixel.rgba[1];
    rawPixels[pixelOffset + 2] = pixel.rgba[2];
    rawPixels[pixelOffset + 3] = pixel.rgba[3];
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk('IHDR', createIhdrChunkData({ width, height })),
    createChunk('IDAT', deflateSync(rawPixels)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIhdrChunkData({ width, height }) {
  const ihdrChunkData = Buffer.alloc(13);
  ihdrChunkData.writeUInt32BE(width, 0);
  ihdrChunkData.writeUInt32BE(height, 4);
  ihdrChunkData[8] = PNG_BIT_DEPTH;
  ihdrChunkData[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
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
