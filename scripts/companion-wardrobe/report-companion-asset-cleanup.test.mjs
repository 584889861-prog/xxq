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
  assert.deepEqual(report.plannedFileOperations, []);
  assert.equal(report.summary.runtimeRenderableItemCount, 1);
  assert.equal(report.summary.productionPngCount, 4);
  assert.equal(report.summary.imagegenManifestReferenceCount, 1);
  assert.equal(report.summary.orphanImagegenPngCount, 1);
  assert.deepEqual(report.runtimeRenderableItems.map((item) => item.itemId), ['approved-top']);
  assert.deepEqual(report.blockedProductionItems.map((item) => item.itemId), ['blocked-top']);
  assert.deepEqual(report.draftManifestReferences.map((item) => item.itemId), ['draft-top']);
  assert.deepEqual(report.orphanImagegenPngs.map((item) => item.projectRelativePath), [
    'apps/web/public/live2d/study-companion/layers-imagegen/top/orphan/q-companion-idle.png',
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
});

async function createCleanupFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-cleanup-report-'));
  const manifestPath = path.join(
    projectRoot,
    'apps/web/public/live2d/study-companion/wardrobe-manifest.json',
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

  await mkdir(productionDirectory, { recursive: true });
  await mkdir(referencedImagegenDirectory, { recursive: true });
  await mkdir(orphanImagegenDirectory, { recursive: true });
  await mkdir(photoshopLayerDirectory, { recursive: true });
  await mkdir(failedCandidateDirectory, { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(createManifestFixture(), null, 2)}\n`, 'utf8');

  for (const pose of ['idle', 'correct', 'cheer', 'thinking']) {
    await writeFile(path.join(productionDirectory, `q-companion-${pose}.png`), createPngFixture());
  }

  await writeFile(path.join(referencedImagegenDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(orphanImagegenDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(photoshopLayerDirectory, 'q-companion-idle.png'), createPngFixture());
  await writeFile(path.join(failedCandidateDirectory, 'source.png'), createPngFixture());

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
