import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  createCompanionCleanBaseLocalCandidates,
} from './create-companion-clean-base-local-candidate.mjs';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;

test('creates local clean-base candidates that only change pixels inside the supplied mask', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'clean-base-local-candidate-'));
  const basePath = path.join(projectRoot, 'source', 'q-companion-base-idle.png');
  const maskPath = path.join(projectRoot, 'masks', 'q-companion-base-idle-red-side-bow-mask.png');
  await mkdir(path.dirname(basePath), { recursive: true });
  await mkdir(path.dirname(maskPath), { recursive: true });
  await writePngFixture({
    filePath: basePath,
    pixels: [
      { x: 0, y: 1, rgba: [250, 174, 194, 255] },
      { x: 1, y: 1, rgba: [180, 20, 50, 255] },
      { x: 2, y: 1, rgba: [248, 168, 190, 255] },
    ],
  });
  await writePngFixture({
    filePath: maskPath,
    pixels: [{ x: 1, y: 1, rgba: [255, 255, 255, 255] }],
  });

  const result = await createCompanionCleanBaseLocalCandidates({
    projectRoot,
    poses: ['idle'],
    baseImagePattern: 'source/q-companion-base-{pose}.png',
    maskPattern: 'masks/q-companion-base-{pose}-red-side-bow-mask.png',
    outputPattern: 'docs/superpowers/audits/clean-base-edit-candidates/local-v001/q-companion-base-{pose}.png',
    redPixelDilationPx: 0,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const outputPath = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'q-companion-base-idle.png',
  );
  const outputPixels = await readPngRgbaPixels(outputPath);

  assert.equal(result.status, 'completed');
  assert.equal(result.changedMaskPixelCount, 1);
  assert.equal(result.changedOutsideMaskPixelCount, 0);
  assert.equal(result.candidates[0].width, 4);
  assert.equal(result.candidates[0].height, 4);
  assert.equal(outputPixels.width, 4);
  assert.equal(outputPixels.height, 4);
  assert.equal(outputPixels.hasAlpha, true);
  assert.deepEqual(readPixel(outputPixels, 0, 1), [250, 174, 194, 255]);
  assert.notDeepEqual(readPixel(outputPixels, 1, 1), [180, 20, 50, 255]);
  assert.deepEqual(readPixel(outputPixels, 2, 1), [248, 168, 190, 255]);

  const writtenFile = await readFile(outputPath);
  assert.deepEqual(writtenFile.subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE);
});

test('uses pink hair donors instead of black line-art donors inside the clean-base mask', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'clean-base-local-candidate-'));
  const basePath = path.join(projectRoot, 'source', 'q-companion-base-idle.png');
  const maskPath = path.join(projectRoot, 'masks', 'q-companion-base-idle-red-side-bow-mask.png');
  await writePngFixture({
    filePath: basePath,
    pixels: [
      { x: 0, y: 1, rgba: [252, 172, 196, 255] },
      { x: 1, y: 1, rgba: [180, 20, 50, 255] },
      { x: 2, y: 1, rgba: [10, 8, 10, 255] },
    ],
  });
  await writePngFixture({
    filePath: maskPath,
    pixels: [{ x: 1, y: 1, rgba: [255, 255, 255, 255] }],
  });

  await createCompanionCleanBaseLocalCandidates({
    projectRoot,
    poses: ['idle'],
    baseImagePattern: 'source/q-companion-base-{pose}.png',
    maskPattern: 'masks/q-companion-base-{pose}-red-side-bow-mask.png',
    outputPattern: 'docs/superpowers/audits/clean-base-edit-candidates/local-v001/q-companion-base-{pose}.png',
    redPixelDilationPx: 0,
  });
  const outputPixels = await readPngRgbaPixels(path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'q-companion-base-idle.png',
  ));
  const replacementPixel = readPixel(outputPixels, 1, 1);

  assert.ok(replacementPixel[0] >= 230);
  assert.ok(replacementPixel[1] >= 130);
  assert.ok(replacementPixel[2] >= 150);
});

test('expands the clean-base mask through connected bow-red pixels and writes the effective mask', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'clean-base-local-candidate-'));
  const basePath = path.join(projectRoot, 'source', 'q-companion-base-idle.png');
  const maskPath = path.join(projectRoot, 'masks', 'q-companion-base-idle-red-side-bow-mask.png');
  await writePngFixture({
    filePath: basePath,
    pixels: [
      { x: 0, y: 1, rgba: [252, 172, 196, 255] },
      { x: 1, y: 1, rgba: [180, 20, 50, 255] },
      { x: 2, y: 1, rgba: [178, 22, 55, 255] },
      { x: 3, y: 3, rgba: [178, 22, 55, 255] },
    ],
  });
  await writePngFixture({
    filePath: maskPath,
    pixels: [{ x: 1, y: 1, rgba: [255, 255, 255, 255] }],
  });

  await createCompanionCleanBaseLocalCandidates({
    projectRoot,
    poses: ['idle'],
    baseImagePattern: 'source/q-companion-base-{pose}.png',
    maskPattern: 'masks/q-companion-base-{pose}-red-side-bow-mask.png',
    outputPattern: 'docs/superpowers/audits/clean-base-edit-candidates/local-v001/q-companion-base-{pose}.png',
    effectiveMaskOutputPattern:
      'docs/superpowers/audits/clean-base-edit-candidates/local-v001/masks/q-companion-base-{pose}-effective-mask.png',
    redPixelDilationPx: 0,
  });
  const outputPixels = await readPngRgbaPixels(path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'q-companion-base-idle.png',
  ));
  const effectiveMaskPixels = await readPngRgbaPixels(path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'masks',
    'q-companion-base-idle-effective-mask.png',
  ));

  assert.notDeepEqual(readPixel(outputPixels, 2, 1), [178, 22, 55, 255]);
  assert.deepEqual(readPixel(outputPixels, 3, 3), [178, 22, 55, 255]);
  assert.equal(readPixel(effectiveMaskPixels, 2, 1)[3], 255);
  assert.equal(readPixel(effectiveMaskPixels, 3, 3)[3], 0);
});

test('can keep local clean-base edits limited to the supplied alpha mask', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'clean-base-local-candidate-'));
  const basePath = path.join(projectRoot, 'source', 'q-companion-base-idle.png');
  const maskPath = path.join(projectRoot, 'masks', 'q-companion-base-idle-red-side-bow-mask.png');
  await writePngFixture({
    filePath: basePath,
    pixels: [
      { x: 0, y: 1, rgba: [252, 172, 196, 255] },
      { x: 1, y: 1, rgba: [180, 20, 50, 255] },
      { x: 2, y: 1, rgba: [178, 22, 55, 255] },
    ],
  });
  await writePngFixture({
    filePath: maskPath,
    pixels: [{ x: 1, y: 1, rgba: [255, 255, 255, 255] }],
  });

  await createCompanionCleanBaseLocalCandidates({
    projectRoot,
    poses: ['idle'],
    baseImagePattern: 'source/q-companion-base-{pose}.png',
    maskPattern: 'masks/q-companion-base-{pose}-red-side-bow-mask.png',
    outputPattern: 'docs/superpowers/audits/clean-base-edit-candidates/local-v001/q-companion-base-{pose}.png',
    effectiveMaskOutputPattern:
      'docs/superpowers/audits/clean-base-edit-candidates/local-v001/masks/q-companion-base-{pose}-effective-mask.png',
    expandConnectedRedPixels: false,
    redPixelDilationPx: 0,
  });
  const outputPixels = await readPngRgbaPixels(path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'q-companion-base-idle.png',
  ));
  const effectiveMaskPixels = await readPngRgbaPixels(path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-candidates',
    'local-v001',
    'masks',
    'q-companion-base-idle-effective-mask.png',
  ));

  assert.notDeepEqual(readPixel(outputPixels, 1, 1), [180, 20, 50, 255]);
  assert.deepEqual(readPixel(outputPixels, 2, 1), [178, 22, 55, 255]);
  assert.equal(readPixel(effectiveMaskPixels, 1, 1)[3], 255);
  assert.equal(readPixel(effectiveMaskPixels, 2, 1)[3], 0);
});

test('rejects local clean-base candidate outputs outside audit candidate root', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'clean-base-local-candidate-'));

  await assert.rejects(
    () =>
      createCompanionCleanBaseLocalCandidates({
        projectRoot,
        poses: ['idle'],
        baseImagePattern: 'source/q-companion-base-{pose}.png',
        maskPattern: 'masks/q-companion-base-{pose}-red-side-bow-mask.png',
        outputPattern: 'apps/web/public/live2d/study-companion/base/q-companion-base-{pose}.png',
      }),
    /outputPattern must resolve inside clean-base edit candidate audit root/u,
  );
});

function readPixel(pngPixels, x, y) {
  const pixelOffset = (y * pngPixels.width + x) * PNG_CHANNEL_COUNT;
  return [
    pngPixels.rgba[pixelOffset],
    pngPixels.rgba[pixelOffset + 1],
    pngPixels.rgba[pixelOffset + 2],
    pngPixels.rgba[pixelOffset + 3],
  ];
}

async function writePngFixture({ filePath, pixels, width = 4, height = 4 }) {
  await writeFileWithDirectory(filePath, encodeRgbaPng({
    width,
    height,
    rgba: createRgbaPixels({ height, pixels, width }),
  }));
}

async function writeFileWithDirectory(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content);
}

function createRgbaPixels({ width, height, pixels }) {
  const rgba = Buffer.alloc(width * height * PNG_CHANNEL_COUNT);

  for (const pixel of pixels) {
    const pixelOffset = (pixel.y * width + pixel.x) * PNG_CHANNEL_COUNT;
    rgba[pixelOffset] = pixel.rgba[0];
    rgba[pixelOffset + 1] = pixel.rgba[1];
    rgba[pixelOffset + 2] = pixel.rgba[2];
    rgba[pixelOffset + 3] = pixel.rgba[3];
  }

  return rgba;
}

function encodeRgbaPng({ width, height, rgba }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = PNG_BIT_DEPTH;
  ihdr[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  ihdr[10] = PNG_COMPRESSION_METHOD;
  ihdr[11] = PNG_FILTER_METHOD;
  ihdr[12] = PNG_INTERLACE_METHOD;

  const scanlineLength = width * PNG_CHANNEL_COUNT;
  const scanlines = Buffer.alloc((scanlineLength + 1) * height);
  for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
    const scanlineOffset = rowIndex * (scanlineLength + 1);
    scanlines[scanlineOffset] = PNG_FILTER_NONE;
    rgba.copy(scanlines, scanlineOffset + 1, rowIndex * scanlineLength, (rowIndex + 1) * scanlineLength);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', deflateSync(scanlines)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(createCrc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function createCrc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}
