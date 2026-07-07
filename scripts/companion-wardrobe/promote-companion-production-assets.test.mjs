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
    candidateReviewSummary: createPassedCandidateReviewSummaryFixture(),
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

test('rejects imagegen candidates whose hard gate review blocks production copy', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
        candidateReviewSummary: {
          candidateReviews: [
            {
              itemId: 'pink-skirt',
              slot: 'bottom',
              pose: 'cheer',
              status: 'failed-hard-gate',
              errorCodes: ['canvas-size-mismatch', 'missing-alpha-channel'],
              productionCopyAllowed: false,
              reviewPath: 'docs/superpowers/audits/imagegen-failed-candidates/pink-skirt/cheer.json',
            },
            ...createPassedCandidateReviewFixtures().filter((review) => review.pose !== 'cheer'),
          ],
        },
        itemId: 'pink-skirt',
      }),
    /imagegen candidate blocks production copy/u,
  );
});

test('uses the latest imagegen candidate review for each pose before promotion', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();
  const plan = createProductionPromotionPlan({
    manifest: createManifestFixture(),
    readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
    candidateReviewSummary: {
      candidateReviews: [
        ...createPassedCandidateReviewFixtures().filter((review) => review.pose !== 'cheer'),
        createCandidateReviewFixture({
          generatedAt: '2026-07-04T00:00:00.000Z',
          status: 'failed-hard-gate',
          productionCopyAllowed: false,
        }),
        createCandidateReviewFixture({
          generatedAt: '2026-07-04T01:00:00.000Z',
          status: 'passed-hard-gate',
          productionCopyAllowed: true,
        }),
      ],
    },
    itemId: 'pink-skirt',
  });

  assert.equal(plan.itemId, 'pink-skirt');
});

test('rejects production copy when production-allowed candidates lack source-pixel proof', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
        candidateReviewSummary: {
          candidateReviews: createPassedCandidateReviewFixtures().map((review) => {
            const { sourcePixelMatch, sourcePixelMatchRequired, ...reviewWithoutSourcePixelProof } = review;
            return reviewWithoutSourcePixelProof;
          }),
        },
        itemId: 'pink-skirt',
      }),
    /source-pixel-proof-missing/u,
  );
});

test('rejects production copy when source-pixel proof failed even if productionCopyAllowed is true', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
        candidateReviewSummary: {
          candidateReviews: [
            ...createPassedCandidateReviewFixtures().filter((review) => review.pose !== 'cheer'),
            createCandidateReviewFixture({
              generatedAt: '2026-07-04T02:10:00.000Z',
              status: 'passed-hard-gate',
              productionCopyAllowed: true,
              pose: 'cheer',
              sourcePixelMatch: {
                status: 'fail',
                visibleCandidatePixelCount: 2,
                matchingPixelCount: 0,
                mismatchedPixelCount: 2,
              },
              errorCodes: ['source-pixel-mismatch'],
            }),
          ],
        },
        itemId: 'pink-skirt',
      }),
    /source-pixel-mismatch/u,
  );
});

test('rejects production copy when any required pose lacks a production-allowed candidate review', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
        candidateReviewSummary: {
          candidateReviews: createPassedCandidateReviewFixtures().filter((review) => review.pose !== 'thinking'),
        },
        itemId: 'pink-skirt',
      }),
    /missing production-allowed imagegen candidate reviews for "pink-skirt": thinking/u,
  );
});

test('rejects semantically rejected imagegen candidates even when hard gate passed', async () => {
  const { createProductionPromotionPlan } = await loadPromotionModule();

  assert.throws(
    () =>
      createProductionPromotionPlan({
        manifest: createManifestFixture(),
        readinessReport: createReadinessFixture({ nextState: 'production-copy-required' }),
        candidateReviewSummary: {
          candidateReviews: [
            ...createPassedCandidateReviewFixtures().filter((review) => review.pose !== 'cheer'),
            createCandidateReviewFixture({
              generatedAt: '2026-07-04T02:00:00.000Z',
              status: 'passed-hard-gate',
              productionCopyAllowed: true,
              semanticRejectionPath:
                'docs/superpowers/audits/imagegen-candidate-reviews/top-retro-gym-sport-idle/semantic-rejection.json',
            }),
          ],
        },
        itemId: 'pink-skirt',
      }),
    /semantic-rejected/u,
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

function createCandidateReviewFixture({
  generatedAt,
  status,
  productionCopyAllowed,
  pose = 'cheer',
  semanticRejectionPath = null,
  sourcePixelMatch = {
    status: 'pass',
    visibleCandidatePixelCount: 20,
    matchingPixelCount: 20,
    mismatchedPixelCount: 0,
  },
  errorCodes = status === 'passed-hard-gate' ? [] : ['canvas-size-mismatch'],
}) {
  return {
    generatedAt,
    itemId: 'pink-skirt',
    slot: 'bottom',
    pose,
    status,
    errorCodes,
    productionCopyAllowed,
    sourcePixelMatchRequired: true,
    sourcePixelMatch,
    reviewPath: `docs/superpowers/audits/imagegen-failed-candidates/pink-skirt/${generatedAt}.json`,
    ...(semanticRejectionPath ? { semanticRejectionPath } : {}),
  };
}

function createPassedCandidateReviewSummaryFixture() {
  return {
    candidateReviews: createPassedCandidateReviewFixtures(),
  };
}

function createPassedCandidateReviewFixtures() {
  return ['idle', 'correct', 'cheer', 'thinking'].map((pose, poseIndex) =>
    createCandidateReviewFixture({
      generatedAt: `2026-07-04T01:00:0${poseIndex}.000Z`,
      status: 'passed-hard-gate',
      productionCopyAllowed: true,
      pose,
    }),
  );
}
