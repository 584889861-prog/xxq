import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';

import {
  validateCompanionSourcePixelMatch,
} from './validate-companion-source-pixel-match.mjs';

const SCRIPT_PATH = fileURLToPath(new URL('./validate-companion-source-pixel-match.mjs', import.meta.url));
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;
const execFileAsync = promisify(execFile);

test('writes a pass report when all visible candidate pixels match source pixels exactly', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(projectRoot, 'source.png');
  const candidatePath = path.join(projectRoot, 'candidate.png');
  const outputPath = path.join(projectRoot, 'reports', 'source-pixel-match.json');

  await writeFile(sourcePath, createFixturePng({
    width: 3,
    height: 2,
    pixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
      { x: 2, y: 0, rgba: [70, 80, 90, 255] },
    ],
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 3,
    height: 2,
    pixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 128] },
    ],
  }));

  const result = await execFileAsync('node', [
    SCRIPT_PATH,
    '--project-root',
    projectRoot,
    '--source',
    'source.png',
    '--candidate',
    'candidate.png',
    '--out',
    outputPath,
  ]);
  const cliSummary = JSON.parse(result.stdout);
  const report = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'pass');
  assert.equal(report.status, 'pass');
  assert.equal(report.width, 3);
  assert.equal(report.height, 2);
  assert.equal(report.sourceWidth, 3);
  assert.equal(report.sourceHeight, 2);
  assert.equal(report.visibleCandidatePixelCount, 2);
  assert.equal(report.matchingPixelCount, 2);
  assert.equal(report.mismatchedPixelCount, 0);
  assert.equal(report.visibleWhereSourceTransparentPixelCount, 0);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.samples, []);
});

test('reports source-pixel-rgba-mismatch for same-coordinate visible pixels with different RGBA values', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(projectRoot, 'source.png');
  const candidatePath = path.join(projectRoot, 'candidate.png');

  await writeFile(sourcePath, createFixturePng({
    width: 2,
    height: 1,
    pixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 255] },
    ],
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 2,
    height: 1,
    pixels: [
      { x: 0, y: 0, rgba: [10, 20, 31, 255] },
      { x: 1, y: 0, rgba: [40, 50, 60, 255] },
    ],
  }));

  const report = await validateCompanionSourcePixelMatch({
    projectRoot,
    sourcePath: 'source.png',
    candidatePath: 'candidate.png',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.visibleCandidatePixelCount, 2);
  assert.equal(report.matchingPixelCount, 1);
  assert.equal(report.mismatchedPixelCount, 1);
  assert.equal(report.visibleWhereSourceTransparentPixelCount, 0);
  assert.deepEqual(report.errors.map((error) => error.code), ['source-pixel-rgba-mismatch']);
  assert.deepEqual(report.samples[0], {
    code: 'source-pixel-rgba-mismatch',
    x: 0,
    y: 0,
    sourceRgba: [10, 20, 30, 255],
    candidateRgba: [10, 20, 31, 255],
  });
});

test('reports candidate-visible-where-source-transparent for visible candidate pixels over transparent source pixels', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(projectRoot, 'source.png');
  const candidatePath = path.join(projectRoot, 'candidate.png');

  await writeFile(sourcePath, createFixturePng({
    width: 2,
    height: 1,
    pixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 2,
    height: 1,
    pixels: [
      { x: 0, y: 0, rgba: [10, 20, 30, 255] },
      { x: 1, y: 0, rgba: [70, 80, 90, 255] },
    ],
  }));

  const report = await validateCompanionSourcePixelMatch({
    projectRoot,
    sourcePath: 'source.png',
    candidatePath: 'candidate.png',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.visibleCandidatePixelCount, 2);
  assert.equal(report.matchingPixelCount, 1);
  assert.equal(report.mismatchedPixelCount, 0);
  assert.equal(report.visibleWhereSourceTransparentPixelCount, 1);
  assert.deepEqual(report.errors.map((error) => error.code), ['candidate-visible-where-source-transparent']);
  assert.deepEqual(report.samples[0], {
    code: 'candidate-visible-where-source-transparent',
    x: 1,
    y: 0,
    sourceRgba: [0, 0, 0, 0],
    candidateRgba: [70, 80, 90, 255],
  });
});

test('reports source-pixel-canvas-mismatch when source and candidate dimensions differ', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(projectRoot, 'source.png');
  const candidatePath = path.join(projectRoot, 'candidate.png');

  await writeFile(sourcePath, createFixturePng({
    width: 3,
    height: 2,
    pixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
  }));
  await writeFile(candidatePath, createFixturePng({
    width: 2,
    height: 2,
    pixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
  }));

  const report = await validateCompanionSourcePixelMatch({
    projectRoot,
    sourcePath: 'source.png',
    candidatePath: 'candidate.png',
  });

  assert.equal(report.status, 'fail');
  assert.equal(report.width, 2);
  assert.equal(report.height, 2);
  assert.equal(report.sourceWidth, 3);
  assert.equal(report.sourceHeight, 2);
  assert.equal(report.visibleCandidatePixelCount, 1);
  assert.equal(report.matchingPixelCount, 0);
  assert.equal(report.mismatchedPixelCount, 0);
  assert.equal(report.visibleWhereSourceTransparentPixelCount, 0);
  assert.deepEqual(report.errors.map((error) => error.code), ['source-pixel-canvas-mismatch']);
  assert.deepEqual(report.samples[0], {
    code: 'source-pixel-canvas-mismatch',
    sourceWidth: 3,
    sourceHeight: 2,
    candidateWidth: 2,
    candidateHeight: 2,
  });
});

test('rejects paths that resolve outside project root without echoing sensitive path segments', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(projectRoot, 'source.png');
  const sensitiveOutsidePath = path.resolve(projectRoot, '..', 'secret-token-candidate.png');

  await writeFile(sourcePath, createFixturePng({
    width: 1,
    height: 1,
    pixels: [{ x: 0, y: 0, rgba: [10, 20, 30, 255] }],
  }));

  await assert.rejects(
    validateCompanionSourcePixelMatch({
      projectRoot,
      sourcePath: 'source.png',
      candidatePath: sensitiveOutsidePath,
    }),
    (error) => {
      assert(error instanceof Error);
      assert.match(error.message, /candidate resolves outside project root/u);
      assert.doesNotMatch(error.message, /secret-token/u);
      return true;
    },
  );
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-source-pixel-match-'));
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
