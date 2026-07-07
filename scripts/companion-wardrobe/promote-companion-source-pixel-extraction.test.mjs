import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  applySourcePixelPromotionToManifest,
  createSourcePixelPromotionPlan,
  promoteCompanionSourcePixelExtraction,
} from './promote-companion-source-pixel-extraction.mjs';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

test('creates deterministic production copy operations from an approved source-pixel batch', () => {
  const batch = createApprovedSourcePixelBatchFixture();
  const plan = createSourcePixelPromotionPlan({
    manifest: createManifestFixture(),
    sourcePixelBatch: batch,
  });

  assert.equal(plan.itemId, 'yellow-flats');
  assert.equal(plan.slot, 'shoes');
  assert.equal(plan.productionImagePattern, '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-{pose}.png');
  assert.deepEqual(plan.copyOperations.map((operation) => operation.pose), REQUIRED_POSES);
  assert.deepEqual(plan.copyOperations[0], {
    pose: 'idle',
    sourceRelativePath:
      'docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/layers/q-companion-idle.png',
    targetPublicPath: '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-idle.png',
  });
});

test('applies production source-pixel fields without approving mix-and-match', () => {
  const updatedManifest = applySourcePixelPromotionToManifest({
    manifest: createManifestFixture(),
    itemId: 'yellow-flats',
    productionImagePattern: '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-{pose}.png',
    contentHashesByPose: {
      idle: 'sha256:idle',
      correct: 'sha256:correct',
      cheer: 'sha256:cheer',
      thinking: 'sha256:thinking',
    },
  });
  const updatedItem = updatedManifest.items.find((item) => item.id === 'yellow-flats');

  assert.equal(updatedItem.sourceMode, 'production-png');
  assert.equal(updatedItem.approvalStatus, 'blocked');
  assert.equal(updatedItem.approvedForMixAndMatch, false);
  assert.equal(updatedItem.blockedReason, 'manifest-approval-required');
  assert.equal(updatedItem.parts[0].imagePattern, '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-{pose}.png');
  assert.match(updatedItem.parts[0].contentHash, /^sha256:[a-f0-9]{64}$/u);
  assert.deepEqual(updatedItem.parts[0].poseContentHashes, {
    idle: 'sha256:idle',
    correct: 'sha256:correct',
    cheer: 'sha256:cheer',
    thinking: 'sha256:thinking',
  });
});

test('copies approved source-pixel layers into production and records hashes', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'source-pixel-promote-'));
  const manifestPath = path.join(projectRoot, 'apps/web/public/live2d/study-companion/wardrobe-manifest.json');
  const batchPath = path.join(
    projectRoot,
    'docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/source-pixel-extraction-batch.json',
  );
  const copyLogPath = path.join(projectRoot, 'docs/superpowers/audits/companion-dressup-source-pixel-production-copy-log.md');

  await writeJson(manifestPath, createManifestFixture());
  await writeJson(batchPath, createApprovedSourcePixelBatchFixture());

  for (const pose of REQUIRED_POSES) {
    await writeFixtureFile(
      path.join(
        projectRoot,
        `docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/layers/q-companion-${pose}.png`,
      ),
      `source-pixel-${pose}`,
    );
  }

  const result = await promoteCompanionSourcePixelExtraction({
    batchPath,
    copyLogPath,
    manifestPath,
    projectRoot,
  });
  const updatedManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const updatedItem = updatedManifest.items.find((item) => item.id === 'yellow-flats');

  assert.equal(result.itemId, 'yellow-flats');
  assert.equal(Object.keys(result.contentHashesByPose).length, REQUIRED_POSES.length);
  assert.equal(updatedItem.sourceMode, 'production-png');
  assert.equal(updatedItem.approvedForMixAndMatch, false);
  assert.equal(updatedItem.approvalStatus, 'blocked');
  assert.equal(updatedItem.blockedReason, 'manifest-approval-required');

  for (const pose of REQUIRED_POSES) {
    const productionBytes = await readFile(
      path.join(
        projectRoot,
        `apps/web/public/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-${pose}.png`,
      ),
      'utf8',
    );
    assert.equal(productionBytes, `source-pixel-${pose}`);
    assert.match(updatedItem.parts[0].poseContentHashes[pose], /^sha256:[a-f0-9]{64}$/u);
  }

  const copyLog = await readFile(copyLogPath, 'utf8');
  assert.match(copyLog, /source-pixel shoes\/yellow-flats/u);
  assert.match(copyLog, /q-companion-idle\.png/u);
});

test('replaces existing blocked production files for the same item', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'source-pixel-promote-replace-blocked-'));
  const manifestPath = path.join(projectRoot, 'apps/web/public/live2d/study-companion/wardrobe-manifest.json');
  const batchPath = path.join(
    projectRoot,
    'docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/source-pixel-extraction-batch.json',
  );
  const copyLogPath = path.join(projectRoot, 'docs/superpowers/audits/companion-dressup-source-pixel-production-copy-log.md');

  await writeJson(manifestPath, createManifestFixture({
    sourceMode: 'production-png',
    approvalStatus: 'blocked',
    approvedForMixAndMatch: false,
    imagePattern: '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-{pose}.png',
  }));
  await writeJson(batchPath, createApprovedSourcePixelBatchFixture());

  for (const pose of REQUIRED_POSES) {
    await writeFixtureFile(
      path.join(
        projectRoot,
        `docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/layers/q-companion-${pose}.png`,
      ),
      `new-source-pixel-${pose}`,
    );
    await writeFixtureFile(
      path.join(
        projectRoot,
        `apps/web/public/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-${pose}.png`,
      ),
      `old-blocked-production-${pose}`,
    );
  }

  await promoteCompanionSourcePixelExtraction({
    batchPath,
    copyLogPath,
    manifestPath,
    projectRoot,
  });

  for (const pose of REQUIRED_POSES) {
    const productionBytes = await readFile(
      path.join(
        projectRoot,
        `apps/web/public/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-${pose}.png`,
      ),
      'utf8',
    );
    assert.equal(productionBytes, `new-source-pixel-${pose}`);
  }
});

test('rejects replacing already approved production files', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'source-pixel-promote-keep-approved-'));
  const manifestPath = path.join(projectRoot, 'apps/web/public/live2d/study-companion/wardrobe-manifest.json');
  const batchPath = path.join(
    projectRoot,
    'docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/source-pixel-extraction-batch.json',
  );
  const copyLogPath = path.join(projectRoot, 'docs/superpowers/audits/companion-dressup-source-pixel-production-copy-log.md');

  await writeJson(manifestPath, createManifestFixture({
    sourceMode: 'production-png',
    approvalStatus: 'approved',
    approvedForMixAndMatch: true,
    imagePattern: '/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-{pose}.png',
  }));
  await writeJson(batchPath, createApprovedSourcePixelBatchFixture());

  for (const pose of REQUIRED_POSES) {
    await writeFixtureFile(
      path.join(
        projectRoot,
        `docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/layers/q-companion-${pose}.png`,
      ),
      `new-source-pixel-${pose}`,
    );
    await writeFixtureFile(
      path.join(
        projectRoot,
        `apps/web/public/live2d/study-companion/layers-production/shoes/yellow-flats/q-companion-${pose}.png`,
      ),
      `approved-production-${pose}`,
    );
  }

  await assert.rejects(
    () =>
      promoteCompanionSourcePixelExtraction({
        batchPath,
        copyLogPath,
        manifestPath,
        projectRoot,
      }),
    /target production file already exists with different content/u,
  );
});

test('rejects source-visible fragment batches for production copy', () => {
  const batch = {
    ...createApprovedSourcePixelBatchFixture(),
    status: 'source-visible-fragment-pass',
    productionCopyAllowed: false,
    reviewGate: {
      status: 'pass',
      productionCopyAllowed: false,
      decision: {
        status: 'source-visible-fragment-pass',
      },
    },
  };

  assert.throws(
    () =>
      createSourcePixelPromotionPlan({
        manifest: createManifestFixture(),
        sourcePixelBatch: batch,
      }),
    /source-pixel batch must be production-copy approved/u,
  );
});

test('rejects approved-looking source-pixel batches without a passing deletion gate', () => {
  const batch = createApprovedSourcePixelBatchFixture({
    sourcePixelDeletionGate: undefined,
  });

  assert.throws(
    () =>
      createSourcePixelPromotionPlan({
        manifest: createManifestFixture(),
        sourcePixelBatch: batch,
      }),
    /source-pixel batch must have a passing source-pixel deletion gate before promotion/u,
  );
});

test('rejects approved-looking source-pixel batches without a passing anchor coverage gate', () => {
  const batch = createApprovedSourcePixelBatchFixture({
    sourcePixelAnchorCoverageGate: undefined,
  });

  assert.throws(
    () =>
      createSourcePixelPromotionPlan({
        manifest: createManifestFixture(),
        sourcePixelBatch: batch,
      }),
    /source-pixel batch must have a passing source-pixel anchor coverage gate before promotion/u,
  );
});

test('rejects manifest slot mismatches', () => {
  assert.throws(
    () =>
      createSourcePixelPromotionPlan({
        manifest: createManifestFixture({ slot: 'legwear' }),
        sourcePixelBatch: createApprovedSourcePixelBatchFixture(),
      }),
    /manifest item slot mismatch/u,
  );
});

test('rejects source layer paths outside the source-pixel extraction directory', () => {
  const batch = createApprovedSourcePixelBatchFixture({
    outputLayers: {
      ...createOutputLayersFixture(),
      idle: 'apps/web/public/live2d/study-companion/layers-imagegen/shoes/yellow-flats/q-companion-idle.png',
    },
  });

  assert.throws(
    () =>
      createSourcePixelPromotionPlan({
        manifest: createManifestFixture(),
        sourcePixelBatch: batch,
      }),
    /source layer must stay inside docs\/superpowers\/audits\/source-pixel-extractions/u,
  );
});

function createManifestFixture({
  approvedForMixAndMatch = false,
  approvalStatus = 'draft',
  imagePattern,
  slot = 'shoes',
  sourceMode = 'imagegen-layer',
} = {}) {
  return {
    poses: REQUIRED_POSES,
    items: [
      {
        id: 'yellow-flats',
        slot,
        label: '黄色圆头鞋',
        sourceMode,
        approvalStatus,
        approvedForMixAndMatch,
        parts: [
          {
            id: slot,
            drawOrder: 700,
            imagePattern: imagePattern ?? `/live2d/study-companion/layers-imagegen/${slot}/yellow-flats/q-companion-{pose}.png`,
          },
        ],
      },
    ],
  };
}

function createApprovedSourcePixelBatchFixture(overrides = {}) {
  return {
    schemaVersion: 1,
    batchId: 'shoes-yellow-flats-v001',
    slot: 'shoes',
    itemId: 'yellow-flats',
    partRole: 'base',
    status: 'pass',
    outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001',
    outputLayers: createOutputLayersFixture(),
    fitResult: {
      status: 'pass',
    },
    semanticGate: {
      status: 'pass',
    },
    sourcePixelDeletionGate: {
      status: 'pass',
      mismatchedPixelCount: 0,
      visibleWhereSourceTransparentPixelCount: 0,
    },
    sourcePixelAnchorCoverageGate: {
      status: 'pass',
      missingAnchorCount: 0,
      errors: [],
    },
    reviewGate: {
      status: 'pass',
      productionCopyAllowed: true,
      decision: {
        status: 'approved-for-production-copy',
      },
    },
    productionCopyAllowed: true,
    ...overrides,
  };
}

function createOutputLayersFixture() {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      `docs/superpowers/audits/source-pixel-extractions/shoes-yellow-flats-v001/layers/q-companion-${pose}.png`,
    ]),
  );
}

async function writeJson(filePath, document) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
}

async function writeFixtureFile(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content);
}
