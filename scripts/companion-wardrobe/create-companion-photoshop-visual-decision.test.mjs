import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { createCompanionPhotoshopVisualDecision } from './create-companion-photoshop-visual-decision.mjs';

test('rejects clamped Photoshop fit output instead of treating fit pass as visual pass', () => {
  const projectRoot = path.resolve('D:/IDEA/xqq');
  const decision = createCompanionPhotoshopVisualDecision({
    projectRoot,
    photoshopResultPath: path.join(
      projectRoot,
      'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/photoshop-fit-workbench-result.json',
    ),
    result: {
      status: 'pass',
      generatedAt: '2026-07-04T06:33:40Z',
      itemId: 'retro-garden',
      slot: 'top',
      tasks: [
        {
          pose: 'idle',
          layerOutputPath: path.join(
            projectRoot,
            'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/processed-layers/q-companion-idle.png',
          ),
          reviewOutputPath: path.join(
            projectRoot,
            'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/review/q-companion-idle-overlay.png',
          ),
          transform: {
            scaleXPercent: 129.304,
            scaleYPercent: 138,
            translateX: -4,
            translateY: -46.5,
            clampedScale: true,
          },
        },
        {
          pose: 'cheer',
          layerOutputPath: path.join(
            projectRoot,
            'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/processed-layers/q-companion-cheer.png',
          ),
          reviewOutputPath: path.join(
            projectRoot,
            'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/review/q-companion-cheer-overlay.png',
          ),
          transform: {
            scaleXPercent: 115.6156,
            scaleYPercent: 101.2862,
            translateX: 17,
            translateY: -5,
            clampedScale: false,
          },
        },
      ],
    },
    manualBlockingFindings: [
      {
        pose: 'cheer',
        severity: 'P1',
        finding: 'body-action-fit failed: raised sleeve opening floats away from the arm action.',
      },
    ],
  });

  assert.equal(decision.decision, 'rejected-regenerate');
  assert.equal(decision.fitGateStatus, 'pass');
  assert.equal(
    decision.photoshopResultPath,
    'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/photoshop-fit-workbench-result.json',
  );
  assert.equal(
    decision.processedLayerDirectory,
    'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/processed-layers',
  );
  assert.match(
    decision.blockingFindings.map((finding) => finding.finding).join('\n'),
    /clamped scale|exceeds strict visual tolerance/u,
  );
  assert.equal(
    decision.reviewEvidence.idle,
    'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden/review/q-companion-idle-overlay.png',
  );
});
