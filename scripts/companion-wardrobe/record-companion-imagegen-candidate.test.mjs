import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  recordCompanionImagegenCandidate,
} from './record-companion-imagegen-candidate.mjs';

test('requires a source edit target by default for imagegen candidate recording', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-requires-source-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'missing-source-target');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));

  await assert.rejects(
    () =>
      recordCompanionImagegenCandidate({
        sourcePath,
        slot: 'top',
        itemId: 'retro-gym-sport',
        pose: 'idle',
        outputDirectory,
        summaryPath,
        projectRoot: temporaryProjectRoot,
      }),
    /sourceEditTargetPath is required when sourcePixelMatchRequired is true/u,
  );
});

test('records RGB 1254x1254 imagegen output as a failed hard gate candidate', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-rgb-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'retro-gym-sport');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1254, height: 1254, colorType: 2 }));
  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(summaryPath, `${JSON.stringify({ generatedAt: '2026-07-04T00:00:00.000Z', existing: true })}\n`, 'utf8');

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T01:00:00.000Z',
    sourcePixelMatchRequired: false,
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.productionCopyAllowed, false);
  assert.deepEqual(review.errorCodes, ['canvas-size-mismatch', 'missing-alpha-channel']);
  assert.deepEqual(review.expected, {
    width: 1024,
    height: 1024,
    alpha: true,
  });
  assert.deepEqual(review.actual, {
    width: 1254,
    height: 1254,
    bitDepth: 8,
    colorType: 2,
    hasAlpha: false,
  });
  assert.match(review.nextAction, /image-edit extraction/u);
  assert.doesNotMatch(review.nextAction, /Regenerate|regenerate/u);
  assert.equal(review.sourceGeneratedPath, path.basename(sourcePath));
  assert.equal(review.workspaceSourcePath, 'docs/audits/retro-gym-sport/source.png');

  const copiedSource = await readFile(path.join(outputDirectory, 'source.png'));
  assert.deepEqual(copiedSource, createMinimalPngBuffer({ width: 1254, height: 1254, colorType: 2 }));

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.existing, true);
  assert.equal(summary.candidateReviews.length, 1);
  assert.equal(summary.candidateReviews[0].itemId, 'retro-gym-sport');
  assert.equal(summary.candidateReviews[0].reviewPath, 'docs/audits/retro-gym-sport/imagegen-candidate-review.json');
});

test('records RGBA 1024x1024 output as hard gate passed while blocking production copy', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-rgba-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'rabbit-sleepwear');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'rabbit-sleepwear',
    pose: 'thinking',
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T02:00:00.000Z',
    sourcePixelMatchRequired: false,
  });

  assert.equal(review.status, 'passed-hard-gate');
  assert.deepEqual(review.errorCodes, []);
  assert.equal(review.productionCopyAllowed, false);
  assert.match(review.nextAction, /PS layer comparison/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'passed-hard-gate');
  assert.equal(summary.candidateReviews[0].productionCopyAllowed, false);
});

test('semantic rejection evidence fails the candidate even when PNG hard gates pass', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-semantic-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'retro-gym-sport-semantic');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const semanticRejectionPath = path.join(outputDirectory, 'semantic-rejection.json');

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));
  await writeFile(
    semanticRejectionPath,
    `${JSON.stringify({
      status: 'failed-semantic-review',
      semanticErrorCodes: [
        'standalone-empty-shirt',
        'hidden-garment-reconstruction',
        'not-pixel-preserving-extraction',
      ],
      visualFindings: [
        'candidate invents hidden rear collar and sleeve interiors instead of preserving visible source pixels',
      ],
    })}\n`,
    'utf8',
  );

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    semanticRejectionPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T03:00:00.000Z',
    sourcePixelMatchRequired: false,
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['semantic-imagegen-rejection']);
  assert.equal(review.semanticRejectionPath, 'docs/audits/retro-gym-sport-semantic/semantic-rejection.json');
  assert.deepEqual(review.semanticRejection, {
    status: 'failed-semantic-review',
    findingCount: 4,
    semanticErrorCodes: [
      'standalone-empty-shirt',
      'hidden-garment-reconstruction',
      'not-pixel-preserving-extraction',
    ],
  });
  assert.match(review.nextAction, /not pixel-preserving/u);
  assert.match(review.nextAction, /hidden garment reconstruction/u);
  assert.match(review.nextAction, /Do not run PS layer comparison/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'failed-semantic-gate');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['semantic-imagegen-rejection']);
  assert.deepEqual(summary.candidateReviews[0].semanticErrorCodes, [
    'standalone-empty-shirt',
    'hidden-garment-reconstruction',
    'not-pixel-preserving-extraction',
  ]);
  assert.equal(
    summary.candidateReviews[0].semanticRejectionPath,
    'docs/audits/retro-gym-sport-semantic/semantic-rejection.json',
  );
});

test('records a source-pixel match when every visible candidate pixel is preserved from the edit target', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-source-pixel-pass-${Date.now()}.png`);
  const sourceEditTargetPath = path.join(temporaryProjectRoot, 'apps', 'web', 'public', 'source-outfit.png');
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'source-pixel-pass');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const sourceEditPixels = createRgbaPixels({ width: 4, height: 4 });
  const candidatePixels = createRgbaPixels({ width: 4, height: 4 });

  setPixel(sourceEditPixels, { width: 4, x: 1, y: 1, rgba: [240, 20, 20, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 2, y: 1, rgba: [120, 40, 200, 180] });
  setPixel(sourceEditPixels, { width: 4, x: 3, y: 3, rgba: [255, 230, 210, 255] });
  setPixel(candidatePixels, { width: 4, x: 1, y: 1, rgba: [240, 20, 20, 255] });
  setPixel(candidatePixels, { width: 4, x: 2, y: 1, rgba: [120, 40, 200, 180] });

  await mkdir(path.dirname(sourceEditTargetPath), { recursive: true });
  await writeFile(sourceEditTargetPath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));
  await writeFile(sourcePath, createRgbaPngBuffer({ width: 4, height: 4, pixels: candidatePixels }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    sourceEditTargetPath,
    sourcePixelMatchRequired: true,
    expectedWidth: 4,
    expectedHeight: 4,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T04:00:00.000Z',
  });

  assert.equal(review.status, 'passed-hard-gate');
  assert.deepEqual(review.errorCodes, []);
  assert.equal(review.productionCopyAllowed, false);
  assert.equal(review.sourcePixelMatch.status, 'pass');
  assert.equal(review.sourcePixelMatch.visibleCandidatePixelCount, 2);
  assert.equal(review.sourcePixelMatch.matchingPixelCount, 2);
  assert.equal(review.sourcePixelMatch.mismatchedPixelCount, 0);
  assert.equal(review.sourceEditTargetPath, 'apps/web/public/source-outfit.png');
  assert.match(review.nextAction, /source-pixel proof/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].sourcePixelMatch.status, 'pass');
  assert.equal(summary.candidateReviews[0].sourceEditTargetPath, 'apps/web/public/source-outfit.png');
});

test('rejects unchanged source image because character subject removal was not performed', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-source-unchanged-${Date.now()}.png`);
  const sourceEditTargetPath = path.join(temporaryProjectRoot, 'apps', 'web', 'public', 'source-outfit.png');
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'source-unchanged');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const sourceEditPixels = createRgbaPixels({ width: 4, height: 4 });

  setPixel(sourceEditPixels, { width: 4, x: 0, y: 0, rgba: [255, 200, 200, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 1, y: 1, rgba: [240, 20, 20, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 2, y: 2, rgba: [40, 40, 40, 255] });

  await mkdir(path.dirname(sourceEditTargetPath), { recursive: true });
  await writeFile(sourceEditTargetPath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));
  await writeFile(sourcePath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'school-q',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    sourceEditTargetPath,
    sourcePixelMatchRequired: true,
    expectedWidth: 4,
    expectedHeight: 4,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T04:30:00.000Z',
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['subject-removal-not-performed']);
  assert.equal(review.sourcePixelMatch.status, 'pass');
  assert.equal(review.sourceEditExtraction.status, 'fail');
  assert.equal(review.sourceEditExtraction.sourceVisiblePixelCount, 3);
  assert.equal(review.sourceEditExtraction.visibleCandidatePixelCount, 3);
  assert.equal(review.sourceEditExtraction.removedSourceVisiblePixelCount, 0);
  assert.match(review.nextAction, /remove the character\/person subject/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'failed-semantic-gate');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['subject-removal-not-performed']);
  assert.equal(summary.candidateReviews[0].sourceEditExtraction.status, 'fail');
});

test('rejects fully transparent output because Image 1 visible clothing pixels were not preserved', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-empty-extraction-${Date.now()}.png`);
  const sourceEditTargetPath = path.join(temporaryProjectRoot, 'apps', 'web', 'public', 'source-outfit.png');
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'empty-extraction');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const sourceEditPixels = createRgbaPixels({ width: 4, height: 4 });
  const candidatePixels = createRgbaPixels({ width: 4, height: 4 });

  setPixel(sourceEditPixels, { width: 4, x: 1, y: 1, rgba: [240, 20, 20, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 2, y: 2, rgba: [240, 20, 20, 255] });

  await mkdir(path.dirname(sourceEditTargetPath), { recursive: true });
  await writeFile(sourceEditTargetPath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));
  await writeFile(sourcePath, createRgbaPngBuffer({ width: 4, height: 4, pixels: candidatePixels }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'school-q',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    sourceEditTargetPath,
    sourcePixelMatchRequired: true,
    expectedWidth: 4,
    expectedHeight: 4,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T04:40:00.000Z',
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['missing-visible-target-pixels']);
  assert.equal(review.sourcePixelMatch.status, 'pass');
  assert.equal(review.sourceEditExtraction.status, 'fail');
  assert.equal(review.sourceEditExtraction.visibleCandidatePixelCount, 0);
  assert.equal(review.sourceEditExtraction.removedSourceVisiblePixelCount, 2);
  assert.match(review.nextAction, /visible clothing pixels were preserved from Image 1/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['missing-visible-target-pixels']);
  assert.equal(summary.candidateReviews[0].sourceEditExtraction.status, 'fail');
});

test('rejects source-pixel preserving output whose visible bbox exceeds request package allowedBBox', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-bbox-exceeds-${Date.now()}.png`);
  const sourceEditTargetPath = path.join(temporaryProjectRoot, 'apps', 'web', 'public', 'source-outfit.png');
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'bbox-exceeds');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const requestPackagePath = path.join(temporaryProjectRoot, 'docs', 'audits', 'request-package.json');
  const sourceEditPixels = createRgbaPixels({ width: 4, height: 4 });
  const candidatePixels = createRgbaPixels({ width: 4, height: 4 });

  setPixel(sourceEditPixels, { width: 4, x: 0, y: 0, rgba: [240, 20, 20, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 1, y: 1, rgba: [120, 40, 200, 255] });
  setPixel(sourceEditPixels, { width: 4, x: 3, y: 3, rgba: [255, 230, 210, 255] });
  setPixel(candidatePixels, { width: 4, x: 0, y: 0, rgba: [240, 20, 20, 255] });
  setPixel(candidatePixels, { width: 4, x: 1, y: 1, rgba: [120, 40, 200, 255] });

  await mkdir(path.dirname(sourceEditTargetPath), { recursive: true });
  await mkdir(path.dirname(requestPackagePath), { recursive: true });
  await writeFile(sourceEditTargetPath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));
  await writeFile(sourcePath, createRgbaPngBuffer({ width: 4, height: 4, pixels: candidatePixels }));
  await writeFile(
    requestPackagePath,
    `${JSON.stringify({
      tasks: [
        {
          pose: 'idle',
          verificationContract: {
            allowedBBox: {
              minimumX: 1,
              minimumY: 1,
              maximumX: 2,
              maximumY: 2,
            },
          },
        },
      ],
    })}\n`,
    'utf8',
  );

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'school-q',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    requestPackagePath,
    sourceEditTargetPath,
    sourcePixelMatchRequired: true,
    expectedWidth: 4,
    expectedHeight: 4,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T04:45:00.000Z',
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['visible-bbox-outside-allowed-bbox']);
  assert.equal(review.sourcePixelMatch.status, 'pass');
  assert.equal(review.sourceEditExtraction.status, 'pass');
  assert.equal(review.requestPackageGate.status, 'fail');
  assert.deepEqual(review.requestPackageGate.visibleBBox, {
    minimumX: 0,
    minimumY: 0,
    maximumX: 1,
    maximumY: 1,
  });
  assert.match(review.nextAction, /allowedBBox/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['visible-bbox-outside-allowed-bbox']);
  assert.equal(summary.candidateReviews[0].requestPackageGate.status, 'fail');
});

test('rejects image edit output that changes or invents visible garment pixels', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-source-pixel-fail-${Date.now()}.png`);
  const sourceEditTargetPath = path.join(temporaryProjectRoot, 'apps', 'web', 'public', 'source-outfit.png');
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'source-pixel-fail');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const sourceEditPixels = createRgbaPixels({ width: 4, height: 4 });
  const candidatePixels = createRgbaPixels({ width: 4, height: 4 });

  setPixel(sourceEditPixels, { width: 4, x: 1, y: 1, rgba: [240, 20, 20, 255] });
  setPixel(candidatePixels, { width: 4, x: 1, y: 1, rgba: [240, 30, 20, 255] });
  setPixel(candidatePixels, { width: 4, x: 2, y: 2, rgba: [80, 80, 80, 255] });

  await mkdir(path.dirname(sourceEditTargetPath), { recursive: true });
  await writeFile(sourceEditTargetPath, createRgbaPngBuffer({ width: 4, height: 4, pixels: sourceEditPixels }));
  await writeFile(sourcePath, createRgbaPngBuffer({ width: 4, height: 4, pixels: candidatePixels }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'cheer',
    outputDirectory,
    summaryPath,
    sourceEditTargetPath,
    sourcePixelMatchRequired: true,
    expectedWidth: 4,
    expectedHeight: 4,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T05:00:00.000Z',
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['source-pixel-mismatch']);
  assert.equal(review.productionCopyAllowed, false);
  assert.equal(review.sourcePixelMatch.status, 'fail');
  assert.equal(review.sourcePixelMatch.visibleCandidatePixelCount, 2);
  assert.equal(review.sourcePixelMatch.matchingPixelCount, 0);
  assert.equal(review.sourcePixelMatch.mismatchedPixelCount, 2);
  assert.deepEqual(
    review.sourcePixelMatch.mismatchSamples.map((sample) => sample.reason),
    ['source-pixel-rgba-mismatch', 'candidate-visible-where-source-transparent'],
  );
  assert.match(review.nextAction, /source pixel mismatch/u);
  assert.match(review.nextAction, /Do not run PS layer comparison/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'failed-semantic-gate');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['source-pixel-mismatch']);
  assert.equal(summary.candidateReviews[0].sourcePixelMatch.status, 'fail');
});

test('rejects output directories outside the project root', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-outside-${Date.now()}.png`);
  const outputDirectory = path.join(tmpdir(), `outside-companion-candidate-${Date.now()}`);
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));

  await assert.rejects(
    () =>
      recordCompanionImagegenCandidate({
        sourcePath,
        slot: 'top',
        itemId: 'rabbit-sleepwear',
        pose: 'idle',
        outputDirectory,
        summaryPath,
        projectRoot: temporaryProjectRoot,
      }),
    /out-dir resolves outside project root/u,
  );
});

async function createTemporaryProjectRoot() {
  return await mkdtemp(path.join(tmpdir(), 'companion-imagegen-candidate-project-'));
}

function createMinimalPngBuffer({ width, height, colorType }) {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = colorType;
  buffer[26] = 0;
  buffer[27] = 0;
  buffer[28] = 0;
  return buffer;
}

function createRgbaPixels({ width, height }) {
  return Buffer.alloc(width * height * 4);
}

function setPixel(pixels, { width, x, y, rgba }) {
  const pixelOffset = (y * width + x) * 4;

  for (let channelIndex = 0; channelIndex < 4; channelIndex += 1) {
    pixels[pixelOffset + channelIndex] = rgba[channelIndex];
  }
}

function createRgbaPngBuffer({ width, height, pixels }) {
  const rawImageData = Buffer.alloc((1 + width * 4) * height);

  for (let y = 0; y < height; y += 1) {
    const scanlineOffset = y * (1 + width * 4);
    rawImageData[scanlineOffset] = 0;
    pixels.copy(rawImageData, scanlineOffset + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    createPngChunk('IHDR', ihdr),
    createPngChunk('IDAT', deflateSync(rawImageData)),
    createPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createPngChunk(type, payload) {
  const chunk = Buffer.alloc(8 + payload.length + 4);
  chunk.writeUInt32BE(payload.length, 0);
  chunk.write(type, 4, 'ascii');
  payload.copy(chunk, 8);
  return chunk;
}
