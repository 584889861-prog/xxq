import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { importPhotoshopVisualDecisions } from './import-companion-photoshop-visual-decisions.mjs';

test('imports Photoshop rejected decisions over pending evidence entries', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-decisions-'));
  const decisionsRoot = path.join(temporaryDirectory, 'photoshop-fit-workbench');
  const decisionDirectory = path.join(decisionsRoot, 'top-school-q');
  await mkdir(decisionDirectory, { recursive: true });
  await writeFile(
    path.join(decisionDirectory, 'photoshop-visual-decision.json'),
    `${JSON.stringify(createPhotoshopDecisionFixture(), null, 2)}\n`,
    'utf8',
  );

  const report = await importPhotoshopVisualDecisions({
    queue: createQueueFixture(),
    evidence: {
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'pending',
          checks: {},
        },
      ],
    },
    decisionsRoot,
    projectRoot: temporaryDirectory,
  });

  const schoolEvidence = report.items.find((item) => item.itemId === 'school-q');

  assert.equal(report.status, 'rejected-regenerate');
  assert.equal(report.importedPhotoshopDecisionCount, 1);
  assert.equal(schoolEvidence.finalDecision, 'rejected-regenerate');
  assert.equal(schoolEvidence.reviewer, 'Codex Photoshop Workbench');
  assert.match(schoolEvidence.rejectionReasons.join('\n'), /raised-left-arm/u);
  assert.equal(
    schoolEvidence.checks['body-action-fit: four poses match the current body silhouette and action anchors'],
    'fail',
  );
  assert.equal(
    schoolEvidence.checks['alpha-edge-clean: transparent holes, anti-aliased edges, and corners remain clean'],
    'not-reviewed-after-rejection',
  );
  assert.equal(
    schoolEvidence.checks['layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking'],
    'not-reviewed-after-rejection',
  );
});

test('refreshes Photoshop decisions for evidence entries no longer in the pending queue', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-decisions-'));
  const decisionsRoot = path.join(temporaryDirectory, 'photoshop-fit-workbench');
  const decisionDirectory = path.join(decisionsRoot, 'top-school-q');
  await mkdir(decisionDirectory, { recursive: true });
  await writeFile(
    path.join(decisionDirectory, 'photoshop-visual-decision.json'),
    `${JSON.stringify({
      ...createPhotoshopDecisionFixture(),
      processedLayerDirectory: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/processed-layers',
    }, null, 2)}\n`,
    'utf8',
  );

  const report = await importPhotoshopVisualDecisions({
    queue: { items: [] },
    evidence: {
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'rejected-regenerate',
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors': 'fail',
            'layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking': 'pass',
          },
          photoshopProcessedLayerDirectory: 'apps/web/public/live2d/study-companion/layers-photoshop/top/school-q',
        },
      ],
    },
    decisionsRoot,
    projectRoot: temporaryDirectory,
  });

  const schoolEvidence = report.items.find((item) => item.itemId === 'school-q');

  assert.equal(report.importedPhotoshopDecisionCount, 1);
  assert.equal(
    schoolEvidence.photoshopProcessedLayerDirectory,
    'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/processed-layers',
  );
  assert.equal(
    schoolEvidence.checks['body-action-fit: four poses match the current body silhouette and action anchors'],
    'fail',
  );
});

function createQueueFixture() {
  return {
    items: [
      {
        itemId: 'school-q',
        slot: 'top',
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'alpha-edge-clean: transparent holes, anti-aliased edges, and corners remain clean',
          'layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking',
        ],
      },
    ],
  };
}

function createPhotoshopDecisionFixture() {
  return {
    generatedAt: '2026-07-03T14:58:18.431Z',
    itemId: 'school-q',
    slot: 'top',
    decision: 'rejected-regenerate',
    fitGateStatus: 'pass',
    photoshopResultPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-fit-workbench-result.json',
    fitAfterPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-school-q-fit-after.json',
    processedLayerDirectory: 'apps/web/public/live2d/study-companion/layers-photoshop/top/school-q',
    reviewEvidence: {
      cheer: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/review/q-companion-cheer-overlay.png',
    },
    blockingFindings: [
      {
        pose: 'cheer',
        severity: 'P1',
        finding: 'The raised-left-arm body action is not matched by the sleeve shape.',
      },
    ],
  };
}
