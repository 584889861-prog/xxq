import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCompanionProductionReadinessReport,
  validateProductionReadinessItem,
} from './validate-companion-production-readiness.mjs';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

test('blocks retry items even when other evidence is present', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'retry-top' }),
    fitItem: createFitItemFixture({ itemId: 'retry-top', status: 'fail' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'retry-top', status: 'pass' }),
    productionFiles: createProductionFilesFixture({ itemId: 'retry-top' }),
  });

  assert.equal(result.status, 'blocked');
  assert.match(result.blockers.join('\n'), /fit-status-fail/u);
});

test('blocks fit-passed draft items until visual review and production files exist', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'school-q' }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: undefined,
    productionFiles: {},
  });

  assert.equal(result.status, 'blocked');
  assert.match(result.blockers.join('\n'), /visual-review-missing/u);
  assert.match(result.blockers.join('\n'), /production-png-missing/u);
  assert.equal(result.readyForProductionApproval, false);
});

test('routes visually rejected fit-passed items back to regeneration', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'school-q' }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'school-q', status: 'rejected-regenerate' }),
    productionFiles: {},
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.equal(result.fitGateStatus, 'rejected-regenerate');
  assert.equal(result.pixelFitGateStatus, 'pass');
  assert.equal(result.fitStatus, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /visual-review-rejected-regenerate/u);
});

test('routes failed imagegen candidates back to regeneration before production copy', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'retro-gym-sport' }),
    fitItem: createFitItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    productionFiles: {},
    imagegenCandidateReviews: [
      createImagegenCandidateReviewFixture({
        itemId: 'retro-gym-sport',
        status: 'failed-hard-gate',
        productionCopyAllowed: false,
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /imagegen-candidate-failed-hard-gate:cheer/u);
  assert.match(result.blockers.join('\n'), /imagegen-candidate-production-copy-blocked:cheer/u);
});

test('routes semantically rejected imagegen candidates back to regeneration even after hard gate pass', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'retro-gym-sport' }),
    fitItem: createFitItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    productionFiles: {},
    imagegenCandidateReviews: [
      createImagegenCandidateReviewFixture({
        itemId: 'retro-gym-sport',
        status: 'passed-hard-gate',
        productionCopyAllowed: true,
        semanticRejectionPath:
          'docs/superpowers/audits/imagegen-candidate-reviews/top-retro-gym-sport-idle/semantic-rejection.json',
        semanticErrorCodes: [
          'standalone-empty-shirt',
          'hidden-garment-reconstruction',
        ],
        pose: 'idle',
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /imagegen-candidate-semantic-rejected:idle/u);
  assert.match(result.blockers.join('\n'), /imagegen-candidate-semantic-rejected:idle:hidden-garment-reconstruction/u);
});

test('routes source-pixel mismatched imagegen candidates back to regeneration', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'retro-gym-sport' }),
    fitItem: createFitItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'retro-gym-sport', status: 'pass' }),
    productionFiles: {},
    imagegenCandidateReviews: [
      createImagegenCandidateReviewFixture({
        itemId: 'retro-gym-sport',
        status: 'passed-hard-gate',
        productionCopyAllowed: true,
        pose: 'cheer',
        errorCodes: ['source-pixel-mismatch'],
        sourcePixelMatch: {
          status: 'fail',
          visibleCandidatePixelCount: 2,
          matchingPixelCount: 0,
          mismatchedPixelCount: 2,
        },
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /imagegen-candidate-source-pixel-mismatch:cheer/u);
});

test('routes source-edit semantic gate failures back to regeneration', () => {
  const sourceEditSemanticFailures = [
    'subject-removal-not-performed',
    'missing-visible-target-pixels',
    'visible-bbox-outside-allowed-bbox',
  ];

  for (const sourceEditSemanticFailure of sourceEditSemanticFailures) {
    const result = validateProductionReadinessItem({
      manifestItem: createManifestItemFixture({ id: 'school-q' }),
      fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
      visualReviewItem: createVisualReviewItemFixture({ itemId: 'school-q', status: 'pass' }),
      productionFiles: {},
      imagegenCandidateReviews: [
        createImagegenCandidateReviewFixture({
          itemId: 'school-q',
          status: 'failed-semantic-gate',
          productionCopyAllowed: true,
          pose: 'idle',
          errorCodes: [sourceEditSemanticFailure],
          sourcePixelMatch: {
            status: 'pass',
            visibleCandidatePixelCount: sourceEditSemanticFailure === 'missing-visible-target-pixels' ? 0 : 3,
            matchingPixelCount: sourceEditSemanticFailure === 'missing-visible-target-pixels' ? 0 : 3,
            mismatchedPixelCount: 0,
          },
        }),
      ],
    });

    assert.equal(result.status, 'blocked');
    assert.equal(result.nextState, 'rejected-regenerate');
    assert.match(result.blockers.join('\n'), new RegExp(`imagegen-candidate-source-edit-semantic-failed:idle:${sourceEditSemanticFailure}`, 'u'));
  }
});

test('routes rejected source-pixel extraction batches back to regeneration', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({ id: 'sport-buruma', slot: 'bottom' }),
    fitItem: createFitItemFixture({ itemId: 'sport-buruma', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'sport-buruma', status: 'pending' }),
    productionFiles: createProductionFilesFixture({ itemId: 'sport-buruma', slot: 'bottom' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'bottom-sport-buruma-v002',
        itemId: 'sport-buruma',
        slot: 'bottom',
        status: 'rejected-regenerate',
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-rejected-regenerate:bottom-sport-buruma-v002/u);
});

test('blocks visual pass items until Photoshop comparison decision is present', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({ itemId: 'school-q', status: 'pass' }),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'photoshop-comparison-required');
  assert.equal(result.photoshopComparisonStatus, 'missing-or-failed');
  assert.deepEqual(result.blockers, ['photoshop-comparison-decision-missing']);
});

test('routes rejected Photoshop comparison decisions back to regeneration', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'school-q',
      status: 'pass',
      photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture({
      decision: 'rejected-regenerate',
      blockingFindings: [{ pose: 'cheer', severity: 'P1', finding: 'sleeve detached' }],
    }),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.match(result.blockers.join('\n'), /photoshop-comparison-decision-rejected-regenerate/u);
  assert.match(result.blockers.join('\n'), /photoshop-comparison-blocking-findings:1/u);
});

test('blocks visually approved production items until source-pixel extraction is production-copy approved', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'school-q',
      status: 'pass',
      photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
    imagegenCandidateReviews: createPassedImagegenCandidateReviewFixtures({ itemId: 'school-q' }),
  });

  assert.equal(result.status, 'blocked');
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-approved-missing/u);
  assert.equal(result.sourcePixelExtraction.status, 'missing');
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, false);
  assert.equal(result.readyForProductionApproval, false);
});

test('blocks source-visible fragments from production approval', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'school-q',
      status: 'pass',
      photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
    imagegenCandidateReviews: createPassedImagegenCandidateReviewFixtures({ itemId: 'school-q' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'top-school-q-v001',
        itemId: 'school-q',
        slot: 'top',
        status: 'source-visible-fragment-pass',
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-not-production-copy-approved:top-school-q-v001/u);
  assert.equal(result.sourcePixelExtraction.status, 'source-visible-fragment-pass');
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, false);
  assert.equal(result.readyForProductionApproval, false);
});

test('requires approved source-pixel extraction before manifest approval', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: false,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'school-q',
      status: 'pass',
      photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
    imagegenCandidateReviews: createPassedImagegenCandidateReviewFixtures({ itemId: 'school-q' }),
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'source-pixel-extraction-required');
  assert.deepEqual(result.blockers, [
    'manifest-not-production-approved',
    'source-pixel-extraction-approved-missing',
  ]);
});

test('does not require imagegen candidates when source-pixel extraction is production-copy approved', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'sport-buruma',
      slot: 'bottom',
      sourceMode: 'production-png',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: false,
      imagePattern: '/live2d/study-companion/layers-production/bottom/sport-buruma/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'sport-buruma', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'sport-buruma',
      status: 'pass',
      photoshopDecisionPath:
        'docs/superpowers/audits/photoshop-fit-workbench/bottom-sport-buruma/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'sport-buruma', slot: 'bottom' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'bottom-sport-buruma-v006',
        itemId: 'sport-buruma',
        slot: 'bottom',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'manifest-approved-required');
  assert.deepEqual(result.blockers, ['manifest-not-production-approved']);
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, true);
});

test('allows an item only when fit, visual review, Photoshop comparison, source-pixel extraction, production files, and manifest state agree', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'school-q',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/top/school-q/base/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'school-q',
      status: 'pass',
      photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'school-q' }),
    imagegenCandidateReviews: createPassedImagegenCandidateReviewFixtures({ itemId: 'school-q' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'top-school-q-v001',
        itemId: 'school-q',
        slot: 'top',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
  });

  assert.equal(result.status, 'ready');
  assert.deepEqual(result.blockers, []);
  assert.equal(result.readyForProductionApproval, true);
  assert.equal(result.photoshopComparisonStatus, 'pass');
  assert.deepEqual(result.sourcePixelExtraction, {
    batchId: 'top-school-q-v001',
    fitStatus: 'pass',
    productionCopyAllowed: true,
    productionCopyApproved: true,
    reviewDecisionStatus: 'approved-for-production-copy',
    reviewProductionCopyAllowed: true,
    reviewStatus: 'pass',
    semanticStatus: 'pass',
    status: 'pass',
  });
});

test('creates a report with retry, fit-pass-waiting-review, and ready buckets', () => {
  const report = createCompanionProductionReadinessReport({
    manifest: {
      items: [
        createManifestItemFixture({ id: 'retry-top' }),
        createManifestItemFixture({ id: 'school-q' }),
        createManifestItemFixture({
          id: 'approved-top',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          imagePattern: '/live2d/study-companion/layers-production/top/approved-top/base/q-companion-{pose}.png',
        }),
      ],
    },
    fitSummary: {
      slots: {
        top: {
          items: [
            createFitItemFixture({ itemId: 'retry-top', status: 'fail' }),
            createFitItemFixture({ itemId: 'school-q', status: 'pass' }),
            createFitItemFixture({ itemId: 'approved-top', status: 'pass' }),
          ],
        },
      },
    },
    visualReview: {
      items: [
        createVisualReviewItemFixture({
          itemId: 'approved-top',
          status: 'pass',
          photoshopDecisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-approved-top/photoshop-visual-decision.json',
        }),
      ],
    },
    photoshopDecisionRecordsByItemId: {
      'approved-top': createPhotoshopDecisionRecordFixture(),
    },
    productionFilesByItemId: {
      'approved-top': createProductionFilesFixture({ itemId: 'approved-top' }),
    },
    imagegenCandidateReviewSummary: {
      candidateReviews: createPassedImagegenCandidateReviewFixtures({ itemId: 'approved-top' }),
    },
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'top-approved-top-v001',
        itemId: 'approved-top',
        slot: 'top',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
  });

  assert.equal(report.totalItemCount, 3);
  assert.deepEqual(report.readyItemIds, ['approved-top']);
  assert.deepEqual(report.blockedItemIds.sort(), ['retry-top', 'school-q']);
  assert.equal(report.items.find((item) => item.itemId === 'school-q')?.nextState, 'visually-reviewed-required');
});

function createManifestItemFixture({
  id,
  slot = 'top',
  sourceMode = 'draft',
  approvalStatus = 'draft',
  approvedForMixAndMatch = false,
  imagePattern = `/live2d/study-companion/layers-imagegen/${slot}/${id}/base/q-companion-{pose}.png`,
}) {
  return {
    id,
    slot,
    label: id,
    sourceMode,
    approvalStatus,
    approvedForMixAndMatch,
    parts: [
      {
        id: 'base',
        role: 'base',
        drawOrder: 500,
        imagePattern,
      },
    ],
  };
}

function createFitItemFixture({ itemId, status }) {
  return {
    itemId,
    status,
    checkedPoseCount: REQUIRED_POSES.length,
    errorCodes: status === 'pass' ? [] : ['bbox-outside-pose-fit'],
  };
}

function createVisualReviewItemFixture({ itemId, status, photoshopDecisionPath = null }) {
  return {
    itemId,
    status,
    reviewedAt: '2026-07-03T00:00:00.000Z',
    reviewer: 'test',
    evidence: ['docs/superpowers/audits/contact-sheet.png'],
    ...(photoshopDecisionPath
      ? {
          evidence: {
            contactSheet: 'docs/superpowers/audits/contact-sheet.png',
            photoshopDecisionPath,
          },
        }
      : {}),
  };
}

function createPhotoshopDecisionRecordFixture({
  decision = 'pass',
  fitGateStatus = 'pass',
  blockingFindings = [],
  missingReviewEvidencePoses = [],
  invalidReviewEvidencePoses = [],
  processedLayerDirectoryStatus = 'pass',
} = {}) {
  return {
    status: 'pass',
    decisionPath: 'docs/superpowers/audits/photoshop-fit-workbench/top-school-q/photoshop-visual-decision.json',
    decision: {
      decision,
      fitGateStatus,
      blockingFindings,
    },
    missingReviewEvidencePoses,
    invalidReviewEvidencePoses,
    processedLayerDirectoryStatus,
  };
}

function createImagegenCandidateReviewFixture({
  itemId,
  status = 'passed-hard-gate',
  productionCopyAllowed = true,
  pose = 'cheer',
  semanticRejectionPath = null,
  semanticErrorCodes = [],
  sourcePixelMatch = {
    status: 'pass',
    visibleCandidatePixelCount: 20,
    matchingPixelCount: 20,
    mismatchedPixelCount: 0,
  },
  errorCodes = status === 'passed-hard-gate' ? [] : ['canvas-size-mismatch'],
}) {
  return {
    itemId,
    slot: 'top',
    pose,
    status,
    errorCodes,
    productionCopyAllowed,
    sourcePixelMatchRequired: true,
    sourcePixelMatch,
    reviewPath: `docs/superpowers/audits/imagegen-failed-candidates/${itemId}/${pose}.json`,
    ...(semanticRejectionPath ? { semanticRejectionPath } : {}),
    ...(semanticErrorCodes.length > 0 ? { semanticErrorCodes } : {}),
  };
}

function createSourcePixelExtractionBatchFixture({
  batchId,
  itemId,
  slot,
  status,
  productionCopyAllowed = false,
  generatedAt = '2026-07-05T00:00:00.000Z',
}) {
  return {
    batchId,
    generatedAt,
    itemId,
    slot,
    status,
    productionCopyAllowed,
    fitResult: {
      status: status === 'pass' ? 'pass' : 'missing',
    },
    semanticGate: {
      status: status === 'pass' ? 'pass' : 'missing',
    },
    reviewGate: {
      status: status === 'pass' ? 'pass' : status,
      productionCopyAllowed,
      decision: {
        status: status === 'pass' ? 'approved-for-production-copy' : status,
      },
    },
  };
}

function createPassedImagegenCandidateReviewFixtures({ itemId }) {
  return REQUIRED_POSES.map((pose) =>
    createImagegenCandidateReviewFixture({
      itemId,
      pose,
    }),
  );
}

function createProductionFilesFixture({ itemId, slot = 'top' }) {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      `/live2d/study-companion/layers-production/${slot}/${itemId}/base/q-companion-${pose}.png`,
    ]),
  );
}
