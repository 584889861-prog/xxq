import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';

import {
  createCompanionCleanBaseEditRequestPackage,
  writeCompanionCleanBaseEditRequestPackage,
} from './create-companion-clean-base-edit-request-package.mjs';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-clean-base-edit-request-package.mjs', import.meta.url);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BIT_DEPTH = 8;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;

test('creates four-pose clean base image edit tasks with strict same-coordinate mask contract', () => {
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
    poses: ['idle', 'correct', 'cheer', 'thinking'],
  });

  assert.equal(requestPackage.schemaVersion, 1);
  assert.equal(requestPackage.status, 'ready');
  assert.equal(requestPackage.operationType, 'clean-base-red-side-bow-removal');
  assert.equal(requestPackage.productionCopyAllowed, false);
  assert.equal(requestPackage.manifestApprovalAllowed, false);
  assert.equal(requestPackage.maskDilationPx, 10);
  assert.deepEqual(requestPackage.outputHardSpec, createOutputHardSpecFixture());
  assert.equal(requestPackage.tasks.length, 4);

  const idleTask = requestPackage.tasks[0];

  assert.equal(idleTask.taskId, '2026-07-06-clean-base-red-side-bow-removal-v001-idle');
  assert.equal(idleTask.pose, 'idle');
  assert.equal(idleTask.url, '/v1/images/edits');
  assert.equal(idleTask.generatorModeRequirement, 'native-image-edit-clean-base-red-side-bow-removal');
  assert.equal(idleTask.outputPath, 'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-idle.png');
  assert.equal(idleTask.maskOutputPath, 'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-idle-red-side-bow-mask.png');
  assert.deepEqual(idleTask.inputImages.map((inputImage) => inputImage.role), [
    'edit-target-current-base',
    'same-coordinate-red-side-bow-alpha-mask-source',
  ]);
  assert.equal(idleTask.inputImages[0].path, 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png');
  assert.equal(idleTask.inputImages[0].editTarget, true);
  assert.equal(idleTask.inputImages[0].required, true);
  assert.equal(idleTask.inputImages[0].directImageEditTarget, true);
  assert.equal(idleTask.inputImages[0].geometryAuthority, true);
  assert.equal(idleTask.inputImages[0].pixelPreservationOutsideMaskRequired, true);
  assert.equal(idleTask.inputImages[1].path, 'apps/web/public/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-idle.png');
  assert.equal(idleTask.inputImages[1].maskSource, true);
  assert.equal(idleTask.inputImages[1].editTarget, false);
  assert.equal(idleTask.maskContract.sourceLayerPath, idleTask.inputImages[1].path);
  assert.equal(idleTask.editEndpointContract.requiredInputImageCount, 1);
  assert.equal(idleTask.editEndpointContract.editTargetRole, 'edit-target-current-base');
  assert.equal(idleTask.maskContract.dilationPx, 10);
  assert.equal(idleTask.maskContract.maskOutputPath, idleTask.maskOutputPath);
  assert.deepEqual(idleTask.outputHardSpec, createOutputHardSpecFixture());
  assert.equal(idleTask.productionCopyAllowed, false);
  assert.equal(idleTask.manifestApprovalAllowed, false);
  assert.match(idleTask.positivePrompt, /Use case: precise-object-edit/u);
  assert.match(idleTask.positivePrompt, /Image 1: edit target/u);
  assert.match(idleTask.positivePrompt, /remove only the red side bow/u);
  assert.match(idleTask.positivePrompt, /masked edit only/u);
  assert.match(idleTask.positivePrompt, /outside the mask must remain pixel-identical/u);
  assert.match(idleTask.positivePrompt, /inside the mask reconstruct matching pink hair only/u);
  assert.match(idleTask.positivePrompt, /preserve face, eyes, glasses, mouth/u);
  assert.match(idleTask.positivePrompt, /preserve body, pose, clothing, hands, legs/u);
  assert.match(idleTask.positivePrompt, /1024x1024 transparent PNG RGBA/u);
  assert.match(idleTask.positivePrompt, /do not crop, trim, resize, scale, rotate, or shift/u);
  assert.match(idleTask.positivePrompt, /no nude, undressed, underwear-only, anatomy, or skin-detail body generation/u);
  assert.doesNotMatch(idleTask.positivePrompt, /remove the character subject|keep only the clothing|standalone garment/iu);
  assert.match(idleTask.negativePrompt, /red bow/u);
  assert.match(idleTask.negativePrompt, /changed eyes/u);
  assert.match(idleTask.negativePrompt, /changed glasses/u);
  assert.match(idleTask.negativePrompt, /body change/u);
  assert.match(idleTask.negativePrompt, /clothing change/u);
  assert.match(idleTask.negativePrompt, /opaque background/u);
  assert.equal(idleTask.promptHash, `sha256:${createHash('sha256').update(idleTask.positivePrompt).digest('hex')}`);
  assert.equal(idleTask.negativePromptHash, `sha256:${createHash('sha256').update(idleTask.negativePrompt).digest('hex')}`);
  assert.equal(requestPackage.packageHash, `sha256:${createHash('sha256').update(JSON.stringify(requestPackage.hashInputs)).digest('hex')}`);
});

test('writes package files, JSONL edit requests, prompt files, and derived alpha masks', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const outputDirectory = 'docs/superpowers/audits/clean-base-edit-request-packages';
  const summaryPath = 'docs/superpowers/audits/clean-base-edit-request-packages-summary.json';

  await createPoseFixture({
    projectRoot,
    pose: 'idle',
    basePixels: [
      { x: 1, y: 1, rgba: [250, 180, 190, 255] },
      { x: 2, y: 1, rgba: [250, 180, 190, 255] },
    ],
    bowPixels: [{ x: 2, y: 2, rgba: [190, 20, 50, 255] }],
  });

  const result = await writeCompanionCleanBaseEditRequestPackage({
    projectRoot,
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
    poses: ['idle'],
    outputDirectory,
    summaryPath,
    canvasSize: 4,
    maskDilationPx: 1,
  });

  const packageDirectory = path.join(projectRoot, outputDirectory, '2026-07-06-clean-base-red-side-bow-removal-v001');
  const requestPackage = JSON.parse(await readFile(path.join(packageDirectory, 'request-package.json'), 'utf8'));
  const requests = (await readFile(path.join(packageDirectory, 'requests.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  const maskImage = await readPngRgbaPixels(path.join(packageDirectory, 'masks', 'q-companion-base-idle-red-side-bow-mask.png'));
  const summary = JSON.parse(await readFile(path.join(projectRoot, summaryPath), 'utf8'));

  assert.equal(result.packagePath, 'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/request-package.json');
  assert.equal(requestPackage.tasks.length, 1);
  assert.equal(requestPackage.tasks[0].maskContract.dilationPx, 1);
  assert.equal(requestPackage.tasks[0].outputHardSpec.width, 4);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/v1/images/edits');
  assert.equal(requests[0].body.prompt, requestPackage.tasks[0].positivePrompt);
  assert.equal(requests[0].body.generatorModeRequirement, 'native-image-edit-clean-base-red-side-bow-removal');
  assert.equal(requests[0].body.mask, requestPackage.tasks[0].maskOutputPath);
  assert.equal(requests[0].body.outputPath, requestPackage.tasks[0].outputPath);
  assert.equal(requests[0].body.inputImages[0].path, requestPackage.tasks[0].baseImagePath);
  assert.equal((await readFile(path.join(packageDirectory, 'prompts', 'idle.positive.txt'), 'utf8')).trim(), requestPackage.tasks[0].positivePrompt);
  assert.equal((await readFile(path.join(packageDirectory, 'prompts', 'idle.negative.txt'), 'utf8')).trim(), requestPackage.tasks[0].negativePrompt);
  assert.equal(maskImage.width, 4);
  assert.equal(maskImage.height, 4);
  assert.equal(readAlphaAt(maskImage, 2, 2), 255);
  assert.equal(readAlphaAt(maskImage, 1, 2), 255);
  assert.equal(readAlphaAt(maskImage, 3, 2), 255);
  assert.equal(readAlphaAt(maskImage, 0, 0), 0);
  assert.equal(summary.totalTaskCount, 1);
  assert.equal(summary.productionCopyAllowed, false);
  assert.equal(summary.manifestApprovalAllowed, false);
});

test('rejects unsafe path segments before writing clean base edit requests', async () => {
  assert.throws(
    () => createCompanionCleanBaseEditRequestPackage({
      batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
      poses: ['idle/../../bad'],
    }),
    /pose must be a safe path segment/u,
  );
});

test('writes the current clean base edit request package from the CLI', async () => {
  const projectRoot = await createTemporaryProjectRoot();

  await createPoseFixture({
    projectRoot,
    pose: 'idle',
    basePixels: [{ x: 1, y: 1, rgba: [250, 180, 190, 255] }],
    bowPixels: [{ x: 2, y: 2, rgba: [190, 20, 50, 255] }],
  });

  const result = await execFileAsync('node', [
    fileURLToPath(SCRIPT_PATH),
    '--project-root',
    projectRoot,
    '--batch-id',
    '2026-07-06-clean-base-red-side-bow-removal-v001',
    '--poses',
    'idle',
    '--canvas-size',
    '4',
    '--mask-dilation-px',
    '1',
  ]);
  const cliSummary = JSON.parse(result.stdout);

  assert.equal(cliSummary.status, 'ready');
  assert.equal(cliSummary.totalTaskCount, 1);
  assert.equal(cliSummary.productionCopyAllowed, false);
  assert.equal(cliSummary.manifestApprovalAllowed, false);
  assert.equal(cliSummary.packagePath, 'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/request-package.json');
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-clean-base-edit-'));
}

async function createPoseFixture({ projectRoot, pose, basePixels, bowPixels }) {
  const basePath = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base', `q-companion-base-${pose}.png`);
  const bowPath = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'layers-production', 'hairAccessory', 'red-side-bow', `q-companion-${pose}.png`);

  await mkdir(path.dirname(basePath), { recursive: true });
  await mkdir(path.dirname(bowPath), { recursive: true });
  await writeFile(basePath, createFixturePng({ width: 4, height: 4, pixels: basePixels }));
  await writeFile(bowPath, createFixturePng({ width: 4, height: 4, pixels: bowPixels }));
}

function createOutputHardSpecFixture() {
  return {
    width: 1024,
    height: 1024,
    pngMode: 'RGBA',
    colorSpace: 'sRGB',
    background: 'transparent',
    noTrim: true,
    noCrop: true,
    noResize: true,
    noCoordinateShift: true,
  };
}

function readAlphaAt(pngPixels, x, y) {
  return pngPixels.rgba[(y * pngPixels.width + x) * RGBA_CHANNEL_COUNT + 3];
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
