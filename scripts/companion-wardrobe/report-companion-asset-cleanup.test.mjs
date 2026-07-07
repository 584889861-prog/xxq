import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createCompanionAssetCleanupReport } from './report-companion-asset-cleanup.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH = 8;

test('creates a dry-run cleanup report without destructive actions', async () => {
  const fixture = await createCleanupFixture();

  const report = await createCompanionAssetCleanupReport({
    projectRoot: fixture.projectRoot,
    generatedAt: '2026-07-04T14:30:00.000Z',
  });

  assert.equal(report.mode, 'dry-run');
  assert.equal(report.destructiveActionsAllowed, false);
  assert.deepEqual(report.plannedFileOperations.map((fileOperation) => ({
    operation: fileOperation.operation,
    sourcePath: fileOperation.sourcePath,
    targetPath: fileOperation.targetPath,
    cleanupPolicy: fileOperation.cleanupPolicy,
  })), [
    {
      operation: 'move',
      sourcePath: 'apps/web/public/live2d/study-companion/layers-imagegen/top/orphan/q-companion-idle.png',
      targetPath: 'docs/superpowers/audits/public-imagegen-orphan-archive/apps/web/public/live2d/study-companion/layers-imagegen/top/orphan/q-companion-idle.png',
      cleanupPolicy: 'archive-only',
    },
  ]);
  assert.equal(report.summary.runtimeRenderableItemCount, 1);
  assert.equal(report.summary.productionReadyItemCount, 0);
  assert.equal(report.summary.readinessBlockedRuntimeRenderableItemCount, 1);
  assert.equal(report.summary.productionPngCount, 4);
  assert.equal(report.summary.imagegenManifestReferenceCount, 1);
  assert.equal(report.summary.orphanImagegenPngCount, 1);
  assert.equal(report.summary.sourcePoseCandidateUnexpectedPngCount, 1);
  assert.equal(report.summary.cleanBaseCandidateDirectoryCount, 1);
  assert.deepEqual(report.runtimeRenderableItems.map((item) => item.itemId), ['approved-top']);
  assert.deepEqual(report.blockedProductionItems.map((item) => item.itemId), ['blocked-top']);
  assert.deepEqual(report.draftManifestReferences.map((item) => item.itemId), ['draft-top']);
  assert.deepEqual(report.orphanImagegenPngs.map((item) => item.projectRelativePath), [
    'apps/web/public/live2d/study-companion/layers-imagegen/top/orphan/q-companion-idle.png',
  ]);
  assert.deepEqual(report.sourcePoseCandidateDirectoryUnexpectedPngs.map((item) => item.projectRelativePath), [
    'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle-built-in-v001-alpha.png',
  ]);
  assert.equal(
    report.assetDirectories.find((assetDirectory) => assetDirectory.id === 'imagegenFailedCandidates')?.cleanupPolicy,
    'archive-only',
  );
  const photoshopLayerDirectoryReport = report.assetDirectories.find((assetDirectory) =>
    assetDirectory.id === 'photoshopLayers'
  );
  assert.equal(photoshopLayerDirectoryReport?.cleanupPolicy, 'archive-only');
  assert.equal(photoshopLayerDirectoryReport?.pngCount, 1);
  const photoshopSourcePixelWorkbenchReport = report.assetDirectories.find((assetDirectory) =>
    assetDirectory.id === 'photoshopSourcePixelWorkbench'
  );
  assert.equal(photoshopSourcePixelWorkbenchReport?.cleanupPolicy, 'archive-only');
  assert.equal(photoshopSourcePixelWorkbenchReport?.role, 'photoshop-source-pixel-mask-evidence');
  assert.equal(photoshopSourcePixelWorkbenchReport?.pngCount, 1);
  const cleanBaseEditCandidatesReport = report.assetDirectories.find((assetDirectory) =>
    assetDirectory.id === 'cleanBaseEditCandidates'
  );
  assert.equal(cleanBaseEditCandidatesReport?.cleanupPolicy, 'archive-only');
  assert.equal(cleanBaseEditCandidatesReport?.role, 'clean-base-candidate-and-failure-evidence');
  assert.equal(cleanBaseEditCandidatesReport?.pngCount, 1);
  const sourcePoseGeometryDiagnosticsReport = report.assetDirectories.find((assetDirectory) =>
    assetDirectory.id === 'sourcePoseGeometryDiagnostics'
  );
  assert.equal(sourcePoseGeometryDiagnosticsReport?.cleanupPolicy, 'archive-only');
  assert.equal(sourcePoseGeometryDiagnosticsReport?.role, 'source-pose-geometry-diagnostic-evidence');
  assert.equal(sourcePoseGeometryDiagnosticsReport?.pngCount, 1);
  const candidateEvidenceReport = report.assetDirectories.find((assetDirectory) =>
    assetDirectory.id === 'candidateEvidence'
  );
  assert.equal(candidateEvidenceReport?.cleanupPolicy, 'archive-only');
  assert.equal(candidateEvidenceReport?.role, 'visual-candidate-review-evidence');
  assert.equal(candidateEvidenceReport?.pngCount, 1);
});

async function createCleanupFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-cleanup-report-'));
  const manifestPath = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/wardrobe-manifest.json',
  );
  const productionReadinessPath = path.join(
    projectRoot,
    'docs/superpowers/audits/companion-dressup-production-readiness-current.json',
  );
  const productionDirectory = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/layers-production/top/approved/top',
  );
  const referencedImagegenDirectory = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/layers-imagegen/top/draft',
  );
  const orphanImagegenDirectory = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/layers-imagegen/top/orphan',
  );
  const photoshopLayerDirectory = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/layers-photoshop/top/processed',
  );
  const failedCandidateDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/imagegen-failed-candidates/failed-top',
  );
  const sourcePoseCandidateDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/source-pose-regeneration-candidates/school-q',
  );
  const photoshopSourcePixelWorkbenchDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005/review',
  );
  const cleanBaseEditCandidateDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-local-v001',
  );
  const sourcePoseGeometryDiagnosticDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/source-pose-geometry-diagnostics',
  );
  const candidateEvidenceDirectory = path.join(
    projectRoot,
    'docs/superpowers/audits/candidate-evidence',
  );

  await mkdir(productionDirectory, { recursive: true });
  await mkdir(referencedImagegenDirectory, { recursive: true });
  await mkdir(orphanImagegenDirectory, { recursive: true });
  await mkdir(photoshopLayerDirectory, { recursive: true });
  await mkdir(failedCandidateDirectory, { recursive: true });
  await mkdir(sourcePoseCandidateDirectory, { recursive: true });
  await mkdir(photoshopSourcePixelWorkbenchDirectory, { recursive: true });
  await mkdir(cleanBaseEditCandidateDirectory, { recursive: true });
  await mkdir(sourcePoseGeometryDiagnosticDirectory, { recursive: true });
  await mkdir(candidateEvidenceDirectory, { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(createManifestFixture(), null, 2)}\n`, 'utf8');
  await writeFile(productionReadinessPath, `${JSON.stringify({
    readyItemIds: [],
    blockedItemIds: ['approved-top'],
  }, null, 2)}\n`, 'utf8');

  for (const pose of ['idle', 'correct', 'cheer', 'thinking']) {
    await writeFile(path.join(productionDirectory, `q-companion-${pose}.png`), createPngFixture());
  }

  await writeFile(path.join(referencedImagegenDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(orphanImagegenDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(photoshopLayerDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(failedCandidateDirectory, 'source.png'), createPngFixture());
  await writeFile(path.join(sourcePoseCandidateDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(sourcePoseCandidateDirectory, 'q-companion-idle-built-in-v001-alpha.png'), createPngFixture());
  await writeFile(path.join(photoshopSourcePixelWorkbenchDirectory, 'q-companion-idle-source-mask-review.png'), createPngFixture());
  await writeFile(path.join(cleanBaseEditCandidateDirectory, 'q-companion-base-idle.png'), createPngFixture());
  await writeFile(path.join(sourcePoseGeometryDiagnosticDirectory, 'school-q-geometry-diagnostic-current.png'), createPngFixture());
  await writeFile(path.join(candidateEvidenceDirectory, 'school-q-geometry-diagnostic-current.png'), createPngFixture());

  return { projectRoot };
}

function createManifestFixture() {
  return {
    schemaVersion: 1,
    canvas: { width: 1024, height: 1024 },
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    masks: [{ id: 'body-front' }],
    items: [
      {
        id: 'approved-top',
        slot: 'top',
        label: 'Approved top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'top',
            role: 'top',
            drawOrder: 500,
            imagePattern: '/live2d/study-companion/layers-production/top/approved/top/q-companion-{pose}.png',
          },
        ],
      },
      {
        id: 'blocked-top',
        slot: 'top',
        label: 'Blocked top',
        sourceMode: 'production-png',
        approvalStatus: 'blocked',
        approvedForMixAndMatch: false,
        blockedReason: 'missing-production-png',
        parts: [
          {
            id: 'top',
            role: 'top',
            drawOrder: 500,
            imagePattern: '/live2d/study-companion/layers-production/top/blocked/top/q-companion-{pose}.png',
          },
        ],
      },
      {
        id: 'draft-top',
        slot: 'top',
        label: 'Draft top',
        sourceMode: 'imagegen-layer',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'top',
            role: 'top',
            drawOrder: 500,
            imagePattern: '/live2d/study-companion/layers-imagegen/top/draft/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createPngFixture() {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(1024, 8);
  ihdr.writeUInt32BE(1024, 12);
  ihdr[16] = PNG_BIT_DEPTH;
  ihdr[17] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  return Buffer.concat([PNG_SIGNATURE, ihdr]);
}
