import test from 'node:test';
import assert from 'node:assert/strict';

async function loadCandidateEvidenceModule() {
  try {
    return await import('./create-companion-candidate-evidence.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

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

function createQueueFixture() {
  return {
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        reviewId: 'bottom-pink-skirt-visual-review',
        itemId: 'pink-skirt',
        slot: 'bottom',
        label: '粉色短裙',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
        ],
      },
    ],
  };
}

test('creates deterministic visual-only evidence paths for one candidate item', async () => {
  const { createCandidateEvidencePlan } = await loadCandidateEvidenceModule();

  const plan = createCandidateEvidencePlan({
    manifest: createManifestFixture(),
    queue: createQueueFixture(),
    itemId: 'pink-skirt',
  });

  assert.equal(plan.approvalIntent, 'visual-review-only');
  assert.deepEqual(plan.poses, ['idle', 'correct', 'cheer', 'thinking']);
  assert.equal(
    plan.contactSheetPath,
    'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-contact-sheet.png',
  );
  assert.deepEqual(plan.viewportPaths, {
    '1920x1080': 'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-viewport-1920x1080.png',
    '390x844': 'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-viewport-390x844.png',
  });
});

test('creates a pending visual evidence entry without production approval', async () => {
  const { createCandidateEvidenceEntry } = await loadCandidateEvidenceModule();

  const evidenceEntry = createCandidateEvidenceEntry({
    plan: createCandidateEvidencePlanFixture(),
    generatedAt: '2026-07-04T02:00:00.000Z',
  });

  assert.equal(evidenceEntry.itemId, 'pink-skirt');
  assert.equal(evidenceEntry.finalDecision, 'pending');
  assert.equal(evidenceEntry.reviewer, null);
  assert.equal(evidenceEntry.reviewedAt, null);
  assert.equal(evidenceEntry.generatedAt, '2026-07-04T02:00:00.000Z');
  assert.deepEqual(Object.values(evidenceEntry.checks), ['pending', 'pending']);
  assert.match(evidenceEntry.notes, /visual review only/u);
  assert.match(evidenceEntry.notes, /not production approved/u);
});

test('rejects items that are already production approved', async () => {
  const { createCandidateEvidencePlan } = await loadCandidateEvidenceModule();
  const manifest = createManifestFixture();
  manifest.items[0].sourceMode = 'production-png';
  manifest.items[0].approvalStatus = 'approved';
  manifest.items[0].approvedForMixAndMatch = true;

  assert.throws(
    () =>
      createCandidateEvidencePlan({
        manifest,
        queue: createQueueFixture(),
        itemId: 'pink-skirt',
      }),
    /already production approved/u,
  );
});

function createCandidateEvidencePlanFixture() {
  return {
    itemId: 'pink-skirt',
    slot: 'bottom',
    label: '粉色短裙',
    contactSheetPath:
      'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-contact-sheet.png',
    viewportPaths: {
      '1920x1080':
        'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-viewport-1920x1080.png',
      '390x844':
        'docs/superpowers/audits/candidate-evidence/companion-dressup-bottom-pink-skirt-candidate-viewport-390x844.png',
    },
    checks: [
      'body-action-fit: four poses match the current body silhouette and action anchors',
      'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
    ],
  };
}
