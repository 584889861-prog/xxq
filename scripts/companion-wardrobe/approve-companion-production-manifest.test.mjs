import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function loadApprovalModule() {
  try {
    return await import('./approve-companion-production-manifest.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

test('creates a manifest approval plan only when readiness is waiting for manifest approval', async () => {
  const { createManifestApprovalPlan } = await loadApprovalModule();
  const plan = createManifestApprovalPlan({
    manifest: createManifestFixture(),
    readinessReport: createReadinessFixture(),
    itemId: 'loafers',
  });

  assert.equal(plan.itemId, 'loafers');
  assert.equal(plan.slot, 'shoes');
  assert.equal(plan.nextApprovalStatus, 'approved');
  assert.deepEqual(plan.requiredProductionPoses, ['idle', 'correct', 'cheer', 'thinking']);
  assert.deepEqual(plan.productionFiles, {
    idle: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-idle.png',
    correct: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-correct.png',
    cheer: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-cheer.png',
    thinking: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-thinking.png',
  });
});

test('rejects approval when any gate other than manifest approval is still blocking', async () => {
  const { createManifestApprovalPlan } = await loadApprovalModule();

  assert.throws(
    () =>
      createManifestApprovalPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({
          nextState: 'visually-reviewed-required',
          blockers: ['visual-review-pending', 'manifest-not-production-approved'],
        }),
        itemId: 'loafers',
      }),
    /must be in manifest-approved-required/u,
  );
});

test('rejects approval when readiness contains extra blockers despite manifest-approved-required state', async () => {
  const { createManifestApprovalPlan } = await loadApprovalModule();

  assert.throws(
    () =>
      createManifestApprovalPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({
          blockers: ['manifest-not-production-approved', 'photoshop-comparison-required'],
        }),
        itemId: 'loafers',
      }),
    /has unresolved blockers/u,
  );
});

test('rejects approval when readiness lacks source-pixel production-copy evidence', async () => {
  const { createManifestApprovalPlan } = await loadApprovalModule();

  assert.throws(
    () =>
      createManifestApprovalPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({
          sourcePixelExtraction: null,
        }),
        itemId: 'loafers',
      }),
    /source-pixel production-copy approval evidence/u,
  );
});

test('rejects approval when a production pose is missing from readiness evidence', async () => {
  const { createManifestApprovalPlan } = await loadApprovalModule();
  const readinessReport = createReadinessFixture();
  delete readinessReport.items[0].productionFiles.thinking;

  assert.throws(
    () =>
      createManifestApprovalPlan({
        manifest: createManifestFixture(),
        readinessReport,
        itemId: 'loafers',
      }),
    /missing production PNG evidence/u,
  );
});

test('applies manifest approval without changing production image paths or other items', async () => {
  const { applyManifestApproval } = await loadApprovalModule();
  const manifest = createManifestFixture();
  const updatedManifest = applyManifestApproval({
    manifest,
    itemId: 'loafers',
  });
  const approvedItem = updatedManifest.items.find((item) => item.id === 'loafers');
  const untouchedItem = updatedManifest.items.find((item) => item.id === 'pink-sneakers');

  assert.equal(approvedItem.sourceMode, 'production-png');
  assert.equal(approvedItem.approvalStatus, 'approved');
  assert.equal(approvedItem.approvedForMixAndMatch, true);
  assert.equal(approvedItem.blockedReason, undefined);
  assert.equal(
    approvedItem.parts[0].imagePattern,
    '/live2d/study-companion/layers-production/shoes/loafers/q-companion-{pose}.png',
  );
  assert.equal(untouchedItem.approvalStatus, 'blocked');
  assert.equal(untouchedItem.approvedForMixAndMatch, false);
});

test('cli approval rejects stale readiness when production PNGs are missing on disk', async () => {
  const { approveCompanionProductionManifest } = await loadApprovalModule();
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-manifest-approval-'));
  const manifestPath = path.join(projectRoot, 'wardrobe-manifest.json');
  const readinessPath = path.join(projectRoot, 'production-readiness.json');
  const approvalLogPath = path.join(projectRoot, 'approval-log.md');
  await writeFile(manifestPath, `${JSON.stringify(createManifestFixture(), null, 2)}\n`, 'utf8');
  await writeFile(readinessPath, `${JSON.stringify(createReadinessFixture(), null, 2)}\n`, 'utf8');

  await assert.rejects(
    () =>
      approveCompanionProductionManifest({
        manifestPath,
        readinessPath,
        approvalLogPath,
        itemId: 'loafers',
        projectRoot,
      }),
    /missing current production PNG file/u,
  );

  const manifestAfterRejectedApproval = JSON.parse(await readFile(manifestPath, 'utf8'));
  const blockedItem = manifestAfterRejectedApproval.items.find((item) => item.id === 'loafers');
  assert.equal(blockedItem.approvalStatus, 'blocked');
  assert.equal(blockedItem.approvedForMixAndMatch, false);
});

test('cli approval rejects stale readiness when current production files fail fit validation', async () => {
  const { approveCompanionProductionManifest } = await loadApprovalModule();
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-manifest-approval-invalid-'));
  const manifestPath = path.join(projectRoot, 'wardrobe-manifest.json');
  const readinessPath = path.join(projectRoot, 'production-readiness.json');
  const approvalLogPath = path.join(projectRoot, 'approval-log.md');
  await writeFile(manifestPath, `${JSON.stringify(createManifestFixtureWithAnchors(), null, 2)}\n`, 'utf8');
  await writeFile(readinessPath, `${JSON.stringify(createReadinessFixture(), null, 2)}\n`, 'utf8');
  await writeInvalidProductionFiles({ projectRoot });

  await assert.rejects(
    () =>
      approveCompanionProductionManifest({
        manifestPath,
        readinessPath,
        approvalLogPath,
        itemId: 'loafers',
        projectRoot,
      }),
    /current production fit gate failed/u,
  );

  const manifestAfterRejectedApproval = JSON.parse(await readFile(manifestPath, 'utf8'));
  const blockedItem = manifestAfterRejectedApproval.items.find((item) => item.id === 'loafers');
  assert.equal(blockedItem.approvalStatus, 'blocked');
  assert.equal(blockedItem.approvedForMixAndMatch, false);
});

function createManifestFixture() {
  return {
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    items: [
      {
        id: 'loafers',
        slot: 'shoes',
        label: '乐福鞋',
        sourceMode: 'production-png',
        approvalStatus: 'blocked',
        approvedForMixAndMatch: false,
        blockedReason: 'photoshop-comparison-required',
        parts: [
          {
            id: 'base',
            role: 'base',
            drawOrder: 920,
            imagePattern: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-{pose}.png',
          },
        ],
      },
      {
        id: 'pink-sneakers',
        slot: 'shoes',
        label: '粉色运动鞋',
        sourceMode: 'production-png',
        approvalStatus: 'blocked',
        approvedForMixAndMatch: false,
        blockedReason: 'photoshop-comparison-required',
        parts: [
          {
            id: 'base',
            role: 'base',
            drawOrder: 920,
            imagePattern: '/live2d/study-companion/layers-production/shoes/pink-sneakers/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createManifestFixtureWithAnchors() {
  return {
    ...createManifestFixture(),
    templateAnchors: Object.fromEntries(
      ['idle', 'correct', 'cheer', 'thinking'].map((pose) => [
        pose,
        {
          footLeft: { x: 425, y: 970 },
          footRight: { x: 595, y: 970 },
          head: { x: 512, y: 206 },
          handLeft: { x: 332, y: 612 },
          handRight: { x: 690, y: 615 },
          kneeLeft: { x: 455, y: 792 },
          kneeRight: { x: 568, y: 792 },
        },
      ]),
    ),
  };
}

async function writeInvalidProductionFiles({ projectRoot }) {
  const productionDirectory = path.join(
    projectRoot,
    'apps',
    'web',
    'public',
    'live2d',
    'study-companion',
    'layers-production',
    'shoes',
    'loafers',
  );
  await mkdir(productionDirectory, { recursive: true });
  for (const pose of ['idle', 'correct', 'cheer', 'thinking']) {
    await writeFile(path.join(productionDirectory, `q-companion-${pose}.png`), 'not a png', 'utf8');
  }
}

function createReadinessFixture({
  nextState = 'manifest-approved-required',
  blockers = ['manifest-not-production-approved'],
  sourcePixelExtraction = {
    batchId: 'shoes-loafers-v001',
    productionCopyApproved: true,
    status: 'pass',
  },
} = {}) {
  return {
    items: [
      {
        itemId: 'loafers',
        slot: 'shoes',
        nextState,
        blockers,
        fitStatus: 'pass',
        visualReviewStatus: 'pass',
        photoshopComparisonStatus: 'pass',
        ...(sourcePixelExtraction === undefined ? {} : { sourcePixelExtraction }),
        productionFiles: {
          idle: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-idle.png',
          correct: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-correct.png',
          cheer: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-cheer.png',
          thinking: '/live2d/study-companion/layers-production/shoes/loafers/q-companion-thinking.png',
        },
      },
    ],
  };
}
