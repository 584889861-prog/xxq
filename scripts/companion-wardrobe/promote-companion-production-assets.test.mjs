import test from 'node:test';
import assert from 'node:assert/strict';

async function loadPromotionModule() {
  try {
    return await import('./promote-companion-production-assets.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

test('creates deterministic production copy operations for a copy-ready item', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();
  const plan = createProductionPromotionPlan({
    manifest: createManifestFixture(),
    readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
    itemId: 'pink-skirt',
  });

  assert.equal(plan.itemId, 'pink-skirt');
  assert.equal(plan.productionImagePattern, '/live2d/study-companion/layers-production/bottom/pink-skirt/q-companion-{pose}.png');
  assert.deepEqual(plan.copyOperations.map((operation) => operation.pose), ['idle', 'correct', 'cheer', 'thinking']);
  assert.deepEqual(plan.copyOperations[0], {
    pose: 'idle',
    sourcePublicPath: '/live2d/study-companion/layers-imagegen/bottom/pink-skirt/q-companion-idle.png',
    targetPublicPath: '/live2d/study-companion/layers-production/bottom/pink-skirt/q-companion-idle.png',
  });
});

test('rejects items that are not ready for production copy', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'visually-reviewed-required' }),
        itemId: 'pink-skirt',
      }),
    /must be in production-copy-required/u,
  );
});

test('applies production fields and hashes to a manifest item', async () => {
  const { applyProductionPromotionToManifest } = await loadPromotionModule();
  const manifest = createManifestFixture();
  const updatedManifest = applyProductionPromotionToManifest({
    manifest,
    itemId: 'pink-skirt',
    productionImagePattern: '/live2d/study-companion/layers-production/bottom/pink-skirt/q-companion-{pose}.png',
    contentHashesByPose: {
      idle: 'sha256:idle',
      correct: 'sha256:correct',
      cheer: 'sha256:cheer',
      thinking: 'sha256:thinking',
    },
  });
  const updatedItem = updatedManifest.items.find((item) => item.id === 'pink-skirt');

  assert.equal(updatedItem.sourceMode, 'production-png');
  assert.equal(updatedItem.approvalStatus, 'approved');
  assert.equal(updatedItem.approvedForMixAndMatch, true);
  assert.equal(updatedItem.parts[0].imagePattern, '/live2d/study-companion/layers-production/bottom/pink-skirt/q-companion-{pose}.png');
  assert.match(updatedItem.parts[0].contentHash, /^sha256:[a-f0-9]{64}$/u);
  assert.deepEqual(updatedItem.parts[0].poseContentHashes, {
    idle: 'sha256:idle',
    correct: 'sha256:correct',
    cheer: 'sha256:cheer',
    thinking: 'sha256:thinking',
  });
});

function createManifestFixture() {
  return {
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    items: [
      {
        id: 'pink-skirt',
        slot: 'bottom',
        label: '粉色短裙',
        sourceMode: 'imagegen-layer',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'bottom',
            drawOrder: 600,
            imagePattern: '/live2d/study-companion/layers-imagegen/bottom/pink-skirt/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createReadinessFixture({ nextState }) {
  return {
    items: [
      {
        itemId: 'pink-skirt',
        slot: 'bottom',
        nextState,
        fitStatus: 'pass',
        visualReviewStatus: nextState === 'production-copy-required' ? 'pass' : 'pending',
      },
    ],
  };
}
