import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createCompanionSourceEditSmokeGateReport,
  readPngMetadata,
  validateSourceEditSmokeEvidence,
} from './validate-companion-source-edit-smoke.mjs';

test('rejects built-in image edit outputs that become RGB standalone garments', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-edit-smoke-'));
  const outputImagePath = path.join(temporaryDirectory, 'built-in-rejected.png');
  await writeFile(outputImagePath, createPngHeaderFixture({ width: 1237, height: 1271, colorType: 2 }));
  const evidence = createEvidenceFixture({ outputImagePath });

  const result = await validateSourceEditSmokeEvidence({ evidence, projectRoot: temporaryDirectory });

  assert.equal(result.status, 'blocked');
  assert.equal(result.productionCopyAllowed, false);
  assert.equal(result.manifestApprovalAllowed, false);
  assert.deepEqual(result.derivedBlockers, [
    'canvas-size-mismatch',
    'missing-alpha-channel',
  ]);
  assert.match(result.blockers.join('\n'), /standalone-empty-wearable-garment/u);
  assert.match(result.blockers.join('\n'), /hidden-backside-structure-generated/u);
  assert.match(result.blockers.join('\n'), /hidden-back-collar-visible/u);
  assert.match(result.blockers.join('\n'), /hidden-back-sleeve-cuff-visible/u);
  assert.match(result.blockers.join('\n'), /non-source-pixels-generated/u);
  assert.match(result.blockers.join('\n'), /generated-clothing-pixels/u);
  assert.match(result.blockers.join('\n'), /post-removal-cloth-inpainted/u);
  assert.match(result.blockers.join('\n'), /source-segmentation-not-used/u);
  assert.match(result.blockers.join('\n'), /transparent-opening-filled/u);
});

test('fails the gate when a bad smoke output is not explicitly blocked from production', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-edit-smoke-'));
  const outputImagePath = path.join(temporaryDirectory, 'bad-but-allowed.png');
  await writeFile(outputImagePath, createPngHeaderFixture({ width: 1237, height: 1271, colorType: 2 }));
  const evidence = createEvidenceFixture({
    outputImagePath,
    status: 'pass',
    decision: {
      productionCopyAllowed: true,
      manifestApprovalAllowed: true,
    },
    blockers: [],
  });

  const result = await validateSourceEditSmokeEvidence({ evidence, projectRoot: temporaryDirectory });

  assert.equal(result.status, 'fail');
  assert.equal(result.productionCopyAllowed, true);
  assert.equal(result.manifestApprovalAllowed, true);
  assert.match(result.failures.join('\n'), /bad-source-edit-output-not-blocked/u);
  assert.match(result.failures.join('\n'), /production-copy-not-blocked/u);
  assert.match(result.failures.join('\n'), /manifest-approval-not-blocked/u);
});

test('fails the gate when backside and non-source semantic blockers are not recorded', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-edit-smoke-'));
  const outputImagePath = path.join(temporaryDirectory, 'bad-missing-semantic-codes.png');
  await writeFile(outputImagePath, createPngHeaderFixture({ width: 1237, height: 1271, colorType: 2 }));
  const evidence = createEvidenceFixture({
    outputImagePath,
    blockers: [
      'canvas-size-mismatch',
      'missing-alpha-channel',
      'checkerboard-preview-background',
      'source-pixel-preservation-failed',
      'standalone-empty-wearable-garment',
      'hidden-backside-structure-generated',
      'filled-occlusion-holes',
      'not-production-copy-eligible',
    ],
  });

  const result = await validateSourceEditSmokeEvidence({ evidence, projectRoot: temporaryDirectory });

  assert.equal(result.status, 'fail');
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:hidden-back-collar-visible/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:hidden-back-sleeve-cuff-visible/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:non-source-pixels-generated/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:generated-clothing-pixels/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:post-removal-cloth-inpainted/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:source-segmentation-not-used/u);
  assert.match(result.failures.join('\n'), /semantic-blocker-missing:transparent-opening-filled/u);
});

test('creates a gate report from smoke evidence documents', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-edit-smoke-'));
  const outputImagePath = path.join(temporaryDirectory, 'built-in-rejected.png');
  await writeFile(outputImagePath, createPngHeaderFixture({ width: 1237, height: 1271, colorType: 2 }));
  const report = await createCompanionSourceEditSmokeGateReport({
    evidenceDocuments: [createEvidenceFixture({ outputImagePath })],
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.evidenceCount, 1);
  assert.equal(report.blockedEvidenceCount, 1);
  assert.equal(report.failedEvidenceCount, 0);
});

test('reads PNG canvas and color mode from the file header', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-edit-smoke-'));
  const rgbaPath = path.join(temporaryDirectory, 'rgba.png');
  await writeFile(rgbaPath, createPngHeaderFixture({ width: 1024, height: 1024, colorType: 6 }));

  const metadata = await readPngMetadata(rgbaPath);

  assert.deepEqual(metadata, {
    width: 1024,
    height: 1024,
    mode: 'RGBA',
    colorType: 6,
  });
});

function createEvidenceFixture({
  outputImagePath,
  status = 'rejected-regenerate',
  decision = {
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  },
  blockers = [
    'canvas-size-mismatch',
    'missing-alpha-channel',
    'checkerboard-preview-background',
    'source-pixel-preservation-failed',
    'standalone-empty-wearable-garment',
    'hidden-backside-structure-generated',
    'hidden-back-collar-visible',
    'hidden-back-sleeve-cuff-visible',
    'non-source-pixels-generated',
    'generated-clothing-pixels',
    'post-removal-cloth-inpainted',
    'source-segmentation-not-used',
    'empty-wearable-shirt-generated',
    'transparent-opening-filled',
    'filled-occlusion-holes',
    'not-production-copy-eligible',
  ],
} = {}) {
  return {
    generatedAt: '2026-07-05T04:12:44+08:00',
    status,
    generatorMode: 'built-in-image-gen-image-edit-smoke',
    sourceImagePath: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    outputImagePath,
    slot: 'top',
    itemId: 'school-q',
    pose: 'idle',
    blockers,
    decision,
  };
}

function createPngHeaderFixture({ width, height, colorType }) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLength = Buffer.from([0x00, 0x00, 0x00, 0x0d]);
  const ihdrType = Buffer.from('IHDR');
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData.writeUInt8(8, 8);
  ihdrData.writeUInt8(colorType, 9);
  ihdrData.writeUInt8(0, 10);
  ihdrData.writeUInt8(0, 11);
  ihdrData.writeUInt8(0, 12);
  const fakeCrc = Buffer.alloc(4);

  return Buffer.concat([pngSignature, ihdrLength, ihdrType, ihdrData, fakeCrc]);
}
