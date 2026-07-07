import test from 'node:test';
import assert from 'node:assert/strict';

import { createCompanionVisualReviewReport } from './create-companion-visual-review-report.mjs';

test('keeps queue items pending when visual evidence is missing', () => {
  const report = createCompanionVisualReviewReport({
    queue: createQueueFixture(),
    evidence: { items: [] },
  });

  assert.equal(report.status, 'pending');
  assert.equal(report.pendingItemCount, 1);
  assert.equal(report.passItemCount, 0);
  assert.equal(report.items[0].status, 'pending');
  assert.deepEqual(report.items[0].blockers, ['visual-review-evidence-missing']);
  assert.equal(report.productionApprovalAllowed, false);
});

test('requires reviewer, screenshots, contact sheet, and every check before pass', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'pass',
          reviewer: 'Codex',
          checks: Object.fromEntries(queue.items[0].checks.map((checkName) => [checkName, 'pass'])),
          browserScreenshots: {
            '1920x1080': 'desktop.png',
          },
        },
      ],
    },
  });

  assert.equal(report.status, 'pending');
  assert.match(report.items[0].blockers.join('\n'), /reviewed-at-missing/u);
  assert.match(report.items[0].blockers.join('\n'), /contact-sheet-missing/u);
  assert.match(report.items[0].blockers.join('\n'), /photoshop-decision-missing/u);
  assert.match(report.items[0].blockers.join('\n'), /browser-screenshot-missing:390x844/u);
});

test('creates pass visual review items only from complete evidence', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [createEvidenceFixture({ queue, finalDecision: 'pass' })],
    },
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.passItemCount, 1);
  assert.equal(report.items[0].status, 'pass');
  assert.deepEqual(report.items[0].blockers, []);
  assert.equal(report.items[0].evidence.psLayerComparison, 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/review/ps-layer-fit-review.png');
  assert.equal(
    report.items[0].evidence.photoshopDecisionPath,
    'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
  );
  assert.equal(report.items[0].productionApprovalAllowed, false);
});

test('keeps pass visual review pending without Photoshop decision evidence', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        {
          ...createEvidenceFixture({ queue, finalDecision: 'pass' }),
          psLayerComparison: null,
          photoshopDecisionPath: null,
        },
      ],
    },
  });

  assert.equal(report.status, 'pending');
  assert.equal(report.items[0].status, 'pending');
  assert.deepEqual(report.items[0].blockers, ['photoshop-decision-missing']);
});

test('accepts source-pixel production-copy evidence without Photoshop decision evidence', () => {
  const queue = createQueueFixture();
  const viewportCheckName = 'viewport-readiness: no overlap with study UI at required desktop and mobile viewports';
  queue.items[0].checks.push(viewportCheckName);
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        {
          ...createEvidenceFixture({ queue, finalDecision: 'pass' }),
          reviewer: 'Codex Source-Pixel Workbench',
          browserScreenshots: {},
          psLayerComparison: null,
          photoshopDecisionPath: null,
          sourcePixelBatchPath:
            'docs/superpowers/audits/source-pixel-extractions/top-school-q-v006/source-pixel-extraction-batch.json',
          sourcePixelReviewPath:
            'docs/superpowers/audits/source-pixel-extractions/top-school-q-v006/source-pixel-extraction-review.json',
          fitResultPath: 'docs/superpowers/audits/source-pixel-extractions/top-school-q-v006/fit-result.json',
          checks: {
            ...Object.fromEntries(queue.items[0].checks.map((checkName) => [checkName, 'pass'])),
            [viewportCheckName]: 'not-browser-reviewed',
          },
        },
      ],
    },
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.items[0].status, 'pass');
  assert.deepEqual(report.items[0].blockers, []);
  assert.equal(
    report.items[0].evidence.sourcePixelBatchPath,
    'docs/superpowers/audits/source-pixel-extractions/top-school-q-v006/source-pixel-extraction-batch.json',
  );
  assert.equal(report.items[0].evidence.photoshopDecisionPath, null);
});

test('keeps pass visual review pending when Photoshop decision evidence is blank', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        {
          ...createEvidenceFixture({ queue, finalDecision: 'pass' }),
          psLayerComparison: '   ',
          photoshopDecisionPath: '\t',
        },
      ],
    },
  });

  assert.equal(report.status, 'pending');
  assert.equal(report.items[0].status, 'pending');
  assert.deepEqual(report.items[0].blockers, ['photoshop-decision-missing']);
});

test('accepts Photoshop workbench decision path as pass comparison evidence', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        {
          ...createEvidenceFixture({ queue, finalDecision: 'pass' }),
          psLayerComparison: null,
          photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
        },
      ],
    },
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.items[0].status, 'pass');
  assert.equal(
    report.items[0].evidence.photoshopDecisionPath,
    'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
  );
});

test('turns rejected visual review evidence into regeneration state', () => {
  const queue = createQueueFixture();
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        createEvidenceFixture({
          queue,
          finalDecision: 'rejected-regenerate',
          rejectionReasons: ['body-action-fit-failed'],
        }),
      ],
    },
  });

  assert.equal(report.status, 'rejected-regenerate');
  assert.equal(report.rejectedRegenerateItemCount, 1);
  assert.equal(report.items[0].status, 'rejected-regenerate');
  assert.deepEqual(report.items[0].blockers, ['body-action-fit-failed']);
});

test('keeps existing evidence-only pass items when the current queue only contains new pending items', () => {
  const queue = {
    generatedAt: '2026-07-04T00:00:00.000Z',
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        reviewId: 'top-retry-top-visual-review',
        itemId: 'retry-top',
        slot: 'top',
        label: '待重审上衣',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
        ],
      },
    ],
  };
  const report = createCompanionVisualReviewReport({
    queue,
    evidence: {
      items: [
        createEvidenceFixture({
          queue: createQueueFixture(),
          finalDecision: 'pass',
        }),
      ],
    },
  });

  const passedEvidenceItem = report.items.find((item) => item.itemId === 'school-q');
  const pendingQueueItem = report.items.find((item) => item.itemId === 'retry-top');

  assert.equal(report.totalReviewItemCount, 2);
  assert.equal(report.passItemCount, 1);
  assert.equal(report.pendingItemCount, 1);
  assert.equal(passedEvidenceItem.status, 'pass');
  assert.equal(pendingQueueItem.status, 'pending');
});

test('accepts complete rejected evidence without pass-only screenshots and checks', () => {
  const report = createCompanionVisualReviewReport({
    queue: createQueueFixture(),
    evidence: {
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'rejected-regenerate',
          reviewer: 'Codex Photoshop Workbench',
          reviewedAt: '2026-07-03T14:58:18.431Z',
          contactSheet: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/review/q-companion-cheer-overlay.png',
          browserScreenshots: {},
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors': 'fail',
          },
          rejectionReasons: ['body-action-fit-failed'],
        },
      ],
    },
  });

  assert.equal(report.status, 'rejected-regenerate');
  assert.equal(report.items[0].status, 'rejected-regenerate');
  assert.deepEqual(report.items[0].blockers, ['body-action-fit-failed']);
});

function createQueueFixture() {
  return {
    generatedAt: '2026-07-03T00:00:00.000Z',
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        reviewId: 'top-school-q-visual-review',
        itemId: 'school-q',
        slot: 'top',
        label: '校园 Q 版',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
        ],
      },
    ],
  };
}

function createEvidenceFixture({ queue, finalDecision, rejectionReasons = [] }) {
  return {
    itemId: 'school-q',
    finalDecision,
    reviewer: 'Codex',
    reviewedAt: '2026-07-03T00:00:00.000Z',
    contactSheet: 'docs/superpowers/audits/contact-sheet.png',
    browserScreenshots: {
      '1920x1080': 'desktop.png',
      '390x844': 'mobile.png',
    },
    checks: Object.fromEntries(queue.items[0].checks.map((checkName) => [checkName, 'pass'])),
    psLayerComparison: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/review/ps-layer-fit-review.png',
    photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    rejectionReasons,
  };
}
