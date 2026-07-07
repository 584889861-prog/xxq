import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import { createCompanionOutfitExtractionSourceMap } from './create-companion-outfit-extraction-source-map.mjs';

const SOURCE_OUTFIT_MAP = new Map([['top:sailor-top', 'full-sailor']]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;
const VISIBLE_PIXEL = [80, 120, 220, 255];

test('marks existing full outfit sources as source-image edit targets only', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: true });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const fullOutfitSource = sourceMap.items[0].poses[0].fullOutfitSource;

  assert.equal(fullOutfitSource.exists, true);
  assert.equal(fullOutfitSource.referenceRole, 'source-image-edit-target-only');
  assert.equal(fullOutfitSource.geometryAuthority, false);
  assert.equal(fullOutfitSource.missingReason, null);
  assert.equal(fullOutfitSource.allowedUses.includes('source-image-edit-target'), true);
  assert.equal(fullOutfitSource.allowedUses.includes('same-coordinate-pixel-copy'), true);
  assert.equal(fullOutfitSource.allowedUses.includes('garment-construction-reference'), false);
  assert.equal(fullOutfitSource.forbiddenUses.includes('pose-geometry'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('garment-construction-reference'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('reference-only-prompting'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('hidden-backside-inference'), true);
});

test('records a missing reason when the full outfit source is unavailable', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: false });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const fullOutfitSource = sourceMap.items[0].poses[0].fullOutfitSource;

  assert.equal(fullOutfitSource.exists, false);
  assert.equal(fullOutfitSource.referenceRole, 'missing');
  assert.equal(fullOutfitSource.geometryAuthority, false);
  assert.equal(fullOutfitSource.missingReason, 'full-outfit-source-not-found');
});

test('includes the safe base policy and keeps base pose geometry authority explicit', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: true });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const safeBasePolicy = sourceMap.sourceAuthorityPolicy.basePoseAndAnchors.safeBasePolicy;

  assert.equal(sourceMap.summary.safeBasePolicyPresent, true);
  assert.equal(safeBasePolicy.policyId, 'neutral-opaque-base-reference-v1');
  assert.equal(safeBasePolicy.nudeOrUndressedBaseGenerationAllowed, false);
  assert.equal(safeBasePolicy.allowedBaseReferences.includes('neutral-opaque-base'), true);
  assert.equal(safeBasePolicy.mustNotGenerate.includes('nude-body'), true);
  assert.equal(sourceMap.baseSources.byPose.idle.referenceRole, 'geometry-authority-safe-base');
  assert.equal(sourceMap.baseSources.byPose.idle.geometryAuthority, true);
});

test('records pass when full outfit source alpha geometry matches the base pose', async () => {
  const fixture = await createGeometryFixtureProject({
    baseVisibleRect: [30, 24, 90, 160],
    sourceVisibleRect: [34, 26, 94, 162],
  });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const poseGeometryCompatibility = sourceMap.items[0].poses[0].poseGeometryCompatibility;

  assert.equal(poseGeometryCompatibility.status, 'pass');
  assert.equal(sourceMap.summary.poseGeometryCompatibilityPassCount, 1);
  assert.equal(sourceMap.summary.poseGeometryCompatibilityFailCount, 0);
});

test('records fail when full outfit source alpha geometry does not match the base pose', async () => {
  const fixture = await createGeometryFixtureProject({
    baseVisibleRect: [30, 24, 90, 160],
    sourceVisibleRect: [210, 24, 250, 160],
  });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const poseGeometryCompatibility = sourceMap.items[0].poses[0].poseGeometryCompatibility;

  assert.equal(poseGeometryCompatibility.status, 'fail');
  assert.equal(poseGeometryCompatibility.reason, 'full-outfit-alpha-bbox-does-not-match-base-pose');
  assert.equal(sourceMap.summary.poseGeometryCompatibilityPassCount, 0);
  assert.equal(sourceMap.summary.poseGeometryCompatibilityFailCount, 1);
});

async function createFixtureProject({ createFullOutfitSource }) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-map-'));
  const manifestPath = resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/wardrobe-manifest.json');
  const manifest = {
    schemaVersion: 1,
    assetRoot: '/live2d/study-companion',
    canvas: {
      width: 1024,
      height: 1024,
    },
    poses: ['idle'],
    templateAnchors: {
      idle: {
        head: {
          x: 512,
          y: 206,
        },
      },
    },
    items: [
      {
        id: 'sailor-top',
        slot: 'top',
        label: 'Sailor top',
        sourceMode: 'imagegen-layer',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'top',
            drawOrder: 500,
            anchorSetId: 'top-template',
            maskId: 'body-front',
            imagePattern: '/live2d/study-companion/layers-imagegen/top/sailor-top/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };

  await writeFixtureFile(manifestPath, JSON.stringify(manifest, null, 2));
  await writeFixtureFile(
    resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png'),
    'base',
  );
  await writeFixtureFile(
    resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/layers-imagegen/top/sailor-top/q-companion-idle.png'),
    'layer',
  );

  if (createFullOutfitSource) {
    await writeFixtureFile(
      resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/outfits/full-sailor/q-companion-idle.png'),
      'full outfit',
    );
  }

  return {
    projectRoot,
    manifestPath,
  };
}

async function writeFixtureFile(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${content}\n`, 'utf8');
}

async function createGeometryFixtureProject({
  baseVisibleRect,
  sourceVisibleRect,
}) {
  const fixture = await createFixtureProject({ createFullOutfitSource: true });

  await writePngFixture(
    resolveFixturePath(fixture.projectRoot, 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png'),
    baseVisibleRect,
  );
  await writePngFixture(
    resolveFixturePath(fixture.projectRoot, 'apps/web/public/live2d/study-companion/outfits/full-sailor/q-companion-idle.png'),
    sourceVisibleRect,
  );

  return fixture;
}

async function writePngFixture(filePath, visibleRect) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, encodeRgbaPng({
    height: 256,
    rgba: createRgbaPixels({
      height: 256,
      visibleRect,
      width: 256,
    }),
    width: 256,
  }));
}

function createRgbaPixels({
  height,
  visibleRect,
  width,
}) {
  const rgba = Buffer.alloc(width * height * PNG_CHANNEL_COUNT);
  const [minimumX, minimumY, maximumX, maximumY] = visibleRect;

  for (let y = minimumY; y < maximumY; y += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      const rgbaOffset = (y * width + x) * PNG_CHANNEL_COUNT;
      rgba[rgbaOffset] = VISIBLE_PIXEL[0];
      rgba[rgbaOffset + 1] = VISIBLE_PIXEL[1];
      rgba[rgbaOffset + 2] = VISIBLE_PIXEL[2];
      rgba[rgbaOffset + 3] = VISIBLE_PIXEL[3];
    }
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

function resolveFixturePath(projectRoot, relativePath) {
  return path.join(projectRoot, ...relativePath.split('/'));
}
