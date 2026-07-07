import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';

import { runCompanionSourcePixelExtractionBatch } from './create-companion-source-pixel-extraction-batch.mjs';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = fileURLToPath(new URL('./create-companion-source-pixel-extraction-batch.mjs', import.meta.url));
const PROJECT_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..', '..');
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;
const PNG_COMPRESSION_METHOD = 0;
const PNG_FILTER_METHOD = 0;
const PNG_INTERLACE_METHOD = 0;
const PNG_CHANNEL_COUNT = 4;
const PNG_FILTER_NONE = 0;
const CANVAS_SIZE = 1024;

test('fails an otherwise clean source-pixel extraction when the review decision is missing', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-v001');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-school-shirt-v001',
    slot: 'top',
    itemId: 'school-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-school-shirt-v001',
    profile: null,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'fail');
  assert.equal(summary.batchId, 'top-school-shirt-v001');
  assert.equal(summary.productionCopyAllowed, false);
  assert.equal(summary.poseCount, REQUIRED_POSES.length);
  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.reviewGate.status, 'fail');
  assert.equal(summary.reviewGate.errors[0].code, 'source-pixel-review-missing');
  assert.equal(summary.fitResult.checkedPoseCount, REQUIRED_POSES.length);
  assert.equal(summary.fitResultPath, 'audits/top-school-shirt-v001/fit-result.json');

  for (const pose of REQUIRED_POSES) {
    const poseOutputPath = path.join(outputDirectory, 'layers', `q-companion-${pose}.png`);
    const poseReportPath = path.join(outputDirectory, 'reports', `q-companion-${pose}.json`);
    const poseReport = JSON.parse(await readFile(poseReportPath, 'utf8'));

    assert.equal(poseReport.sourcePixelPreserving, true);
    assert.equal(poseReport.productionCopyAllowed, false);
    assert.equal(poseReport.outputPath.endsWith(`q-companion-${pose}.png`), true);
    assert.equal((await readFile(poseOutputPath)).subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE), true);
    assert.equal(summary.extractionReports[pose], `audits/top-school-shirt-v001/reports/q-companion-${pose}.json`);
    assert.equal(summary.outputLayers[pose], `audits/top-school-shirt-v001/layers/q-companion-${pose}.png`);
  }

  const savedSummary = JSON.parse(await readFile(path.join(outputDirectory, 'source-pixel-extraction-batch.json'), 'utf8'));
  assert.deepEqual(savedSummary.outputLayers, summary.outputLayers);
});

test('removes tiny isolated connected fragments when the recipe sets a minimum component size', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-components-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-components');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      includeTinyIsolatedShirtFragment: true,
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-school-shirt-components',
    slot: 'top',
    itemId: 'school-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-school-shirt-components',
    profile: null,
    minimumConnectedComponentAlphaPixels: 32,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.sourcePixelDeletionGate.status, 'pass');
  assert.equal(summary.reviewGate.status, 'fail');

  for (const pose of REQUIRED_POSES) {
    const poseOutputPath = path.join(outputDirectory, 'layers', `q-companion-${pose}.png`);
    const poseReportPath = path.join(outputDirectory, 'reports', `q-companion-${pose}.json`);
    const poseOutput = await readPngRgbaPixels(poseOutputPath);
    const poseReport = JSON.parse(await readFile(poseReportPath, 'utf8'));

    assert.equal(poseReport.minimumConnectedComponentAlphaPixels, 32);
    assert.equal(poseReport.removedSmallConnectedComponentAlphaPixels, 25);
    assert.deepEqual(readPixelRgba(poseOutput, 366, 316), [0, 0, 0, 0]);
    assert.deepEqual(readPixelRgba(poseOutput, 400, 340), [250, 250, 250, 255]);
  }
});

test('passes only after a source-pixel extraction has a complete approved review decision', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-approved-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-approved');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'top-school-shirt-approved',
    status: 'approved-for-production-copy',
    productionCopyAllowed: true,
    fitGateStatus: 'pass',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    sourcePixelAnchorCoverageGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/top-school-shirt-approved/contact-sheet.png',
    semanticChecks: {
      sourceVisibleFragmentsOnly: 'pass',
      noNonSourcePixelAddition: 'pass',
      frontFacingTop: 'pass',
      noBackNecklineVisible: 'pass',
      noBackCollarVisible: 'pass',
      noRearSleeveOpeningVisible: 'pass',
      noBackSleeveCuffVisible: 'pass',
      noGarmentBacksideCompletion: 'pass',
      transparentOpeningCutouts: 'pass',
      noInpaintedOpeningFabric: 'pass',
      noSkinRemnants: 'pass',
      noBottomSlotContamination: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-school-shirt-approved',
    slot: 'top',
    itemId: 'school-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-school-shirt-approved',
    profile: null,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'pass');
  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.reviewGate.status, 'pass');
  assert.equal(summary.reviewGate.reviewPath, 'audits/top-school-shirt-approved/source-pixel-extraction-review.json');
  assert.equal(summary.sourcePixelDeletionGate.status, 'pass');
  assert.equal(summary.sourcePixelDeletionGate.mismatchedPixelCount, 0);
  assert.equal(summary.sourcePixelDeletionGate.visibleWhereSourceTransparentPixelCount, 0);
  assert.equal(summary.productionCopyAllowed, true);
});

test('fails an approved-looking source-pixel extraction when output pixels are repainted', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-repainted-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-repainted');
  const temporaryExtractorDirectory = await mkdtemp(path.join(PROJECT_ROOT, '.tmp-companion-repainting-extractor-'));
  const extractorPath = path.join(temporaryExtractorDirectory, 'repainting-extractor.py');

  try {
    await createManifestFixture(temporaryProjectRoot);
    await createRepaintingExtractorFixture(extractorPath);

    for (const pose of REQUIRED_POSES) {
      await createSourceFixture({
        filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      });
    }

    await mkdir(outputDirectory, { recursive: true });
    await writeFile(
      path.join(outputDirectory, 'contact-sheet.png'),
      createPngBuffer({
        width: 1,
        height: 1,
        pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
      }),
    );
    await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
      schemaVersion: 1,
      batchId: 'top-school-shirt-repainted',
      status: 'approved-for-production-copy',
      productionCopyAllowed: true,
      fitGateStatus: 'pass',
      semanticGateStatus: 'pass',
      sourcePixelDeletionGateStatus: 'pass',
      sourcePixelAnchorCoverageGateStatus: 'pass',
      checkedPoses: REQUIRED_POSES,
      reviewedContactSheetPath: 'audits/top-school-shirt-repainted/contact-sheet.png',
      semanticChecks: {
        sourceVisibleFragmentsOnly: 'pass',
        noNonSourcePixelAddition: 'pass',
        frontFacingTop: 'pass',
        noBackNecklineVisible: 'pass',
        noBackCollarVisible: 'pass',
        noRearSleeveOpeningVisible: 'pass',
        noBackSleeveCuffVisible: 'pass',
        noGarmentBacksideCompletion: 'pass',
        transparentOpeningCutouts: 'pass',
        noInpaintedOpeningFabric: 'pass',
        noSkinRemnants: 'pass',
        noBottomSlotContamination: 'pass',
      },
      blockingFindings: [],
    });
    await writeJsonFixture(recipePath, {
      schemaVersion: 1,
      batchId: 'top-school-shirt-repainted',
      slot: 'top',
      itemId: 'school-shirt',
      partRole: 'base',
      sourcePattern: 'sources/q-companion-{pose}.png',
      outputDirectory: 'audits/top-school-shirt-repainted',
      profile: null,
      includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
      excludeRgbRanges: ['skin:220,255,145,220,105,190'],
      allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
    });

    const summary = await runCompanionSourcePixelExtractionBatch({
      projectRoot: temporaryProjectRoot,
      recipePath,
      extractorPath,
    });

    assert.equal(summary.status, 'fail');
    assert.equal(summary.fitResult.status, 'pass');
    assert.equal(summary.semanticGate.status, 'pass');
    assert.equal(summary.sourcePixelDeletionGate.status, 'fail');
    assert.equal(summary.sourcePixelDeletionGate.mismatchedPixelCount, REQUIRED_POSES.length);
    assert.equal(summary.sourcePixelDeletionGate.errors[0].code, 'source-pixel-rgba-mismatch');
    assert.equal(summary.reviewGate.status, 'fail');
    assert.equal(summary.reviewGate.errors[0].code, 'source-pixel-review-deletion-gate-mismatch');
    assert.equal(summary.productionCopyAllowed, false);
  } finally {
    await rm(temporaryExtractorDirectory, { recursive: true, force: true });
  }
});

test('fails an approved-looking source-pixel extraction when transparent openings are filled with generated pixels', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-filled-opening-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-filled-opening');
  const temporaryExtractorDirectory = await mkdtemp(path.join(PROJECT_ROOT, '.tmp-companion-filled-opening-extractor-'));
  const extractorPath = path.join(temporaryExtractorDirectory, 'filled-opening-extractor.py');

  try {
    await createManifestFixture(temporaryProjectRoot);
    await createTransparentOpeningFillExtractorFixture(extractorPath);

    for (const pose of REQUIRED_POSES) {
      await createSourceFixture({
        filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      });
    }

    await mkdir(outputDirectory, { recursive: true });
    await writeFile(
      path.join(outputDirectory, 'contact-sheet.png'),
      createPngBuffer({
        width: 1,
        height: 1,
        pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
      }),
    );
    await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
      schemaVersion: 1,
      batchId: 'top-school-shirt-filled-opening',
      status: 'approved-for-production-copy',
      productionCopyAllowed: true,
      fitGateStatus: 'pass',
      semanticGateStatus: 'pass',
      sourcePixelDeletionGateStatus: 'pass',
      sourcePixelAnchorCoverageGateStatus: 'pass',
      checkedPoses: REQUIRED_POSES,
      reviewedContactSheetPath: 'audits/top-school-shirt-filled-opening/contact-sheet.png',
      semanticChecks: {
        sourceVisibleFragmentsOnly: 'pass',
        noNonSourcePixelAddition: 'pass',
        frontFacingTop: 'pass',
        noBackNecklineVisible: 'pass',
        noBackCollarVisible: 'pass',
        noRearSleeveOpeningVisible: 'pass',
        noBackSleeveCuffVisible: 'pass',
        noGarmentBacksideCompletion: 'pass',
        transparentOpeningCutouts: 'pass',
        noInpaintedOpeningFabric: 'pass',
        noSkinRemnants: 'pass',
        noBottomSlotContamination: 'pass',
      },
      blockingFindings: [],
    });
    await writeJsonFixture(recipePath, {
      schemaVersion: 1,
      batchId: 'top-school-shirt-filled-opening',
      slot: 'top',
      itemId: 'school-shirt',
      partRole: 'base',
      sourcePattern: 'sources/q-companion-{pose}.png',
      outputDirectory: 'audits/top-school-shirt-filled-opening',
      profile: null,
      includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
      excludeRgbRanges: ['skin:220,255,145,220,105,190'],
      allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
    });

    const summary = await runCompanionSourcePixelExtractionBatch({
      projectRoot: temporaryProjectRoot,
      recipePath,
      extractorPath,
    });

    assert.equal(summary.status, 'fail');
    assert.equal(summary.sourcePixelDeletionGate.status, 'fail');
    assert.equal(summary.sourcePixelDeletionGate.visibleWhereSourceTransparentPixelCount, REQUIRED_POSES.length);
    assert.deepEqual(summary.sourcePixelDeletionGate.semanticErrorCodes, [
      'source-pixel-preservation-failed',
      'non-source-pixels-generated',
      'transparent-opening-filled',
    ]);
    assert.equal(summary.sourcePixelDeletionGate.errors[0].code, 'candidate-visible-where-source-transparent');
    assert.equal(summary.reviewGate.errors[0].code, 'source-pixel-review-deletion-gate-mismatch');
    assert.equal(summary.productionCopyAllowed, false);
  } finally {
    await rm(temporaryExtractorDirectory, { recursive: true, force: true });
  }
});

test('fails a top source-pixel review that does not explicitly approve transparent garment openings', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-openings-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-openings');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'top-school-shirt-openings',
    status: 'approved-for-production-copy',
    productionCopyAllowed: true,
    fitGateStatus: 'pass',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    sourcePixelAnchorCoverageGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/top-school-shirt-openings/contact-sheet.png',
    semanticChecks: {
      frontFacingTop: 'pass',
      noBackCollarVisible: 'pass',
      noBackSleeveCuffVisible: 'pass',
      noSkinRemnants: 'pass',
      noBottomSlotContamination: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-school-shirt-openings',
    slot: 'top',
    itemId: 'school-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-school-shirt-openings',
    profile: null,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'fail');
  assert.equal(summary.productionCopyAllowed, false);
  assert.deepEqual(
    summary.reviewGate.errors.map((error) => error.code),
    [
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
      'source-pixel-review-semantic-check-not-pass',
    ],
  );
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /sourceVisibleFragmentsOnly/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /noNonSourcePixelAddition/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /noBackNecklineVisible/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /noRearSleeveOpeningVisible/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /noGarmentBacksideCompletion/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /transparentOpeningCutouts/u);
  assert.match(summary.reviewGate.errors.map((error) => error.message).join('\n'), /noInpaintedOpeningFabric/u);
});

test('uses recipe-specific review semantic checks for non-top source-pixel extraction', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-shoes-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'shoes-white-sneakers.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'shoes-white-sneakers-approved');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createShoesSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'shoes-white-sneakers-approved',
    status: 'approved-for-production-copy',
    productionCopyAllowed: true,
    fitGateStatus: 'pass',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    sourcePixelAnchorCoverageGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/shoes-white-sneakers-approved/contact-sheet.png',
    semanticChecks: {
      noSkinRemnants: 'pass',
      noLegwearContamination: 'pass',
      noFloorShadow: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'shoes-white-sneakers-approved',
    slot: 'shoes',
    itemId: 'white-sneakers',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/shoes-white-sneakers-approved',
    profile: null,
    includeRgbRanges: ['shoe-white:235,255,235,255,235,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,840,660,980'])),
    requiredReviewSemanticChecks: [
      'noSkinRemnants',
      'noLegwearContamination',
      'noFloorShadow',
    ],
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.slot, 'shoes');
  assert.deepEqual(summary.requiredReviewSemanticChecks, [
    'noSkinRemnants',
    'noLegwearContamination',
    'noFloorShadow',
  ]);
  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.reviewGate.status, 'pass');
  assert.equal(summary.productionCopyAllowed, true);
});

test('records a complete rejected-regenerate source-pixel review without production copy', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-rejected-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'shoes-rejected.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'shoes-rejected');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createShoesSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'shoes-rejected',
    status: 'rejected-regenerate',
    productionCopyAllowed: false,
    fitGateStatus: 'pass',
    semanticGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/shoes-rejected/contact-sheet.png',
    semanticChecks: {
      noSkinRemnants: 'pass',
      noLegwearContamination: 'pass',
      noBodyLineArtRemnants: 'fail',
    },
    blockingFindings: [
      {
        code: 'body-line-art-remnants',
        severity: 'P1',
        poses: ['idle'],
        message: 'source-pixel extraction kept non-target body line art',
      },
    ],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'shoes-rejected',
    slot: 'shoes',
    itemId: 'white-sneakers',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/shoes-rejected',
    profile: null,
    includeRgbRanges: ['shoe-white:235,255,235,255,235,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,840,660,980'])),
    requiredReviewSemanticChecks: [
      'noSkinRemnants',
      'noLegwearContamination',
      'noBodyLineArtRemnants',
    ],
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'rejected-regenerate');
  assert.equal(summary.reviewGate.status, 'rejected-regenerate');
  assert.equal(summary.reviewGate.productionCopyAllowed, false);
  assert.equal(summary.reviewGate.errors.length, 0);
  assert.equal(summary.reviewGate.decision.status, 'rejected-regenerate');
  assert.equal(summary.productionCopyAllowed, false);

  const { stdout } = await execFileAsync(process.execPath, [
    SCRIPT_PATH,
    '--recipe',
    recipePath,
    '--project-root',
    temporaryProjectRoot,
  ]);
  assert.match(stdout, /"status": "rejected-regenerate"/u);
});

test('removes disconnected non-target line art outside connected garment seed bboxes', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-connected-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'bottom-connected-buruma.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'bottom-connected-buruma');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createBottomSourceFixtureWithDisconnectedLineArt({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'bottom-connected-buruma',
    slot: 'bottom',
    itemId: 'sport-buruma',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/bottom-connected-buruma',
    profile: null,
    includeRgbRanges: ['buruma-navy:0,70,0,80,45,140'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,500,690,710'])),
    keepConnectedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '430,540,585,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  const idleReport = JSON.parse(
    await readFile(path.join(outputDirectory, 'reports', 'q-companion-idle.json'), 'utf8'),
  );
  const idleLayerPixels = await readPngRgbaPixels(path.join(outputDirectory, 'layers', 'q-companion-idle.png'));
  const disconnectedLinePixelOffset = (560 * CANVAS_SIZE + 650) * PNG_CHANNEL_COUNT;

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.status, 'fail');
  assert.equal(idleReport.removedDisconnectedAlphaPixels, 270);
  assert.deepEqual(idleReport.keepConnectedBBoxes, [
    {
      minX: 430,
      minY: 540,
      maxXExclusive: 585,
      maxYExclusive: 650,
    },
  ]);
  assert.equal(idleLayerPixels.rgba[disconnectedLinePixelOffset + 3], 0);
});

test('keeps dark garment line pixels only inside include rgb range bboxes', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-line-bbox-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'bottom-line-bbox-buruma.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'bottom-line-bbox-buruma');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createBottomSourceFixtureWithLineBBoxes({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'bottom-line-bbox-buruma',
    slot: 'bottom',
    itemId: 'sport-buruma',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/bottom-line-bbox-buruma',
    profile: null,
    includeRgbRanges: ['buruma-fabric:40,70,40,90,100,150'],
    includeRgbRangeBBoxes: Object.fromEntries(
      REQUIRED_POSES.map((pose) => [
        pose,
        ['buruma-deep-seam:0,20,0,35,45,85@500,560,524,650'],
      ]),
    ),
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,500,690,710'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  const idleReport = JSON.parse(
    await readFile(path.join(outputDirectory, 'reports', 'q-companion-idle.json'), 'utf8'),
  );
  const idleLayerPixels = await readPngRgbaPixels(path.join(outputDirectory, 'layers', 'q-companion-idle.png'));
  const insideSeamPixelOffset = (590 * CANVAS_SIZE + 512) * PNG_CHANNEL_COUNT;
  const outsideBodyLinePixelOffset = (590 * CANVAS_SIZE + 650) * PNG_CHANNEL_COUNT;

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.status, 'fail');
  assert.equal(idleReport.includeRgbRangeBBoxes.length, 1);
  assert.equal(idleReport.includeRgbRangeBBoxes[0].name, 'buruma-deep-seam');
  assert.equal(idleLayerPixels.rgba[insideSeamPixelOffset + 3], 255);
  assert.equal(idleLayerPixels.rgba[outsideBodyLinePixelOffset + 3], 0);
});

test('passes per-pose include and exclude polygons from recipe to the extractor', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-polygon-batch-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'headwear-yellow-cloche.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'headwear-yellow-cloche');
  const includePolygonByPose = Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      ['460,140 560,140 560,230 460,230'],
    ]),
  );
  const excludePolygonByPose = Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      ['510,180 535,180 535,205 510,205'],
    ]),
  );

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createHeadwearSourceFixtureWithPolygonTargets({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'headwear-yellow-cloche',
    slot: 'headwear',
    itemId: 'yellow-cloche',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/headwear-yellow-cloche',
    profile: null,
    includeRgbRanges: ['yellow-cloche:230,255,180,225,40,110'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '430,120,760,300'])),
    includePolygons: includePolygonByPose,
    excludePolygons: excludePolygonByPose,
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  const idleReport = JSON.parse(
    await readFile(path.join(outputDirectory, 'reports', 'q-companion-idle.json'), 'utf8'),
  );
  const idleLayerPixels = await readPngRgbaPixels(path.join(outputDirectory, 'layers', 'q-companion-idle.png'));
  const keptHatPixelOffset = (170 * CANVAS_SIZE + 500) * PNG_CHANNEL_COUNT;
  const excludedHatPixelOffset = (190 * CANVAS_SIZE + 520) * PNG_CHANNEL_COUNT;
  const outsideHatPixelOffset = (250 * CANVAS_SIZE + 700) * PNG_CHANNEL_COUNT;

  assert.equal(summary.status, 'fail');
  assert.deepEqual(idleReport.includePolygons, [
    {
      points: [
        { x: 460, y: 140 },
        { x: 560, y: 140 },
        { x: 560, y: 230 },
        { x: 460, y: 230 },
      ],
    },
  ]);
  assert.deepEqual(idleReport.excludePolygons, [
    {
      points: [
        { x: 510, y: 180 },
        { x: 535, y: 180 },
        { x: 535, y: 205 },
        { x: 510, y: 205 },
      ],
    },
  ]);
  assert.equal(idleLayerPixels.rgba[keptHatPixelOffset + 3], 255);
  assert.equal(idleLayerPixels.rgba[excludedHatPixelOffset + 3], 0);
  assert.equal(idleLayerPixels.rgba[outsideHatPixelOffset + 3], 0);
});

test('accepts a reviewed source-visible top fragment with an explicitly optional covered waist anchor', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-fragment-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-visible-fragment.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-visible-fragment');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      shirtBottomExclusive: 520,
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'top-visible-fragment',
    status: 'source-visible-fragment-pass',
    productionCopyAllowed: false,
    sourceVisibleFragmentAllowed: true,
    fitGateStatus: 'fail',
    sourceVisibleFragmentGateStatus: 'pass',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/top-visible-fragment/contact-sheet.png',
    semanticChecks: {
      sourceVisibleFragmentsOnly: 'pass',
      noNonSourcePixelAddition: 'pass',
      frontFacingTop: 'pass',
      noBackNecklineVisible: 'pass',
      noBackCollarVisible: 'pass',
      noRearSleeveOpeningVisible: 'pass',
      noBackSleeveCuffVisible: 'pass',
      noGarmentBacksideCompletion: 'pass',
      transparentOpeningCutouts: 'pass',
      noInpaintedOpeningFabric: 'pass',
      noSkinRemnants: 'pass',
      noBottomSlotContamination: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-visible-fragment',
    slot: 'top',
    itemId: 'source-visible-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-visible-fragment',
    profile: null,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
    sourceVisibleFragmentOptionalAnchors: ['waist'],
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'source-visible-fragment-pass');
  assert.equal(summary.fitResult.status, 'fail');
  assert.equal(summary.sourceVisibleFragmentGate.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.reviewGate.status, 'pass');
  assert.equal(summary.reviewGate.decision.status, 'source-visible-fragment-pass');
  assert.equal(summary.productionCopyAllowed, false);

  const { stdout } = await execFileAsync(process.execPath, [
    SCRIPT_PATH,
    '--recipe',
    recipePath,
    '--project-root',
    temporaryProjectRoot,
  ]);
  assert.match(stdout, /"status": "source-visible-fragment-pass"/u);
});

test('rejects an approved-looking source-pixel extraction when required legwear anchors are missing', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-anchor-gate-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'legwear-left-only.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'legwear-left-only');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createLegwearSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      includeRightLeg: false,
    });
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    path.join(outputDirectory, 'contact-sheet.png'),
    createPngBuffer({
      width: 1,
      height: 1,
      pixels: Buffer.alloc(PNG_CHANNEL_COUNT),
    }),
  );
  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'legwear-left-only',
    status: 'approved-for-production-copy',
    productionCopyAllowed: true,
    fitGateStatus: 'fail',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    sourcePixelAnchorCoverageGateStatus: 'fail',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/legwear-left-only/contact-sheet.png',
    semanticChecks: {
      noSkinRemnants: 'pass',
      noNonTargetSlotContamination: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'legwear-left-only',
    slot: 'legwear',
    itemId: 'left-only-pantyhose',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/legwear-left-only',
    profile: null,
    includeRgbRanges: ['white-legwear:240,255,240,255,240,255'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '410,800,475,930'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'fail');
  assert.equal(summary.fitResult.status, 'fail');
  assert.equal(summary.sourcePixelDeletionGate.status, 'pass');
  assert.equal(summary.sourcePixelAnchorCoverageGate.status, 'fail');
  assert.equal(summary.sourcePixelAnchorCoverageGate.missingAnchorCount, REQUIRED_POSES.length);
  assert.equal(summary.sourcePixelAnchorCoverageGate.errors[0].code, 'source-pixel-source-anchor-missing');
  assert.equal(summary.sourcePixelAnchorCoverageGate.errors[0].anchorName, 'ankleRight');
  assert.equal(summary.reviewGate.status, 'fail');
  assert.equal(
    summary.reviewGate.errors.some((error) => error.code === 'source-pixel-review-anchor-coverage-gate-mismatch'),
    true,
  );
  assert.equal(summary.productionCopyAllowed, false);
});

test('fails an approved review decision when the reviewed contact sheet file is missing', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-missing-contact-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-school-shirt.json');
  const outputDirectory = path.join(temporaryProjectRoot, 'audits', 'top-school-shirt-missing-contact');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
    });
  }

  await writeJsonFixture(path.join(outputDirectory, 'source-pixel-extraction-review.json'), {
    schemaVersion: 1,
    batchId: 'top-school-shirt-missing-contact',
    status: 'approved-for-production-copy',
    productionCopyAllowed: true,
    fitGateStatus: 'pass',
    semanticGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    sourcePixelAnchorCoverageGateStatus: 'pass',
    checkedPoses: REQUIRED_POSES,
    reviewedContactSheetPath: 'audits/top-school-shirt-missing-contact/contact-sheet.png',
    semanticChecks: {
      sourceVisibleFragmentsOnly: 'pass',
      noNonSourcePixelAddition: 'pass',
      frontFacingTop: 'pass',
      noBackNecklineVisible: 'pass',
      noBackCollarVisible: 'pass',
      noRearSleeveOpeningVisible: 'pass',
      noBackSleeveCuffVisible: 'pass',
      noGarmentBacksideCompletion: 'pass',
      transparentOpeningCutouts: 'pass',
      noInpaintedOpeningFabric: 'pass',
      noSkinRemnants: 'pass',
      noBottomSlotContamination: 'pass',
    },
    blockingFindings: [],
  });
  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-school-shirt-missing-contact',
    slot: 'top',
    itemId: 'school-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-school-shirt-missing-contact',
    profile: null,
    includeRgbRanges: ['white-shirt:240,255,240,255,240,255'],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.status, 'fail');
  assert.equal(summary.reviewGate.status, 'fail');
  assert.equal(summary.reviewGate.errors[0].code, 'source-pixel-review-contact-sheet-file-missing');
  assert.equal(summary.productionCopyAllowed, false);
});

test('fails the batch when a top extraction keeps skin-colored subject pixels', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-skin-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-skin-leak.json');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      includeSkinLeak: true,
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-skin-leak-v001',
    slot: 'top',
    itemId: 'skin-leak-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-skin-leak-v001',
    profile: null,
    includeRgbRanges: [
      'white-shirt:240,255,240,255,240,255',
      'pale-skin-leak:230,255,160,245,120,235'
    ],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'fail');
  assert.equal(summary.status, 'fail');
  assert.equal(summary.productionCopyAllowed, false);
  assert.equal(summary.semanticGate.errors.length, REQUIRED_POSES.length);
  assert.equal(summary.semanticGate.errors[0].code, 'non-target-skin-pixels-visible');
});

test('ignores skin-like shirt pixels inside explicit semantic allowed regions', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-skin-like-shirt-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-warm-white-shirt.json');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      shirtRgba: [244, 224, 210, 255],
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-warm-white-shirt-v001',
    slot: 'top',
    itemId: 'warm-white-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-warm-white-shirt-v001',
    profile: null,
    includeRgbRanges: [
      'warm-white-shirt:240,255,210,235,200,220'
    ],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
    semanticAllowedSkinLikeRegions: [
      {
        code: 'warm-white-shirt-body',
        applicableSlots: [
          'top'
        ],
        regions: '390,330,635,620'
      }
    ]
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'pass');
  assert.equal(summary.status, 'fail');
  assert.equal(summary.reviewGate.errors[0].code, 'source-pixel-review-missing');
  assert.equal(summary.semanticGate.poses.idle.skinPixelCount, 0);
  assert.equal(summary.semanticGate.poses.idle.allowedSkinLikePixelCount > 0, true);
});

test('fails the batch when a top extraction keeps lower-garment colored pixels inside a forbidden region', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-batch-bottom-'));
  const recipePath = path.join(temporaryProjectRoot, 'recipes', 'top-bottom-contamination.json');

  await createManifestFixture(temporaryProjectRoot);

  for (const pose of REQUIRED_POSES) {
    await createSourceFixture({
      filePath: path.join(temporaryProjectRoot, 'sources', `q-companion-${pose}.png`),
      includeBottomContamination: true,
    });
  }

  await writeJsonFixture(recipePath, {
    schemaVersion: 1,
    batchId: 'top-bottom-contamination-v001',
    slot: 'top',
    itemId: 'bottom-contaminated-shirt',
    partRole: 'base',
    sourcePattern: 'sources/q-companion-{pose}.png',
    outputDirectory: 'audits/top-bottom-contamination-v001',
    profile: null,
    includeRgbRanges: [
      'white-shirt:240,255,240,255,240,255',
      'dark-bottom:0,95,0,95,35,155',
    ],
    excludeRgbRanges: ['skin:220,255,145,220,105,190'],
    allowedBBoxes: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,310,660,650'])),
    semanticForbiddenColorRegions: [
      {
        code: 'bottom-slot-contamination',
        applicableSlots: ['top'],
        rgbRange: 'dark-bottom:0,95,0,95,35,155',
        maxVisiblePixels: 8,
        regions: Object.fromEntries(REQUIRED_POSES.map((pose) => [pose, '360,512,690,556'])),
      },
    ],
  });

  const summary = await runCompanionSourcePixelExtractionBatch({
    projectRoot: temporaryProjectRoot,
    recipePath,
  });

  assert.equal(summary.fitResult.status, 'pass');
  assert.equal(summary.semanticGate.status, 'fail');
  assert.equal(summary.status, 'fail');
  assert.equal(summary.semanticGate.errors.length, REQUIRED_POSES.length);
  assert.equal(summary.semanticGate.errors[0].code, 'bottom-slot-contamination');
  assert.equal(summary.semanticGate.poses.idle.forbiddenColorRegions[0].visiblePixelCount > 8, true);
});

async function createManifestFixture(projectRoot) {
  const manifestPath = path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'wardrobe-manifest.json');
  const manifest = {
    schemaVersion: 1,
    assetRoot: '/live2d/study-companion',
    canvas: {
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    templateAnchors: Object.fromEntries(
      REQUIRED_POSES.map((pose) => [
        pose,
        {
          head: { x: 512, y: 206 },
          neck: { x: 512, y: 370 },
          shoulderLeft: { x: 430, y: 404 },
          shoulderRight: { x: 590, y: 404 },
          waist: { x: 512, y: 585 },
          hip: { x: 512, y: 665 },
          handLeft: { x: 310, y: 700 },
          handRight: { x: 714, y: 700 },
          kneeLeft: { x: 455, y: 792 },
          kneeRight: { x: 568, y: 792 },
          ankleLeft: { x: 448, y: 878 },
          ankleRight: { x: 576, y: 878 },
          footLeft: { x: 440, y: 922 },
          footRight: { x: 584, y: 922 },
        },
      ]),
    ),
    items: [],
  };

  await writeJsonFixture(manifestPath, manifest);
}

async function createSourceFixture({
  filePath,
  includeBottomContamination = false,
  includeSkinLeak = false,
  includeTinyIsolatedShirtFragment = false,
  shirtRgba = [250, 250, 250, 255],
  shirtBottomExclusive = 620,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);

  fillRectangle({
    pixels,
    left: 390,
    top: 330,
    rightExclusive: 635,
    bottomExclusive: shirtBottomExclusive,
    rgba: shirtRgba,
  });

  if (includeSkinLeak) {
    fillRectangle({
      pixels,
      left: 640,
      top: 430,
      rightExclusive: 650,
      bottomExclusive: 440,
      rgba: [254, 237, 226, 255],
    });
  }

  if (includeTinyIsolatedShirtFragment) {
    fillRectangle({
      pixels,
      left: 365,
      top: 315,
      rightExclusive: 370,
      bottomExclusive: 320,
      rgba: shirtRgba,
    });
  }

  if (includeBottomContamination) {
    fillRectangle({
      pixels,
      left: 460,
      top: 534,
      rightExclusive: 565,
      bottomExclusive: 552,
      rgba: [18, 39, 104, 255],
    });
  }

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

async function createRepaintingExtractorFixture(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, [
    'import argparse',
    'import json',
    'from pathlib import Path',
    'from PIL import Image',
    '',
    'parser = argparse.ArgumentParser()',
    'parser.add_argument("--source", required=True)',
    'parser.add_argument("--out", required=True)',
    'parser.add_argument("--report-path", required=True)',
    'args, _ = parser.parse_known_args()',
    '',
    'source_image = Image.open(args.source).convert("RGBA")',
    'source_image.putpixel((400, 340), (245, 245, 245, 255))',
    'Path(args.out).parent.mkdir(parents=True, exist_ok=True)',
    'source_image.save(args.out)',
    'Path(args.report_path).parent.mkdir(parents=True, exist_ok=True)',
    'Path(args.report_path).write_text(json.dumps({',
    '    "sourcePixelPreserving": False,',
    '    "productionCopyAllowed": False,',
    '    "outputPath": args.out,',
    '}), encoding="utf8")',
    '',
  ].join('\n'), 'utf8');
}

async function createTransparentOpeningFillExtractorFixture(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, [
    'import argparse',
    'import json',
    'from pathlib import Path',
    'from PIL import Image',
    '',
    'parser = argparse.ArgumentParser()',
    'parser.add_argument("--source", required=True)',
    'parser.add_argument("--out", required=True)',
    'parser.add_argument("--report-path", required=True)',
    'args, _ = parser.parse_known_args()',
    '',
    'source_image = Image.open(args.source).convert("RGBA")',
    'source_image.putpixel((370, 320), (250, 250, 250, 255))',
    'Path(args.out).parent.mkdir(parents=True, exist_ok=True)',
    'source_image.save(args.out)',
    'Path(args.report_path).parent.mkdir(parents=True, exist_ok=True)',
    'Path(args.report_path).write_text(json.dumps({',
    '    "sourcePixelPreserving": False,',
    '    "productionCopyAllowed": False,',
    '    "outputPath": args.out,',
    '}), encoding="utf8")',
    '',
  ].join('\n'), 'utf8');
}

async function createShoesSourceFixture({
  filePath,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);

  fillRectangle({
    pixels,
    left: 408,
    top: 890,
    rightExclusive: 474,
    bottomExclusive: 948,
    rgba: [246, 246, 246, 255],
  });
  fillRectangle({
    pixels,
    left: 550,
    top: 890,
    rightExclusive: 616,
    bottomExclusive: 948,
    rgba: [246, 246, 246, 255],
  });

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

async function createLegwearSourceFixture({
  filePath,
  includeRightLeg = true,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);
  const legwearWhite = [248, 248, 248, 255];

  fillRectangle({
    pixels,
    left: 420,
    top: 820,
    rightExclusive: 468,
    bottomExclusive: 932,
    rgba: legwearWhite,
  });

  if (includeRightLeg) {
    fillRectangle({
      pixels,
      left: 552,
      top: 820,
      rightExclusive: 600,
      bottomExclusive: 932,
      rgba: legwearWhite,
    });
  }

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

async function createBottomSourceFixtureWithDisconnectedLineArt({
  filePath,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);
  const burumaNavy = [12, 32, 102, 255];

  fillRectangle({
    pixels,
    left: 420,
    top: 525,
    rightExclusive: 596,
    bottomExclusive: 652,
    rgba: burumaNavy,
  });
  fillRectangle({
    pixels,
    left: 455,
    top: 650,
    rightExclusive: 505,
    bottomExclusive: 690,
    rgba: burumaNavy,
  });
  fillRectangle({
    pixels,
    left: 525,
    top: 650,
    rightExclusive: 575,
    bottomExclusive: 690,
    rgba: burumaNavy,
  });
  fillRectangle({
    pixels,
    left: 650,
    top: 520,
    rightExclusive: 653,
    bottomExclusive: 550,
    rgba: burumaNavy,
  });
  fillRectangle({
    pixels,
    left: 650,
    top: 560,
    rightExclusive: 653,
    bottomExclusive: 590,
    rgba: burumaNavy,
  });
  fillRectangle({
    pixels,
    left: 650,
    top: 600,
    rightExclusive: 653,
    bottomExclusive: 630,
    rgba: burumaNavy,
  });

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

async function createBottomSourceFixtureWithLineBBoxes({
  filePath,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);
  const burumaFabric = [52, 64, 124, 255];
  const burumaDeepLine = [8, 18, 70, 255];

  fillRectangle({
    pixels,
    left: 420,
    top: 525,
    rightExclusive: 596,
    bottomExclusive: 652,
    rgba: burumaFabric,
  });
  fillRectangle({
    pixels,
    left: 455,
    top: 650,
    rightExclusive: 505,
    bottomExclusive: 690,
    rgba: burumaFabric,
  });
  fillRectangle({
    pixels,
    left: 525,
    top: 650,
    rightExclusive: 575,
    bottomExclusive: 690,
    rgba: burumaFabric,
  });
  fillRectangle({
    pixels,
    left: 510,
    top: 560,
    rightExclusive: 514,
    bottomExclusive: 650,
    rgba: burumaDeepLine,
  });
  fillRectangle({
    pixels,
    left: 650,
    top: 560,
    rightExclusive: 654,
    bottomExclusive: 650,
    rgba: burumaDeepLine,
  });

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

async function createHeadwearSourceFixtureWithPolygonTargets({
  filePath,
}) {
  const pixels = Buffer.alloc(CANVAS_SIZE * CANVAS_SIZE * PNG_CHANNEL_COUNT);
  const yellowCloche = [242, 202, 80, 255];

  fillRectangle({
    pixels,
    left: 500,
    top: 170,
    rightExclusive: 501,
    bottomExclusive: 171,
    rgba: yellowCloche,
  });
  fillRectangle({
    pixels,
    left: 520,
    top: 190,
    rightExclusive: 521,
    bottomExclusive: 191,
    rgba: yellowCloche,
  });
  fillRectangle({
    pixels,
    left: 700,
    top: 250,
    rightExclusive: 701,
    bottomExclusive: 251,
    rgba: yellowCloche,
  });

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, createPngBuffer({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    pixels,
  }));
}

function fillRectangle({
  pixels,
  left,
  top,
  rightExclusive,
  bottomExclusive,
  rgba,
}) {
  for (let y = top; y < bottomExclusive; y += 1) {
    for (let x = left; x < rightExclusive; x += 1) {
      const pixelOffset = (y * CANVAS_SIZE + x) * PNG_CHANNEL_COUNT;
      for (let channelIndex = 0; channelIndex < PNG_CHANNEL_COUNT; channelIndex += 1) {
        pixels[pixelOffset + channelIndex] = rgba[channelIndex];
      }
    }
  }
}

function readPixelRgba(pngPixels, x, y) {
  const pixelOffset = (y * pngPixels.width + x) * PNG_CHANNEL_COUNT;
  return Array.from(pngPixels.rgba.subarray(pixelOffset, pixelOffset + PNG_CHANNEL_COUNT));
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

async function writeJsonFixture(filePath, document) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
}
