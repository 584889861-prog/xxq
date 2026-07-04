import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createCompanionVisualReviewQueue,
  renderCompanionVisualReviewHtml,
  writeCompanionVisualReviewQueue,
} from './create-companion-visual-review-queue.mjs';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const REQUIRED_VIEWPORTS = ['1920x1080', '1366x768', '390x844', '414x896'];

test('creates pending visual review entries only for fit-passed readiness items', () => {
  const queue = createCompanionVisualReviewQueue({
    manifest: createManifestFixture(),
    readinessReport: {
      items: [
        createReadinessItemFixture({ itemId: 'school-q', nextState: 'visually-reviewed-required' }),
        createReadinessItemFixture({ itemId: 'retry-top', nextState: 'rejected-regenerate' }),
      ],
    },
  });

  assert.equal(queue.totalReviewItemCount, 1);
  assert.deepEqual(queue.reviewItemIds, ['school-q']);
  assert.equal(queue.items[0].status, 'pending');
  assert.equal(queue.items[0].approvedForProduction, false);
  assert.deepEqual(queue.items[0].poses, REQUIRED_POSES);
  assert.deepEqual(queue.items[0].viewports, REQUIRED_VIEWPORTS);
  assert.equal(queue.items[0].imagePaths.thinking, '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-thinking.png');
  assert.match(queue.items[0].checks.join('\n'), /body-action-fit/u);
  assert.match(queue.items[0].checks.join('\n'), /no-production-approval/u);
});

test('filters readiness items already rejected by visual review evidence', () => {
  const queue = createCompanionVisualReviewQueue({
    manifest: createManifestFixture(),
    readinessReport: {
      items: [
        createReadinessItemFixture({ itemId: 'school-q', nextState: 'visually-reviewed-required' }),
        createReadinessItemFixture({ itemId: 'retry-top', nextState: 'visually-reviewed-required' }),
      ],
    },
    evidence: {
      items: [
        {
          itemId: 'retry-top',
          finalDecision: 'rejected-regenerate',
          reviewer: 'Codex Photoshop Workbench',
          reviewedAt: '2026-07-04T09:00:00.000Z',
          rejectionReasons: ['thinking sleeve mismatch'],
          photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-retry-top/photoshop-visual-decision.json',
        },
      ],
    },
  });

  assert.equal(queue.totalReviewItemCount, 1);
  assert.deepEqual(queue.reviewItemIds, ['school-q']);
});

test('renders a review HTML packet without marking items as approved', () => {
  const queue = createCompanionVisualReviewQueue({
    manifest: createManifestFixture(),
    readinessReport: {
      items: [createReadinessItemFixture({ itemId: 'school-q', nextState: 'visually-reviewed-required' })],
    },
  });
  const html = renderCompanionVisualReviewHtml(queue);

  assert.match(html, /看板娘换装视觉验收队列/u);
  assert.match(html, /school-q/u);
  assert.match(html, /q-companion-idle\.png/u);
  assert.match(html, /pending/u);
  assert.doesNotMatch(html, /production-approved/u);
});

test('writes queue JSON and HTML packet', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-visual-review-'));
  const queuePath = path.join(temporaryDirectory, 'queue.json');
  const htmlPath = path.join(temporaryDirectory, 'queue.html');
  const queue = createCompanionVisualReviewQueue({
    manifest: createManifestFixture(),
    readinessReport: {
      items: [createReadinessItemFixture({ itemId: 'school-q', nextState: 'visually-reviewed-required' })],
    },
  });

  await writeCompanionVisualReviewQueue({ queue, queuePath, htmlPath });

  assert.equal(JSON.parse(await readFile(queuePath, 'utf8')).totalReviewItemCount, 1);
  assert.match(await readFile(htmlPath, 'utf8'), /school-q/u);
});

function createManifestFixture() {
  return {
    items: [
      {
        id: 'school-q',
        slot: 'top',
        label: '校园 Q 版',
        parts: [
          {
            id: 'top',
            imagePattern: '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-{pose}.png',
          },
        ],
      },
      {
        id: 'retry-top',
        slot: 'top',
        label: '失败上衣',
        parts: [
          {
            id: 'top',
            imagePattern: '/live2d/study-companion/layers-imagegen/top/retry-top/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createReadinessItemFixture({ itemId, nextState }) {
  return {
    itemId,
    slot: 'top',
    status: 'blocked',
    readyForProductionApproval: false,
    nextState,
    blockers: nextState === 'visually-reviewed-required'
      ? ['visual-review-missing', 'production-png-missing:idle,correct,cheer,thinking', 'manifest-not-production-approved']
      : ['fit-status-fail'],
  };
}
