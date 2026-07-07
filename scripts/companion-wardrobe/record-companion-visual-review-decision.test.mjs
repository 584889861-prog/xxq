import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = fileURLToPath(new URL('./record-companion-visual-review-decision.mjs', import.meta.url));
const PROJECT_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..', '..');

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
    psLayerComparison: 'candidate/pink-skirt-ps-layer-fit-review.png',
    photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/bottom-pink-skirt/photoshop-visual-decision.json',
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
  assert.equal(evidenceEntry.psLayerComparison, 'candidate/pink-skirt-ps-layer-fit-review.png');
  assert.equal(
    evidenceEntry.photoshopDecisionPath,
    'docs/superpowers/audits/photoshop-fit-workbench/bottom-pink-skirt/photoshop-visual-decision.json',
  );
  assert.deepEqual(evidenceEntry.rejectionReasons, []);
});

test('requires Photoshop workbench decision evidence for pass decisions', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();

  assert.throws(
    () =>
      createVisualDecisionEvidenceEntry({
        queue: createQueueFixture(),
        candidateEvidence: createCandidateEvidenceFixture(),
        itemId: 'pink-skirt',
        finalDecision: 'pass',
        reviewer: 'Codex visual review',
        reviewedAt: '2026-07-04T02:30:00.000Z',
        psLayerComparison: 'candidate/pink-skirt-ps-layer-fit-review.png',
      }),
    /photoshopDecisionPath/u,
  );
});

test('creates pass evidence from existing pending visual evidence when queue item is missing', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();
  const evidenceEntry = createVisualDecisionEvidenceEntry({
    queue: { requiredViewports: ['1920x1080'], items: [] },
    candidateEvidence: { items: [] },
    existingEvidence: {
      items: [
        {
          itemId: 'sport-buruma',
          slot: 'bottom',
          reviewId: 'bottom-sport-buruma-visual-review',
          label: '复古运动短裤',
          contactSheet: 'production/sport-buruma-contact.png',
          browserScreenshots: {
            '1920x1080': 'production/sport-buruma-desktop.png',
          },
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors':
              'pending-photoshop-comparison',
            'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels':
              'pending-photoshop-comparison',
          },
        },
      ],
    },
    itemId: 'sport-buruma',
    finalDecision: 'pass',
    reviewer: 'Codex + Photoshop 2026 source-coordinate visual gate',
    reviewedAt: '2026-07-05T04:30:00.000Z',
    psLayerComparison: 'docs/superpowers/audits/photoshop-fit-workbench/bottom-sport-buruma/review',
    photoshopDecisionPath:
      'docs/superpowers/audits/photoshop-fit-workbench/bottom-sport-buruma/photoshop-visual-decision.json',
  });

  assert.equal(evidenceEntry.itemId, 'sport-buruma');
  assert.equal(evidenceEntry.slot, 'bottom');
  assert.equal(evidenceEntry.reviewId, 'bottom-sport-buruma-visual-review');
  assert.equal(evidenceEntry.label, '复古运动短裤');
  assert.deepEqual(Object.values(evidenceEntry.checks), ['pass', 'pass']);
  assert.equal(evidenceEntry.contactSheet, 'production/sport-buruma-contact.png');
  assert.equal(evidenceEntry.browserScreenshots['1920x1080'], 'production/sport-buruma-desktop.png');
});

test('rejects blank Photoshop workbench decision evidence for pass decisions', async () => {
  const { createVisualDecisionEvidenceEntry } = await loadVisualDecisionModule();

  assert.throws(
    () =>
      createVisualDecisionEvidenceEntry({
        queue: createQueueFixture(),
        candidateEvidence: createCandidateEvidenceFixture(),
        itemId: 'pink-skirt',
        finalDecision: 'pass',
        reviewer: 'Codex visual review',
        reviewedAt: '2026-07-04T02:30:00.000Z',
        psLayerComparison: '   ',
        photoshopDecisionPath: '   ',
      }),
    /photoshopDecisionPath/u,
  );
});

test('CLI rejects pass decisions without Photoshop workbench decision evidence', async () => {
  const temporaryRootDirectory = path.join(PROJECT_ROOT, 'tmp');
  await mkdir(temporaryRootDirectory, { recursive: true });
  const temporaryDirectory = await mkdtemp(path.join(temporaryRootDirectory, 'companion-visual-decision-'));
  const queuePath = path.join(temporaryDirectory, 'queue.json');
  const candidateEvidencePath = path.join(temporaryDirectory, 'candidate-evidence.json');
  const evidencePath = path.join(temporaryDirectory, 'visual-evidence.json');
  await mkdir(temporaryDirectory, { recursive: true });
  await writeFile(queuePath, `${JSON.stringify(createQueueFixture(), null, 2)}\n`, 'utf8');
  await writeFile(candidateEvidencePath, `${JSON.stringify(createCandidateEvidenceFixture(), null, 2)}\n`, 'utf8');

  await assert.rejects(
    () =>
      execFileAsync('node', [
        SCRIPT_PATH,
        '--item',
        'pink-skirt',
        '--decision',
        'pass',
        '--reviewer',
        'Codex visual review',
        '--queue',
        queuePath,
        '--candidate-evidence',
        candidateEvidencePath,
        '--evidence',
        evidencePath,
      ]),
    (error) => {
      assert.match(`${error.stderr ?? ''}\n${error.stdout ?? ''}\n${error.message ?? ''}`, /photoshopDecisionPath/u);
      return true;
    },
  );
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
