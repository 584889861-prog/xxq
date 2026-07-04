import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import { createCompanionRegenerationIntakeReport } from './create-companion-regeneration-intake-report.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;
const CANONICAL_CANVAS_SIZE = 1024;
const BLUE_GARMENT_PIXEL = [80, 120, 220, 255];

test('keeps intake locked when the execution plan is locked', async () => {
  const report = await createCompanionRegenerationIntakeReport({
    executionPlan: {
      status: 'locked',
      authorizedGeneratorMode: null,
      generationLock: {
        locked: true,
        blockedActions: ['built-in-image-gen-retry'],
      },
      executableTasks: [],
      lockedItems: [
        {
          itemId: 'rabbit-sleepwear',
          slot: 'top',
          failedPoses: ['idle'],
          blockedActions: ['built-in-image-gen-retry'],
          reason: 'locked',
        },
      ],
    },
    manifest: createManifestFixture(),
  });

  assert.equal(report.status, 'locked');
  assert.equal(report.totalTaskCount, 0);
  assert.equal(report.items[0].nextState, 'locked');
  assert.equal(report.productionApprovalAllowed, false);
});

test('routes missing generated PNGs back to pending generation', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-intake-missing-'));
  const report = await createCompanionRegenerationIntakeReport({
    executionPlan: createReadyExecutionPlan({
      outputPaths: ['missing.png'],
    }),
    manifest: createManifestFixture(),
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pending-generation');
  assert.equal(report.pendingGenerationTaskCount, 1);
  assert.equal(report.tasks[0].sourceOutfit, 'rabbit-sleepwear');
  assert.equal(
    report.tasks[0].sourceImagePath,
    'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
  );
  assert.equal(report.tasks[0].inputImages[0].inputRole, 'source-image-edit-input');
  assert.equal(report.items[0].nextState, 'pending-generation');
  assert.deepEqual(report.items[0].blockers, ['output-png-missing']);
});

test('routes failed fit checks back to regeneration and passed checks to visual review', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-intake-fit-'));
  await writeFixturePng({
    filePath: path.join(temporaryDirectory, 'pass.png'),
    visibleRect: [380, 330, 646, 636],
  });
  await writeFixturePng({
    filePath: path.join(temporaryDirectory, 'fail.png'),
    visibleRect: [700, 700, 820, 820],
  });

  const report = await createCompanionRegenerationIntakeReport({
    executionPlan: createReadyExecutionPlan({
      outputPaths: ['pass.png', 'fail.png'],
    }),
    manifest: createManifestFixture(),
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'rejected-regenerate');
  assert.equal(report.visualReviewRequiredTaskCount, 1);
  assert.equal(report.rejectedRegenerateTaskCount, 1);
  assert.equal(report.tasks[0].nextState, 'visual-review-required');
  assert.equal(report.tasks[1].nextState, 'rejected-regenerate');
  assert.match(report.tasks[1].errorCodes.join(','), /missing-required-anchor-coverage/u);
  assert.equal(report.items[0].nextState, 'rejected-regenerate');
  assert.equal(report.productionApprovalAllowed, false);
});

function createReadyExecutionPlan({ outputPaths }) {
  return {
    status: 'ready-for-authorized-generator',
    authorizedGeneratorMode: 'native-image-edit-source-pixel-extraction',
    executableTasks: outputPaths.map((outputPath, outputPathIndex) => ({
      taskId: `task-${outputPathIndex}`,
      batchId: 'batch-top-rabbit-sleepwear',
      slot: 'top',
      itemId: 'rabbit-sleepwear',
      partRole: 'base',
      pose: 'idle',
      outputPath,
      promptHash: `sha256:${outputPathIndex}`,
      sourceOutfit: 'rabbit-sleepwear',
      sourceImagePath: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
      inputImages: [
        {
          id: 'full-outfit-source',
          inputRole: 'source-image-edit-input',
          path: 'apps/web/public/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
        },
      ],
    })),
  };
}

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

async function writeFixturePng({ filePath, visibleRect }) {
  const rgba = Buffer.alloc(CANONICAL_CANVAS_SIZE * CANONICAL_CANVAS_SIZE * PNG_CHANNEL_COUNT);
  fillRect({ rgba, width: CANONICAL_CANVAS_SIZE, rect: visibleRect, color: BLUE_GARMENT_PIXEL });
  await writeFile(filePath, encodeRgbaPng({ width: CANONICAL_CANVAS_SIZE, height: CANONICAL_CANVAS_SIZE, rgba }));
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
