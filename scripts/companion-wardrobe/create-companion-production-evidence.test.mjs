import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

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
  assert.equal(plan.photoshopDecisionPath, null);
});

test('creates production evidence plan from existing visual evidence when queue item is missing', async () => {
  const { createProductionEvidencePlan } = await loadProductionEvidenceModule();
  const manifest = createManifestFixture();
  manifest.items[0].id = 'sport-buruma';
  manifest.items[0].slot = 'bottom';
  manifest.items[0].label = '复古运动短裤';
  manifest.items[0].parts[0].imagePattern =
    '/live2d/study-companion/layers-production/bottom/sport-buruma/q-companion-{pose}.png';
  const plan = createProductionEvidencePlan({
    manifest,
    queue: { requiredViewports: ['1920x1080'], items: [] },
    evidence: {
      items: [
        {
          itemId: 'sport-buruma',
          finalDecision: 'pass',
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors': 'pass',
            'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels':
              'pass',
          },
          photoshopDecisionPath:
            'docs/superpowers/audits/photoshop-fit-workbench/bottom-sport-buruma/photoshop-visual-decision.json',
        },
      ],
    },
    itemId: 'sport-buruma',
  });

  assert.equal(plan.itemId, 'sport-buruma');
  assert.equal(plan.slot, 'bottom');
  assert.equal(plan.label, '复古运动短裤');
  assert.deepEqual(plan.checks, [
    'body-action-fit: four poses match the current body silhouette and action anchors',
    'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
  ]);
  assert.equal(
    plan.photoshopDecisionPath,
    'docs/superpowers/audits/photoshop-fit-workbench/bottom-sport-buruma/photoshop-visual-decision.json',
  );
});

test('creates a pass visual evidence entry from queue checks and Photoshop decision evidence', async () => {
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
  assert.equal(
    evidenceEntry.photoshopDecisionPath,
    'docs/superpowers/audits/photoshop-fit-workbench/bottom-navy-pleated-skirt/photoshop-visual-decision.json',
  );
});

test('rejects production pass evidence without Photoshop decision evidence', async () => {
  const { createProductionEvidenceEntry } = await loadProductionEvidenceModule();
  const plan = createProductionEvidencePlanFixture();
  delete plan.photoshopDecisionPath;

  assert.throws(
    () =>
      createProductionEvidenceEntry({
        plan,
        reviewedAt: '2026-07-04T01:00:00.000Z',
      }),
    /requires Photoshop workbench decision evidence/u,
  );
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

test('rejects production evidence plans for visual review rejected items', async () => {
  const { createProductionEvidencePlan } = await loadProductionEvidenceModule();

  assert.throws(
    () =>
      createProductionEvidencePlan({
        manifest: createManifestFixture(),
        queue: createQueueFixture(),
        evidence: createRejectedEvidenceFixture(),
        itemId: 'navy-pleated-skirt',
      }),
    /visual review rejected-regenerate/u,
  );
});

test('does not overwrite rejected visual evidence with production pass evidence', async () => {
  const { createProductionEvidenceEntry, upsertEvidenceEntry } = await loadProductionEvidenceModule();
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'xqq-production-evidence-'));
  const evidencePath = path.join(temporaryDirectory, 'evidence.json');
  const rejectedEvidence = createRejectedEvidenceFixture();

  await writeFile(evidencePath, `${JSON.stringify(rejectedEvidence, null, 2)}\n`, 'utf8');

  try {
    await assert.rejects(
      () =>
        upsertEvidenceEntry({
          evidencePath,
          evidenceEntry: createProductionEvidenceEntry({
            plan: createProductionEvidencePlanFixture(),
            reviewedAt: '2026-07-04T01:00:00.000Z',
          }),
        }),
      /visual review rejected-regenerate/u,
    );

    assert.deepEqual(JSON.parse(await readFile(evidencePath, 'utf8')), rejectedEvidence);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('does not upsert manually constructed pass evidence without Photoshop decision evidence', async () => {
  const { upsertEvidenceEntry } = await loadProductionEvidenceModule();
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'xqq-production-evidence-'));
  const evidencePath = path.join(temporaryDirectory, 'evidence.json');

  await writeFile(evidencePath, `${JSON.stringify({ items: [] }, null, 2)}\n`, 'utf8');

  try {
    await assert.rejects(
      () =>
        upsertEvidenceEntry({
          evidencePath,
          evidenceEntry: {
            itemId: 'navy-pleated-skirt',
            finalDecision: 'pass',
          },
        }),
      /requires Photoshop workbench decision evidence/u,
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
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
    photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/bottom-navy-pleated-skirt/photoshop-visual-decision.json',
    photoshopFitAfterPath: null,
    photoshopProcessedLayerDirectory: null,
  };
}

function createRejectedEvidenceFixture() {
  return {
    generatedAt: '2026-07-04T00:00:00.000Z',
    status: 'rejected-regenerate',
    items: [
      {
        itemId: 'navy-pleated-skirt',
        finalDecision: 'rejected-regenerate',
        status: 'rejected-regenerate',
        reviewer: 'Photoshop visual review',
        reviewedAt: '2026-07-04T00:00:00.000Z',
        rejectionReasons: ['hem alignment fails in cheer pose'],
      },
    ],
  };
}
