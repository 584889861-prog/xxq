import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { deflateSync, inflateSync } from 'node:zlib';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./extract-companion-source-pixel-layer.py', import.meta.url);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;

test('extracts only included source pixels inside the allowed bbox without recoloring', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const reportPath = path.join(temporaryProjectRoot, 'out', 'report.json');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 4, 4, [250, 248, 245, 255]);
  setPixel(sourcePixels, 16, 5, 4, [12, 36, 102, 255]);
  setPixel(sourcePixels, 16, 6, 4, [244, 184, 145, 255]);
  setPixel(sourcePixels, 16, 4, 13, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '2,2,12,12',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
    '--include-rgb-range',
    'navy:0,40,20,70,80,140',
    '--exclude-rgb-range',
    'skin:230,255,160,220,120,190',
    '--report-path',
    reportPath,
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 4, 4), [250, 248, 245, 255]);
  assert.deepEqual(readPixel(outputPixels, 5, 4), [12, 36, 102, 255]);
  assert.equal(readPixel(outputPixels, 6, 4)[3], 0);
  assert.equal(readPixel(outputPixels, 4, 13)[3], 0);

  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.visibleAlphaPixels, 2);
  assert.deepEqual(report.visibleBBox, {
    minX: 4,
    minY: 4,
    maxX: 5,
    maxY: 4,
  });
  assert.equal(report.sourcePixelPreserving, true);
});

test('retro gym top profile keeps white and navy shirt pixels while excluding skin pixels', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'retro-gym-top.png');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 6, 5, [246, 243, 239, 255]);
  setPixel(sourcePixels, 16, 7, 5, [18, 39, 104, 255]);
  setPixel(sourcePixels, 16, 8, 5, [246, 182, 152, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--profile',
    'retro-gym-sport-top',
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 6, 5), [246, 243, 239, 255]);
  assert.deepEqual(readPixel(outputPixels, 7, 5), [18, 39, 104, 255]);
  assert.equal(readPixel(outputPixels, 8, 5)[3], 0);
});

test('exclude bbox removes included colors from forbidden body regions', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 4, 4, [250, 248, 245, 255]);
  setPixel(sourcePixels, 16, 10, 10, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
    '--exclude-bbox',
    '8,8,12,12',
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 4, 4), [250, 248, 245, 255]);
  assert.equal(readPixel(outputPixels, 10, 10)[3], 0);
});

test('include bbox limits extraction to explicit garment regions', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 4, 4, [250, 248, 245, 255]);
  setPixel(sourcePixels, 16, 10, 10, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--include-bbox',
    '2,2,6,6',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 4, 4), [250, 248, 245, 255]);
  assert.equal(readPixel(outputPixels, 10, 10)[3], 0);
});

test('include polygon limits extraction to pixels inside the polygon mask', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const reportPath = path.join(temporaryProjectRoot, 'out', 'report.json');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 3, 3, [250, 248, 245, 255]);
  setPixel(sourcePixels, 16, 11, 11, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--include-polygon',
    '1,1 8,1 1,8',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
    '--report-path',
    reportPath,
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 3, 3), [250, 248, 245, 255]);
  assert.equal(readPixel(outputPixels, 11, 11)[3], 0);

  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.deepEqual(report.includePolygons, [
    {
      points: [
        { x: 1, y: 1 },
        { x: 8, y: 1 },
        { x: 1, y: 8 },
      ],
    },
  ]);
});

test('exclude polygon removes included pixels inside the polygon mask', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const reportPath = path.join(temporaryProjectRoot, 'out', 'report.json');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 3, 3, [250, 248, 245, 255]);
  setPixel(sourcePixels, 16, 11, 11, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--exclude-polygon',
    '1,1 8,1 1,8',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
    '--report-path',
    reportPath,
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.equal(readPixel(outputPixels, 3, 3)[3], 0);
  assert.deepEqual(readPixel(outputPixels, 11, 11), [250, 248, 245, 255]);

  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.deepEqual(report.excludePolygons, [
    {
      points: [
        { x: 1, y: 1 },
        { x: 8, y: 1 },
        { x: 1, y: 8 },
      ],
    },
  ]);
});

test('exclude rgb range bbox removes matching contamination while preserving other pixels', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outputPath = path.join(temporaryProjectRoot, 'out', 'layer.png');
  const sourcePixels = createTransparentPixels({ width: 16, height: 16 });

  setPixel(sourcePixels, 16, 4, 4, [18, 39, 104, 255]);
  setPixel(sourcePixels, 16, 10, 10, [18, 39, 104, 255]);
  setPixel(sourcePixels, 16, 10, 9, [250, 248, 245, 255]);
  await writeFile(sourcePath, createPngBuffer({ width: 16, height: 16, pixels: sourcePixels }));

  await execFileAsync('python', [
    fileUrlToPath(SCRIPT_PATH),
    '--project-root',
    temporaryProjectRoot,
    '--source',
    sourcePath,
    '--out',
    outputPath,
    '--allowed-bbox',
    '0,0,16,16',
    '--include-rgb-range',
    'white:240,255,240,255,240,255',
    '--include-rgb-range',
    'navy:0,40,20,70,80,140',
    '--exclude-rgb-range-bbox',
    'navy-bottom:0,40,20,70,80,140@8,8,12,12',
  ]);

  const outputPixels = await readPngRgbaPixels(outputPath);
  assert.deepEqual(readPixel(outputPixels, 4, 4), [18, 39, 104, 255]);
  assert.equal(readPixel(outputPixels, 10, 10)[3], 0);
  assert.deepEqual(readPixel(outputPixels, 10, 9), [250, 248, 245, 255]);
});

test('rejects output paths outside the project root', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(temporaryProjectRoot, 'source.png');
  const outsideOutputPath = path.join(tmpdir(), `outside-layer-${Date.now()}.png`);

  await writeFile(sourcePath, createPngBuffer({
    width: 4,
    height: 4,
    pixels: createTransparentPixels({ width: 4, height: 4 }),
  }));

  await assert.rejects(
    () =>
      execFileAsync('python', [
        fileUrlToPath(SCRIPT_PATH),
        '--project-root',
        temporaryProjectRoot,
        '--source',
        sourcePath,
        '--out',
        outsideOutputPath,
        '--allowed-bbox',
        '0,0,4,4',
        '--profile',
        'retro-gym-sport-top',
      ]),
    /resolves outside project root/u,
  );
});

async function createTemporaryProjectRoot() {
  return await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-layer-'));
}

function createTransparentPixels({ width, height }) {
  return Buffer.alloc(width * height * PNG_CHANNEL_COUNT);
}

function setPixel(pixels, width, x, y, rgba) {
  const pixelOffset = (y * width + x) * PNG_CHANNEL_COUNT;
  for (let channelIndex = 0; channelIndex < PNG_CHANNEL_COUNT; channelIndex += 1) {
    pixels[pixelOffset + channelIndex] = rgba[channelIndex];
  }
}

function readPixel(image, x, y) {
  const pixelOffset = (y * image.width + x) * PNG_CHANNEL_COUNT;
  return Array.from(image.pixels.subarray(pixelOffset, pixelOffset + PNG_CHANNEL_COUNT));
}

function createPngBuffer({ width, height, pixels }) {
  const scanlineLength = 1 + width * PNG_CHANNEL_COUNT;
  const rawImageData = Buffer.alloc(scanlineLength * height);

  for (let y = 0; y < height; y += 1) {
    const scanlineOffset = y * scanlineLength;
    rawImageData[scanlineOffset] = PNG_FILTER_NONE;
    pixels.copy(
      rawImageData,
      scanlineOffset + 1,
      y * width * PNG_CHANNEL_COUNT,
      (y + 1) * width * PNG_CHANNEL_COUNT,
    );
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    createPngChunk('IHDR', createIhdrPayload({ width, height })),
    createPngChunk('IDAT', deflateSync(rawImageData)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIhdrPayload({ width, height }) {
  const payload = Buffer.alloc(13);
  payload.writeUInt32BE(width, 0);
  payload.writeUInt32BE(height, 4);
  payload[8] = PNG_BIT_DEPTH;
  payload[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  payload[10] = PNG_COMPRESSION_METHOD;
  payload[11] = PNG_FILTER_METHOD;
  payload[12] = PNG_INTERLACE_METHOD;
  return payload;
}

function createPngChunk(type, payload) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(payload.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(calculateCrc32(Buffer.concat([typeBuffer, payload])), 0);
  return Buffer.concat([lengthBuffer, typeBuffer, payload, crcBuffer]);
}

async function readPngRgbaPixels(filePath) {
  const pngBuffer = await readFile(filePath);
  assert.equal(pngBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE), true);

  let offset = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  const idatChunks = [];

  while (offset < pngBuffer.length) {
    const chunkLength = pngBuffer.readUInt32BE(offset);
    const chunkType = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkPayload = pngBuffer.subarray(offset + 8, offset + 8 + chunkLength);
    offset += 12 + chunkLength;

    if (chunkType === 'IHDR') {
      width = chunkPayload.readUInt32BE(0);
      height = chunkPayload.readUInt32BE(4);
      assert.equal(chunkPayload[9], PNG_COLOR_TYPE_TRUECOLOR_ALPHA);
    }

    if (chunkType === 'IDAT') {
      idatChunks.push(chunkPayload);
    }
  }

  const rawImageData = inflateSync(Buffer.concat(idatChunks));
  const pixels = Buffer.alloc(width * height * PNG_CHANNEL_COUNT);
  const scanlineLength = 1 + width * PNG_CHANNEL_COUNT;

  for (let y = 0; y < height; y += 1) {
    const scanlineOffset = y * scanlineLength;
    assert.equal(rawImageData[scanlineOffset], PNG_FILTER_NONE);
    rawImageData.copy(
      pixels,
      y * width * PNG_CHANNEL_COUNT,
      scanlineOffset + 1,
      scanlineOffset + scanlineLength,
    );
  }

  return { width, height, pixels };
}

function calculateCrc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function fileUrlToPath(fileUrl) {
  return fileUrl.pathname.replace(/^\/([A-Za-z]:)/u, '$1');
}
