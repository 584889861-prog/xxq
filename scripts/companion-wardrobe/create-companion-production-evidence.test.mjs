import test from 'node:test';
import assert from 'node:assert/strict';

async function loadProductionEvidenceModule() {
  try {
    return await import('./create-companion-production-evidence.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

function createManifestFixture() {
  return {
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    items: [
      {
        id: 'navy-pleated-skirt',
        slot: 'bottom',
        label: '藏蓝百褶裙',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'bottom',
            drawOrder: 600,
            imagePattern: '/live2d/study-companion/layers-production/bottom/navy-pleated-skirt/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createQueueFixture() {
  return {
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        reviewId: 'bottom-navy-pleated-skirt-visual-review',
        itemId: 'navy-pleated-skirt',
        slot: 'bottom',
        label: '藏蓝百褶裙',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
        ],
      },
    ],
  };
}

test('creates deterministic production evidence paths for one approved item', async () => {
  const { createProductionEvidencePlan } = await loadProductionEvidenceModule();

  const plan = createProductionEvidencePlan({
    manifest: createManifestFixture(),
    queue: createQueueFixture(),
    itemId: 'navy-pleated-skirt',
  });

  assert.deepEqual(plan.poses, ['idle', 'correct', 'cheer', 'thinking']);
  assert.equal(
    plan.contactSheetPath,
    'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-production-contact-sheet.png',
  );
  assert.deepEqual(plan.viewportPaths, {
    '1920x1080': 'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-viewport-1920x1080.png',
    '390x844': 'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-viewport-390x844.png',
  });
});

test('creates a pass visual evidence entry from queue checks', async () => {
  const { createProductionEvidenceEntry } = await loadProductionEvidenceModule();

  const evidenceEntry = createProductionEvidenceEntry({
    plan: createProductionEvidencePlanFixture(),
    reviewedAt: '2026-07-04T01:00:00.000Z',
  });

  assert.equal(evidenceEntry.itemId, 'navy-pleated-skirt');
  assert.equal(evidenceEntry.finalDecision, 'pass');
  assert.equal(evidenceEntry.reviewer, 'Codex production intake');
  assert.equal(evidenceEntry.reviewedAt, '2026-07-04T01:00:00.000Z');
  assert.equal(
    evidenceEntry.browserScreenshots['1920x1080'],
    'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-viewport-1920x1080.png',
  );
  assert.deepEqual(Object.values(evidenceEntry.checks), ['pass', 'pass']);
});

test('rejects items that are not production approved', async () => {
  const { createProductionEvidencePlan } = await loadProductionEvidenceModule();
  const manifest = createManifestFixture();
  manifest.items[0].sourceMode = 'imagegen-layer';

  assert.throws(
    () =>
      createProductionEvidencePlan({
        manifest,
        queue: createQueueFixture(),
        itemId: 'navy-pleated-skirt',
      }),
    /must be production-png approved/u,
  );
});

test('alpha blends transparent source pixels without erasing the evidence background', async () => {
  const { alphaBlendImageForEvidence } = await loadProductionEvidenceModule();
  const targetImage = {
    width: 1,
    height: 1,
    rgba: new Uint8Array([255, 255, 255, 255]),
  };
  const transparentSourceImage = {
    width: 1,
    height: 1,
    rgba: new Uint8Array([0, 0, 0, 0]),
  };

  alphaBlendImageForEvidence({
    target: targetImage,
    source: transparentSourceImage,
    targetX: 0,
    targetY: 0,
  });

  assert.deepEqual([...targetImage.rgba], [255, 255, 255, 255]);
});

function createProductionEvidencePlanFixture() {
  return {
    itemId: 'navy-pleated-skirt',
    slot: 'bottom',
    label: '藏蓝百褶裙',
    contactSheetPath: 'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-production-contact-sheet.png',
    viewportPaths: {
      '1920x1080': 'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-viewport-1920x1080.png',
      '390x844': 'docs/superpowers/audits/companion-dressup-bottom-navy-pleated-skirt-viewport-390x844.png',
    },
    checks: [
      'body-action-fit: four poses match the current body silhouette and action anchors',
      'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
    ],
  };
}
