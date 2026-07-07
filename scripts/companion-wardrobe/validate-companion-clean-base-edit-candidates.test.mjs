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
  validateCompanionCleanBaseEditCandidates,
} from './validate-companion-clean-base-edit-candidates.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./validate-companion-clean-base-edit-candidates.mjs', import.meta.url);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;

test('passes clean base candidates when only masked pixels change', async () => {
  const projectRoot = await createTemporaryProjectRoot();

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    basePixels: createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
    candidatePixels: [
      ...createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
      { x: 2, y: 2, rgba: [255, 190, 205, 255] },
    ],
    maskPixels: [{ x: 2, y: 2, rgba: [255, 255, 255, 255] }],
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize: 4,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.productionPromotionAllowed, false);
  assert.equal(report.manifestApprovalAllowed, false);
  assert.equal(report.poses.idle.status, 'pass');
  assert.equal(report.poses.idle.maskVisiblePixelCount, 1);
  assert.equal(report.poses.idle.outsideMaskChangedPixelCount, 0);
});

test('blocks clean base candidates when any outside-mask pixel changes', async () => {
  const projectRoot = await createTemporaryProjectRoot();

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    basePixels: createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
    candidatePixels: [
      ...createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
      { x: 0, y: 0, rgba: [1, 2, 3, 255] },
      { x: 2, y: 2, rgba: [255, 190, 205, 255] },
    ],
    maskPixels: [{ x: 2, y: 2, rgba: [255, 255, 255, 255] }],
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize: 4,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.poses.idle.status, 'fail');
  assert.deepEqual(report.poses.idle.blockers, ['outside-mask-pixels-changed']);
  assert.equal(report.poses.idle.outsideMaskChangedPixelCount, 1);
});

test('blocks clean base candidates with large flat masked repair artifacts', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const canvasSize = 40;
  const maskPixels = [];
  const candidatePixels = createFullCanvasPixels({
    width: canvasSize,
    height: canvasSize,
    rgba: [252, 180, 198, 255],
  });

  for (let y = 5; y < 35; y += 1) {
    for (let x = 5; x < 35; x += 1) {
      maskPixels.push({ x, y, rgba: [255, 255, 255, 255] });
      candidatePixels.push({ x, y, rgba: [254, 202, 207, 255] });
    }
  }

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    candidateWidth: canvasSize,
    candidateHeight: canvasSize,
    basePixels: createFullCanvasPixels({
      width: canvasSize,
      height: canvasSize,
      rgba: [252, 180, 198, 255],
    }),
    candidatePixels,
    maskPixels,
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.poses.idle.status, 'fail');
  assert.ok(report.poses.idle.blockers.includes('masked-repair-large-flat-region-artifact'));
  assert.equal(report.poses.idle.outsideMaskChangedPixelCount, 0);
});

test('blocks clean base candidates with target red accessory remnants inside the mask', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const canvasSize = 24;
  const maskPixels = [];
  const candidatePixels = createFullCanvasPixels({
    width: canvasSize,
    height: canvasSize,
    rgba: [252, 180, 198, 255],
  });

  for (let y = 6; y < 18; y += 1) {
    for (let x = 6; x < 18; x += 1) {
      const redAccessoryPixel = x >= 8 && x < 14 && y >= 8 && y < 14;
      maskPixels.push({ x, y, rgba: [255, 255, 255, 255] });
      candidatePixels.push({
        x,
        y,
        rgba: redAccessoryPixel ? [180, 24, 58, 255] : [252 - ((x + y) % 5), 170 + (x % 4), 194 + (y % 3), 255],
      });
    }
  }

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    candidateWidth: canvasSize,
    candidateHeight: canvasSize,
    basePixels: createFullCanvasPixels({
      width: canvasSize,
      height: canvasSize,
      rgba: [252, 180, 198, 255],
    }),
    candidatePixels,
    maskPixels,
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.poses.idle.status, 'fail');
  assert.ok(report.poses.idle.blockers.includes('masked-target-red-accessory-remnant'));
  assert.equal(report.poses.idle.maskedTargetRedRemnantPixelCount, 36);
  assert.equal(report.poses.idle.outsideMaskChangedPixelCount, 0);
});

test('blocks clean base candidates with skin or gray contamination inside the hair repair mask', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const canvasSize = 40;
  const maskPixels = [];
  const candidatePixels = createFullCanvasPixels({
    width: canvasSize,
    height: canvasSize,
    rgba: [252, 180, 198, 255],
  });

  for (let y = 5; y < 35; y += 1) {
    for (let x = 5; x < 35; x += 1) {
      const skinOrGrayContamination = x >= 13 && x < 27 && y >= 12 && y < 26;
      maskPixels.push({ x, y, rgba: [255, 255, 255, 255] });
      candidatePixels.push({
        x,
        y,
        rgba: skinOrGrayContamination
          ? [232 + ((x + y) % 3), 208 + (x % 5), 193 + (y % 4), 255]
          : [238 + ((x + y) % 13), 145 + (x % 17), 176 + (y % 19), 255],
      });
    }
  }

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    candidateWidth: canvasSize,
    candidateHeight: canvasSize,
    basePixels: createFullCanvasPixels({
      width: canvasSize,
      height: canvasSize,
      rgba: [252, 180, 198, 255],
    }),
    candidatePixels,
    maskPixels,
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.poses.idle.status, 'fail');
  assert.ok(report.poses.idle.blockers.includes('masked-non-hair-contamination'));
  assert.equal(report.poses.idle.outsideMaskChangedPixelCount, 0);
  assert.ok(report.poses.idle.maskedNonHairContaminationPixelCount >= 128);
});

test('blocks clean base candidates with missing alpha or wrong canvas size', async () => {
  const projectRoot = await createTemporaryProjectRoot();

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    basePixels: createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
    candidatePixels: createFullCanvasPixels({ width: 5, height: 5, rgba: [250, 180, 190, 255] }),
    candidateWidth: 5,
    candidateHeight: 5,
    maskPixels: [{ x: 2, y: 2, rgba: [255, 255, 255, 255] }],
  });

  const report = await validateCompanionCleanBaseEditCandidates({
    projectRoot,
    poses: ['idle'],
    canvasSize: 4,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'fail');
  assert.deepEqual(report.poses.idle.blockers, ['canvas-size-mismatch', 'dimension-mismatch']);
});

test('writes a clean base candidate gate report from the CLI', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const outputPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'clean-base-candidates.json');

  await createCandidateFixture({
    projectRoot,
    pose: 'idle',
    basePixels: createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
    candidatePixels: [
      ...createFullCanvasPixels({ width: 4, height: 4, rgba: [250, 180, 190, 255] }),
      { x: 2, y: 2, rgba: [255, 190, 205, 255] },
    ],
    maskPixels: [{ x: 2, y: 2, rgba: [255, 255, 255, 255] }],
  });

  const result = await execFileAsync('node', [
    fileURLToPath(SCRIPT_PATH),
    '--project-root',
    projectRoot,
    '--poses',
    'idle',
    '--canvas-size',
    '4',
    '--out',
    outputPath,
  ]);
  const cliSummary = JSON.parse(result.stdout);
  const report = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'pass');
  assert.equal(cliSummary.failedPoseCount, 0);
  assert.equal(report.poses.idle.status, 'pass');
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-clean-base-candidate-gate-'));
}

async function createCandidateFixture({
  projectRoot,
  pose,
  basePixels,
  candidatePixels,
  maskPixels,
  canvasWidth = 4,
  canvasHeight = 4,
  candidateWidth = 4,
  candidateHeight = 4,
}) {
  const basePath = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base', `q-companion-base-${pose}.png`);
  const candidatePath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'clean-base-edit-candidates', 'red-side-bow-removal-v001', `q-companion-base-${pose}.png`);
  const maskPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'clean-base-edit-request-packages', '2026-07-06-clean-base-red-side-bow-removal-v001', 'masks', `q-companion-base-${pose}-red-side-bow-mask.png`);

  await mkdir(path.dirname(basePath), { recursive: true });
  await mkdir(path.dirname(candidatePath), { recursive: true });
  await mkdir(path.dirname(maskPath), { recursive: true });
  await writeFile(basePath, createFixturePng({ width: canvasWidth, height: canvasHeight, pixels: basePixels }));
  await writeFile(candidatePath, createFixturePng({ width: candidateWidth, height: candidateHeight, pixels: candidatePixels }));
  await writeFile(maskPath, createFixturePng({ width: canvasWidth, height: canvasHeight, pixels: maskPixels }));
}

function createFullCanvasPixels({ width, height, rgba }) {
  const pixels = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      pixels.push({ x, y, rgba });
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
