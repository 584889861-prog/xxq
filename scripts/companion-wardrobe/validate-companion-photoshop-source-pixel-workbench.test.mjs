import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  validateCompanionPhotoshopSourcePixelWorkbench,
} from './validate-companion-photoshop-source-pixel-workbench.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;

test('passes when Photoshop output preserves source pixels and visible mask pixels exactly', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  await writeFixtureWorkbench({
    candidatePixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
      { x: 2, y: 0, rgba: [99, 99, 99, 0] },
    ],
    expectedPixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
      { x: 2, y: 0, rgba: [0, 0, 0, 0] },
    ],
    projectRoot,
    sourcePixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
      { x: 2, y: 0, rgba: [80, 90, 100, 255] },
    ],
  });

  const report = await validateCompanionPhotoshopSourcePixelWorkbench({
    inputPath: 'photoshop-source-pixel-input.json',
    projectRoot,
    resultPath: 'photoshop-source-pixel-result.json',
  });

  assert.equal(report.status, 'pass');
  assert.deepEqual(report.errors, []);
  assert.equal(report.poseReports[0].sourcePixelStatus, 'pass');
  assert.equal(report.poseReports[0].visibleLayerMatchStatus, 'pass');
});

test('fails when Photoshop output changes semi-transparent source-pixel alpha', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  await writeFixtureWorkbench({
    candidatePixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 64] },
    ],
    expectedPixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
    ],
    projectRoot,
    sourcePixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
    ],
  });

  const report = await validateCompanionPhotoshopSourcePixelWorkbench({
    inputPath: 'photoshop-source-pixel-input.json',
    projectRoot,
    resultPath: 'photoshop-source-pixel-result.json',
  });

  assert.equal(report.status, 'fail');
  assert.deepEqual(report.errors.map((error) => error.code), [
    'photoshop-output-source-pixel-mismatch',
    'photoshop-output-visible-rgba-mismatch',
  ]);
  assert.equal(report.poseReports[0].sourcePixelStatus, 'fail');
  assert.equal(report.poseReports[0].visibleLayerMatchStatus, 'fail');
  assert.equal(report.poseReports[0].visibleRgbaMismatchCount, 1);
});

test('writes a CLI report without allowing output outside the project root', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  await writeFixtureWorkbench({
    candidatePixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
    expectedPixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
    projectRoot,
    sourcePixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
  });

  const outputPath = path.join(projectRoot, 'reports', 'photoshop-workbench.json');
  await validateCompanionPhotoshopSourcePixelWorkbench({
    inputPath: 'photoshop-source-pixel-input.json',
    outputPath,
    projectRoot,
    resultPath: 'photoshop-source-pixel-result.json',
  });

  const writtenReport = JSON.parse(await readFile(outputPath, 'utf8'));
  assert.equal(writtenReport.status, 'pass');

  await assert.rejects(
    validateCompanionPhotoshopSourcePixelWorkbench({
      inputPath: 'photoshop-source-pixel-input.json',
      outputPath: path.resolve(projectRoot, '..', 'secret-token-report.json'),
      projectRoot,
      resultPath: 'photoshop-source-pixel-result.json',
    }),
    (error) => {
      assert(error instanceof Error);
      assert.match(error.message, /outputPath resolves outside project root/u);
      assert.doesNotMatch(error.message, /secret-token/u);
      return true;
    },
  );
});

async function writeFixtureWorkbench({
  candidatePixels,
  expectedPixels,
  projectRoot,
  sourcePixels,
}) {
  await writeFile(path.join(projectRoot, 'source.png'), createFixturePng({
    width: 3,
    height: 1,
    pixels: sourcePixels,
  }));
  await writeFile(path.join(projectRoot, 'expected-layer.png'), createFixturePng({
    width: 3,
    height: 1,
    pixels: expectedPixels,
  }));
  await writeFile(path.join(projectRoot, 'photoshop-output.png'), createFixturePng({
    width: 3,
    height: 1,
    pixels: candidatePixels,
  }));
  await writeFile(path.join(projectRoot, 'photoshop-source-pixel-result.json'), JSON.stringify({
    status: 'pass',
    processedTaskCount: 1,
  }, null, 2));
  await writeFile(path.join(projectRoot, 'photoshop-source-pixel-input.json'), JSON.stringify({
    itemId: 'sport-buruma',
    slot: 'bottom',
    tasks: [
      {
        pose: 'idle',
        sourceImagePath: 'source.png',
        maskImagePath: 'expected-layer.png',
        layerOutputPath: 'photoshop-output.png',
      },
    ],
  }, null, 2));
}

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-photoshop-source-pixel-'));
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
