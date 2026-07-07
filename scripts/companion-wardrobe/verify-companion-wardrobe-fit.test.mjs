import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

import { verifyWardrobeFitBatch } from './verify-companion-wardrobe-fit.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR = 2;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;
const CANONICAL_CANVAS_SIZE = 1024;
const BLUE_GARMENT_PIXEL = [80, 120, 220, 255];
const SKIN_PIXEL = [242, 184, 145, 255];

test('rejects generated alpha candidates that are not 1024x1024', async () => {
  const fixture = await createFitFixture({
    width: 1254,
    height: 1254,
    visibleRect: [450, 350, 760, 660],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /canvas-size-mismatch/u);
});

test('rejects RGB PNG candidates with a missing-alpha-channel error', async () => {
  const fixture = await createRgbFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [380, 330, 646, 636],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /missing-alpha-channel/u);
});

test('accepts a top layer that covers required top anchors and avoids forbidden skin zones', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [380, 330, 646, 636],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('rejects visible alpha in transparent corner samples', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [380, 330, 646, 636],
    extraRects: [{ rect: [0, 0, 8, 8], color: BLUE_GARMENT_PIXEL }],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /corner-alpha-visible/u);
});

test('rejects top layers that do not cover required pose anchors', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [700, 700, 820, 820],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /missing-required-anchor-coverage/u);
});

test('rejects skin-colored pixels near forbidden hand anchors for top layers', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [380, 330, 646, 636],
    extraRects: [{ rect: [315, 595, 350, 630], color: SKIN_PIXEL }],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /forbidden-skin-pixels/u);
});

test('accepts a bottom layer that covers waist and hip anchors', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [408, 548, 616, 725],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'bottom',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('rejects bottom layers that miss waist and hip anchors', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [700, 700, 820, 820],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'bottom',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /missing-required-anchor-coverage/u);
});

test('accepts legwear layers that cover both ankle anchors', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [390, 780, 632, 965],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'legwear',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('accepts shoe layers that cover both foot anchors', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [360, 890, 660, 1000],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'shoes',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('accepts headwear layers that cover the head anchor without touching body zones', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [430, 90, 595, 245],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'headwear',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('accepts broad brim headwear that sits above the head anchor', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [330, 22, 710, 168],
    extraRects: [
      { rect: [300, 150, 470, 294], color: BLUE_GARMENT_PIXEL },
      { rect: [610, 150, 720, 300], color: BLUE_GARMENT_PIXEL },
    ],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'headwear',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('accepts side hair accessory layers near the head silhouette', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [385, 130, 445, 182],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'hairAccessory',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('rejects hair accessory layers far from the head silhouette', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [700, 190, 735, 230],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'hairAccessory',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /missing-required-anchor-coverage/u);
});

test('accepts accessory layers that attach to at least one configured body anchor', async () => {
  const fixture = await createFitFixture({
    width: CANONICAL_CANVAS_SIZE,
    height: CANONICAL_CANVAS_SIZE,
    visibleRect: [300, 580, 365, 655],
  });

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'accessory',
    imagePaths: { idle: fixture },
    projectRoot: path.dirname(fixture),
  });

  assert.equal(formatErrors(result), '');
  assert.equal(result.status, 'pass');
});

test('records a pose failure when the expected PNG is missing', async () => {
  const fixtureDirectory = await mkdtemp(path.join(tmpdir(), 'companion-fit-missing-'));
  const missingPath = path.join(fixtureDirectory, 'missing.png');

  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: missingPath },
    projectRoot: fixtureDirectory,
  });

  assert.equal(result.status, 'fail');
  assert.match(formatErrors(result), /image-read-failed/u);
});

function createManifestFixture() {
  const idleAnchors = {
    head: { x: 512, y: 206 },
    neck: { x: 512, y: 370 },
    shoulderLeft: { x: 430, y: 404 },
    shoulderRight: { x: 590, y: 404 },
    waist: { x: 512, y: 585 },
    hip: { x: 512, y: 665 },
    handLeft: { x: 332, y: 612 },
    handRight: { x: 690, y: 615 },
    kneeLeft: { x: 455, y: 792 },
    kneeRight: { x: 568, y: 792 },
    ankleLeft: { x: 430, y: 920 },
    ankleRight: { x: 590, y: 920 },
    footLeft: { x: 425, y: 970 },
    footRight: { x: 595, y: 970 },
  };

  return {
    templateAnchors: {
      idle: idleAnchors,
    },
  };
}

async function createFitFixture({
  width,
  height,
  visibleRect,
  extraRects = [],
}) {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-fit-'));
  const fixturePath = path.join(temporaryDirectory, 'candidate.png');
  const rgba = Buffer.alloc(width * height * PNG_CHANNEL_COUNT);

  fillRect({ rgba, width, rect: visibleRect, color: BLUE_GARMENT_PIXEL });
  for (const extraRect of extraRects) {
    fillRect({ rgba, width, rect: extraRect.rect, color: extraRect.color });
  }

  await writeFile(fixturePath, encodeRgbaPng({ width, height, rgba }));
  return fixturePath;
}

async function createRgbFitFixture({
  width,
  height,
  visibleRect,
}) {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-fit-rgb-'));
  const fixturePath = path.join(temporaryDirectory, 'candidate-rgb.png');
  const rgb = Buffer.alloc(width * height * 3);

  fillRgbRect({ rgb, width, rect: visibleRect, color: BLUE_GARMENT_PIXEL });

  await writeFile(fixturePath, encodeRgbPng({ width, height, rgb }));
  return fixturePath;
}

function fillRect({ rgba, width, rect, color }) {
  const [minimumX, minimumY, maximumX, maximumY] = rect;

  for (let y = minimumY; y < maximumY; y += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      const rgbaOffset = (y * width + x) * PNG_CHANNEL_COUNT;
      rgba[rgbaOffset] = color[0];
      rgba[rgbaOffset + 1] = color[1];
      rgba[rgbaOffset + 2] = color[2];
      rgba[rgbaOffset + 3] = color[3];
    }
  }
}

function fillRgbRect({ rgb, width, rect, color }) {
  const [minimumX, minimumY, maximumX, maximumY] = rect;

  for (let y = minimumY; y < maximumY; y += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      const rgbOffset = (y * width + x) * 3;
      rgb[rgbOffset] = color[0];
      rgb[rgbOffset + 1] = color[1];
      rgb[rgbOffset + 2] = color[2];
    }
  }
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
    createPngChunk('IHDR', ihdr),
    createPngChunk('IDAT', deflateSync(scanlines)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeRgbPng({ width, height, rgb }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = PNG_BIT_DEPTH;
  ihdr[9] = PNG_COLOR_TYPE_TRUECOLOR;
  ihdr[10] = PNG_COMPRESSION_METHOD;
  ihdr[11] = PNG_FILTER_METHOD;
  ihdr[12] = PNG_INTERLACE_METHOD;

  const scanlineLength = width * 3;
  const scanlines = Buffer.alloc((scanlineLength + 1) * height);

  for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
    const scanlineOffset = rowIndex * (scanlineLength + 1);
    scanlines[scanlineOffset] = PNG_FILTER_NONE;
    rgb.copy(scanlines, scanlineOffset + 1, rowIndex * scanlineLength, (rowIndex + 1) * scanlineLength);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createPngChunk('IHDR', ihdr),
    createPngChunk('IDAT', deflateSync(scanlines)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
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

function formatErrors(result) {
  return result.errors.map((error) => `${error.code}: ${error.message}`).join('\n');
}
