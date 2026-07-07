import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createCompanionPhotoshopRegenerationQueue } from './create-companion-photoshop-regeneration-queue.mjs';

test('creates regeneration retry items from Photoshop rejected evidence', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-regeneration-'));
  const decisionPath = path.join(temporaryDirectory, 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json');
  await mkdir(path.dirname(decisionPath), { recursive: true });
  await writeFile(decisionPath, `${JSON.stringify(createPhotoshopDecisionFixture(), null, 2)}\n`, 'utf8');

  const queue = await createCompanionPhotoshopRegenerationQueue({
    existingQueue: {
      generatorModeStatus: {
        builtInImageGen: 'blocked-by-generator-output-spec',
      },
    },
    evidence: {
      generatedAt: '2026-07-03T15:00:00.000Z',
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'rejected-regenerate',
          photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
          rejectionReasons: ['cheer sleeve mismatch'],
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors': 'fail',
          },
        },
      ],
    },
    projectRoot: temporaryDirectory,
  });

  assert.equal(queue.totalRetryCount, 1);
  assert.equal(queue.retryItems[0].itemId, 'school-q');
  assert.equal(queue.retryItems[0].retryAction, 'source-image-edit-with-photoshop-visual-rejection-evidence');
  assert.doesNotMatch(queue.retryItems[0].retryAction, /regenerate|reference/iu);
  assert.deepEqual(queue.retryItems[0].errorsByPose.cheer, ['body-action-fit-failed']);
  assert.deepEqual(queue.retryItems[0].errorsByPose.idle, ['garment-proportion-mismatch']);
  assert.deepEqual(queue.retryItems[0].errorsByPose.correct, []);
  assert.deepEqual(queue.retryItems[0].errorsByPose.thinking, [
    'body-action-fit-failed',
    'garment-proportion-mismatch',
  ]);
  assert.deepEqual(queue.retryItems[0].errorCodes, [
    'body-action-fit-failed',
    'garment-proportion-mismatch',
  ]);
});

function createPhotoshopDecisionFixture() {
  return {
    generatedAt: '2026-07-03T14:58:18.431Z',
    itemId: 'school-q',
    slot: 'top',
    decision: 'rejected-regenerate',
    fitGateStatus: 'pass',
    fitAfterPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-school-q-fit-after.json',
    blockingFindings: [
      {
        pose: 'cheer',
        severity: 'P1',
        finding: 'The raised-left-arm body action is not matched by the sleeve shape.',
      },
      {
        pose: 'thinking',
        severity: 'P1',
        finding: 'The sleeve opening is oversized and drifts away from the thinking pose.',
      },
      {
        pose: 'idle',
        severity: 'P2',
        finding: 'The shirt shoulder width is still oversized against the base body.',
      },
    ],
  };
}
