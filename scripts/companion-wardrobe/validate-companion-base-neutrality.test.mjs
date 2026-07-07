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
  createCompanionBaseNeutralityAudit,
} from './validate-companion-base-neutrality.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;
const execFileAsync = promisify(execFile);

test('fails when the neutral base already contains the compared wardrobe pixels', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const basePath = path.join(projectRoot, 'base.png');
  const layerPath = path.join(projectRoot, 'layer.png');

  await writeFile(basePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [180, 20, 45, 255] },
      { x: 3, y: 2, rgba: [190, 25, 50, 255] },
      { x: 4, y: 2, rgba: [210, 40, 70, 255] },
    ],
  }));
  await writeFile(layerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [180, 20, 45, 255] },
      { x: 3, y: 2, rgba: [190, 25, 50, 255] },
      { x: 4, y: 2, rgba: [210, 40, 70, 255] },
    ],
  }));

  const audit = await createCompanionBaseNeutralityAudit({
    projectRoot,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    poses: ['idle'],
    baseImagePaths: { idle: 'base.png' },
    layerImagePaths: { idle: 'layer.png' },
    maximumOverlapRatio: 0.2,
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(audit.status, 'fail');
  assert.equal(audit.itemId, 'red-side-bow');
  assert.equal(audit.slot, 'hairAccessory');
  assert.equal(audit.productionApprovalAllowed, false);
  assert.equal(audit.poses.idle.status, 'fail');
  assert.equal(audit.poses.idle.layerVisiblePixelCount, 3);
  assert.equal(audit.poses.idle.baseOverlapPixelCount, 3);
  assert.equal(audit.poses.idle.overlapRatio, 1);
  assert.match(audit.poses.idle.message, /already contains/u);
});

test('passes when compared wardrobe pixels are absent from the neutral base', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const basePath = path.join(projectRoot, 'base.png');
  const layerPath = path.join(projectRoot, 'layer.png');

  await writeFile(basePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [255, 210, 190, 255] },
      { x: 3, y: 2, rgba: [255, 215, 195, 255] },
    ],
  }));
  await writeFile(layerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [180, 20, 45, 255] },
      { x: 3, y: 2, rgba: [190, 25, 50, 255] },
      { x: 4, y: 2, rgba: [210, 40, 70, 255] },
    ],
  }));

  const audit = await createCompanionBaseNeutralityAudit({
    projectRoot,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    poses: ['idle'],
    baseImagePaths: { idle: 'base.png' },
    layerImagePaths: { idle: 'layer.png' },
    maximumOverlapRatio: 0.2,
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(audit.status, 'pass');
  assert.equal(audit.productionApprovalAllowed, true);
  assert.equal(audit.poses.idle.status, 'pass');
  assert.equal(audit.poses.idle.baseOverlapPixelCount, 0);
});

test('fails a numeric pass when the visual decision rejects the neutral base candidate', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const basePath = path.join(projectRoot, 'base.png');
  const layerPath = path.join(projectRoot, 'layer.png');
  const visualDecisionPath = path.join(projectRoot, 'base-neutrality-visual-decision.json');

  await writeFile(basePath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [255, 210, 190, 255] },
    ],
  }));
  await writeFile(layerPath, createFixturePng({
    width: 8,
    height: 8,
    pixels: [
      { x: 2, y: 2, rgba: [180, 20, 45, 255] },
    ],
  }));
  await writeFile(visualDecisionPath, JSON.stringify({
    schemaVersion: 1,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    status: 'rejected-regenerate',
    productionPromotionAllowed: false,
    rejectionReasons: [
      'visual-patch-blocking-eye-and-glasses',
      'blocky-hair-smear',
    ],
  }, null, 2));

  const audit = await createCompanionBaseNeutralityAudit({
    projectRoot,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    poses: ['idle'],
    baseImagePaths: { idle: 'base.png' },
    layerImagePaths: { idle: 'layer.png' },
    visualDecisionPath: 'base-neutrality-visual-decision.json',
    maximumOverlapRatio: 0.2,
    generatedAt: '2026-07-05T00:00:00.000Z',
  });

  assert.equal(audit.poses.idle.status, 'pass');
  assert.equal(audit.status, 'fail');
  assert.equal(audit.productionApprovalAllowed, false);
  assert.equal(audit.visualDecision.status, 'rejected-regenerate');
  assert.equal(audit.visualDecision.productionPromotionAllowed, false);
  assert.deepEqual(audit.visualDecision.rejectionReasons, [
    'visual-patch-blocking-eye-and-glasses',
    'blocky-hair-smear',
  ]);
});

test('writes a base neutrality audit from the CLI', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const baseDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base');
  const layerDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'layers-production', 'hairAccessory', 'red-side-bow');
  const outputPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'base-neutrality.json');

  await mkdir(baseDirectory, { recursive: true });
  await mkdir(layerDirectory, { recursive: true });
  await writeFile(path.join(baseDirectory, 'q-companion-base-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));
  await writeFile(path.join(layerDirectory, 'q-companion-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));

  const result = await execFileAsync('node', [
    fileURLToPath(new URL('./validate-companion-base-neutrality.mjs', import.meta.url)),
    '--project-root',
    projectRoot,
    '--slot',
    'hairAccessory',
    '--item',
    'red-side-bow',
    '--poses',
    'idle',
    '--out',
    outputPath,
  ]).catch((error) => error);

  assert.equal(result.code, 1);
  const cliSummary = JSON.parse(result.stdout);
  const audit = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'fail');
  assert.equal(audit.status, 'fail');
  assert.equal(audit.poses.idle.baseOverlapPixelCount, 1);
});

test('CLI fails a numeric pass when the visual decision rejects the neutral base candidate', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const baseDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base');
  const layerDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'layers-production', 'hairAccessory', 'red-side-bow');
  const visualDecisionPath = path.join(projectRoot, 'base-neutrality-visual-decision.json');
  const outputPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'base-neutrality.json');

  await mkdir(baseDirectory, { recursive: true });
  await mkdir(layerDirectory, { recursive: true });
  await writeFile(path.join(baseDirectory, 'q-companion-base-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [255, 210, 190, 255] }],
  }));
  await writeFile(path.join(layerDirectory, 'q-companion-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));
  await writeFile(visualDecisionPath, JSON.stringify({
    schemaVersion: 1,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    status: 'rejected-regenerate',
    productionPromotionAllowed: false,
    rejectionReasons: ['face-region-contamination'],
  }, null, 2));

  const result = await execFileAsync('node', [
    fileURLToPath(new URL('./validate-companion-base-neutrality.mjs', import.meta.url)),
    '--project-root',
    projectRoot,
    '--slot',
    'hairAccessory',
    '--item',
    'red-side-bow',
    '--poses',
    'idle',
    '--visual-decision',
    visualDecisionPath,
    '--out',
    outputPath,
  ]).catch((error) => error);

  assert.equal(result.code, 1);
  const cliSummary = JSON.parse(result.stdout);
  const audit = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'fail');
  assert.equal(cliSummary.visualDecisionStatus, 'rejected-regenerate');
  assert.equal(audit.status, 'fail');
  assert.equal(audit.poses.idle.status, 'pass');
  assert.equal(audit.visualDecision.productionPromotionAllowed, false);
});

test('CLI can validate an alternate neutral base candidate pattern with a visual decision gate', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const baseCandidateDirectory = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'base-neutrality-red-side-bow-neutralized-v003');
  const layerDirectory = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'layers-production', 'hairAccessory', 'red-side-bow');
  const visualDecisionPath = path.join(baseCandidateDirectory, 'base-neutrality-visual-decision.json');
  const outputPath = path.join(baseCandidateDirectory, 'base-neutrality-candidate-gate.json');

  await mkdir(baseCandidateDirectory, { recursive: true });
  await mkdir(layerDirectory, { recursive: true });
  await writeFile(path.join(baseCandidateDirectory, 'q-companion-base-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [255, 210, 190, 255] }],
  }));
  await writeFile(path.join(layerDirectory, 'q-companion-idle.png'), createFixturePng({
    width: 8,
    height: 8,
    pixels: [{ x: 1, y: 1, rgba: [180, 20, 45, 255] }],
  }));
  await writeFile(visualDecisionPath, JSON.stringify({
    schemaVersion: 1,
    itemId: 'red-side-bow',
    slot: 'hairAccessory',
    status: 'rejected-regenerate',
    productionPromotionAllowed: false,
    rejectionReasons: ['not-production-quality-base-art'],
  }, null, 2));

  const result = await execFileAsync('node', [
    fileURLToPath(new URL('./validate-companion-base-neutrality.mjs', import.meta.url)),
    '--project-root',
    projectRoot,
    '--slot',
    'hairAccessory',
    '--item',
    'red-side-bow',
    '--poses',
    'idle',
    '--base-pattern',
    'docs/superpowers/audits/base-neutrality-red-side-bow-neutralized-v003/q-companion-base-{pose}.png',
    '--visual-decision',
    visualDecisionPath,
    '--out',
    outputPath,
  ]).catch((error) => error);

  assert.equal(result.code, 1);
  const audit = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(audit.status, 'fail');
  assert.equal(audit.poses.idle.baseImagePath, 'docs/superpowers/audits/base-neutrality-red-side-bow-neutralized-v003/q-companion-base-idle.png');
  assert.equal(audit.poses.idle.status, 'pass');
  assert.equal(audit.visualDecision.status, 'rejected-regenerate');
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-base-neutrality-'));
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
