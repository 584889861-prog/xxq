import test from 'node:test';
import assert from 'node:assert/strict';

async function loadVisualDecisionModule() {
  try {
    return await import('./record-companion-visual-review-decision.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

test('creates complete pass evidence from candidate visual evidence', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();
  const queue = createQueueFixture();
  const evidenceEntry = createVisualDecisionEvidenceEntry({
    queue,
    candidateEvidence: createCandidateEvidenceFixture(),
    itemId: 'pink-skirt',
    finalDecision: 'pass',
    reviewer: 'Codex visual review',
    reviewedAt: '2026-07-04T02:30:00.000Z',
  });

  assert.equal(evidenceEntry.itemId, 'pink-skirt');
  assert.equal(evidenceEntry.finalDecision, 'pass');
  assert.equal(evidenceEntry.reviewer, 'Codex visual review');
  assert.equal(evidenceEntry.reviewedAt, '2026-07-04T02:30:00.000Z');
  assert.equal(evidenceEntry.contactSheet, 'candidate/pink-skirt-contact.png');
  assert.deepEqual(evidenceEntry.browserScreenshots, {
    '1920x1080': 'candidate/pink-skirt-desktop.png',
    '390x844': 'candidate/pink-skirt-mobile.png',
  });
  assert.deepEqual(Object.values(evidenceEntry.checks), ['pass', 'pass']);
  assert.deepEqual(evidenceEntry.rejectionReasons, []);
});

test('creates rejected evidence with reasons and without pass-only viewport requirements', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();
  const evidenceEntry = createVisualDecisionEvidenceEntry({
    queue: createQueueFixture(),
    candidateEvidence: createCandidateEvidenceFixture(),
    itemId: 'pink-skirt',
    finalDecision: 'rejected-regenerate',
    reviewer: 'Codex visual review',
    reviewedAt: '2026-07-04T02:30:00.000Z',
    rejectionReasons: ['P1 slot-only-pixels: includes shoe pixels'],
  });

  assert.equal(evidenceEntry.finalDecision, 'rejected-regenerate');
  assert.equal(
    evidenceEntry.checks['slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels'],
    'fail',
  );
  assert.deepEqual(evidenceEntry.rejectionReasons, ['P1 slot-only-pixels: includes shoe pixels']);
});

test('requires rejection reasons for rejected-regenerate decisions', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();

  assert.throws(
    () =>
      createVisualDecisionEvidenceEntry({
        queue: createQueueFixture(),
        candidateEvidence: createCandidateEvidenceFixture(),
        itemId: 'pink-skirt',
        finalDecision: 'rejected-regenerate',
        reviewer: 'Codex visual review',
        reviewedAt: '2026-07-04T02:30:00.000Z',
      }),
    /rejection reason/u,
  );
});

function createQueueFixture() {
  return {
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        itemId: 'pink-skirt',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
        ],
      },
    ],
  };
}

function createCandidateEvidenceFixture() {
  return {
    items: [
      {
        itemId: 'pink-skirt',
        contactSheet: 'candidate/pink-skirt-contact.png',
        browserScreenshots: {
          '1920x1080': 'candidate/pink-skirt-desktop.png',
          '390x844': 'candidate/pink-skirt-mobile.png',
        },
      },
    ],
  };
}
