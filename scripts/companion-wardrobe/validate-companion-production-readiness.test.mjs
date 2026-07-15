import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCompanionProductionReadinessReport,
  createProductionReadinessOutputPaths,
  createProductionReadinessGateResult,
  validateProductionReadinessItem,
} from './validate-companion-production-readiness.mjs';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

test('writes both canonical and current readiness reports by default', () => {
  const outputPaths = createProductionReadinessOutputPaths()
    .map((outputPath) => outputPath.replaceAll('\\', '/'));

  assert.equal(outputPaths.length, 2);
  assert.equal(outputPaths.some((outputPath) => outputPath.endsWith('/docs/superpowers/audits/companion-dressup-production-readiness.json')), true);
  assert.equal(outputPaths.some((outputPath) => outputPath.endsWith('/docs/superpowers/audits/companion-dressup-production-readiness-current.json')), true);
});

test('writes only the requested readiness report for explicit output paths', () => {
  const outputPaths = createProductionReadinessOutputPaths({
    outputPath: 'tmp/companion-readiness-current.json',
  });

  assert.equal(outputPaths.length, 1);
  assert.match(outputPaths[0].replaceAll('\\', '/'), /\/tmp\/companion-readiness-current\.json$/u);
});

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

test('requires Photoshop source-pixel validation when visual pass is backed by source-pixel review evidence', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'yellow-cloche',
      slot: 'headwear',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/headwear/yellow-cloche/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'yellow-cloche', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'yellow-cloche',
      status: 'pass',
      sourcePixelBatchPath:
        'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/source-pixel-extraction-batch.json',
      sourcePixelReviewPath:
        'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/source-pixel-extraction-review.json',
      fitResultPath: 'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/fit-result.json',
    }),
    productionFiles: createProductionFilesFixture({ itemId: 'yellow-cloche', slot: 'headwear' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'headwear-yellow-cloche-v010',
        itemId: 'yellow-cloche',
        slot: 'headwear',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'photoshop-comparison-required');
  assert.deepEqual(result.blockers, ['photoshop-comparison-source-pixel-validation-missing']);
  assert.equal(result.photoshopComparisonStatus, 'missing-or-failed');
});

test('does not require legacy Photoshop decision when source-pixel review evidence has Photoshop source-pixel validation', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'yellow-cloche',
      slot: 'headwear',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/headwear/yellow-cloche/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'yellow-cloche', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'yellow-cloche',
      status: 'pass',
      sourcePixelBatchPath:
        'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/source-pixel-extraction-batch.json',
      sourcePixelReviewPath:
        'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/source-pixel-extraction-review.json',
      fitResultPath: 'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010/fit-result.json',
      photoshopSourcePixelValidationPath:
        'docs/superpowers/audits/photoshop-source-pixel-workbench/headwear-yellow-cloche-v010/photoshop-source-pixel-workbench-validation.json',
    }),
    productionFiles: createProductionFilesFixture({ itemId: 'yellow-cloche', slot: 'headwear' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'headwear-yellow-cloche-v010',
        itemId: 'yellow-cloche',
        slot: 'headwear',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
  });

  assert.equal(result.status, 'ready');
  assert.deepEqual(result.blockers, []);
  assert.equal(result.photoshopComparisonStatus, 'not-required');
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
      {
        ...createSourcePixelExtractionBatchFixture({
          batchId: 'top-school-q-v001',
          itemId: 'school-q',
          slot: 'top',
          status: 'source-visible-fragment-pass',
        }),
        sourcePixelAnchorCoverageGate: {
          status: 'pass',
        },
      },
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
    imagegenCandidateReviews: [
      createImagegenCandidateReviewFixture({
        itemId: 'sport-buruma',
        slot: 'bottom',
        pose: 'idle',
        status: 'failed-hard-gate',
        productionCopyAllowed: false,
        sourcePixelMatchRequired: false,
      }),
    ],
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

test('allows locked source-matched outfits when fullsplit source-pixel evidence is approved', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'cat-chef',
      slot: 'top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
      approvedForLockedOutfit: true,
      sourceMatchedSetId: 'cat-chef-v011-fullsplit',
      imagePattern: '/live2d/study-companion/layers-production/top/cat-chef/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'cat-chef', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'cat-chef',
      status: 'rejected-regenerate',
    }),
    productionFiles: createProductionFilesFixture({ itemId: 'cat-chef', slot: 'top' }),
    sourcePixelExtractionBatches: [
      {
        ...createSourcePixelExtractionBatchFixture({
          batchId: 'cat-chef-v011-fullsplit:cat-chef',
          itemId: 'cat-chef',
          slot: 'top',
          status: 'pass',
          productionCopyAllowed: true,
        }),
        sourceMatchedSetId: 'cat-chef-v011-fullsplit',
        sourcePixelFullsplitSummaryPath:
          'docs/superpowers/audits/source-pixel-extractions/cat-chef-v011-fullsplit/cat-chef-v011-fullsplit-summary.json',
        photoshopSourcePixelValidation: {
          status: 'pass',
        },
      },
    ],
  });

  assert.equal(result.status, 'ready');
  assert.equal(result.nextState, 'production-approved');
  assert.deepEqual(result.blockers, []);
  assert.equal(result.visualReviewStatus, 'pass');
  assert.deepEqual(result.lockedOutfitSourceMatchedEvidence, {
    status: 'pass',
    sourceMatchedSetId: 'cat-chef-v011-fullsplit',
    sourcePixelFullsplitSummaryPath:
      'docs/superpowers/audits/source-pixel-extractions/cat-chef-v011-fullsplit/cat-chef-v011-fullsplit-summary.json',
    photoshopSourcePixelValidationStatus: 'pass',
  });
});

test('blocks production copy approval when source-pixel deletion gate is missing from the extraction batch', () => {
  const approvedLookingBatch = createSourcePixelExtractionBatchFixture({
    batchId: 'bottom-sport-buruma-v006',
    itemId: 'sport-buruma',
    slot: 'bottom',
    status: 'pass',
    productionCopyAllowed: true,
  });
  delete approvedLookingBatch.sourcePixelDeletionGate;

  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'sport-buruma',
      slot: 'bottom',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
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
    sourcePixelExtractionBatches: [approvedLookingBatch],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.sourcePixelExtraction.sourcePixelDeletionGateStatus, 'missing');
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, false);
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-not-production-copy-approved:bottom-sport-buruma-v006/u);
});

test('routes source-pixel anchor coverage gate failures back to regeneration', () => {
  const approvedLookingBatch = createSourcePixelExtractionBatchFixture({
    batchId: 'bottom-sport-buruma-v007',
    itemId: 'sport-buruma',
    slot: 'bottom',
    status: 'pass',
    productionCopyAllowed: true,
  });
  approvedLookingBatch.sourcePixelAnchorCoverageGate = {
    status: 'fail',
  };

  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'sport-buruma',
      slot: 'bottom',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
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
    sourcePixelExtractionBatches: [approvedLookingBatch],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.equal(result.sourcePixelExtraction.sourcePixelAnchorCoverageGateStatus, 'fail');
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, false);
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-source-anchor-missing:bottom-sport-buruma-v007/u);
});

test('blocks production copy approval when source-pixel anchor coverage gate is missing from the extraction batch', () => {
  const approvedLookingBatch = createSourcePixelExtractionBatchFixture({
    batchId: 'bottom-sport-buruma-v008',
    itemId: 'sport-buruma',
    slot: 'bottom',
    status: 'pass',
    productionCopyAllowed: true,
  });
  delete approvedLookingBatch.sourcePixelAnchorCoverageGate;

  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'sport-buruma',
      slot: 'bottom',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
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
    sourcePixelExtractionBatches: [approvedLookingBatch],
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'source-pixel-extraction-required');
  assert.equal(result.sourcePixelExtraction.sourcePixelAnchorCoverageGateStatus, 'missing');
  assert.equal(result.sourcePixelExtraction.productionCopyApproved, false);
  assert.match(result.blockers.join('\n'), /source-pixel-extraction-anchor-coverage-gate-missing:bottom-sport-buruma-v008/u);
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
    sourcePixelAnchorCoverageGateStatus: 'pass',
    sourcePixelDeletionGateStatus: 'pass',
    status: 'pass',
  });
});

test('routes base-neutrality failures back to regeneration before production approval', () => {
  const result = validateProductionReadinessItem({
    manifestItem: createManifestItemFixture({
      id: 'red-side-bow',
      slot: 'hairAccessory',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      imagePattern: '/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png',
    }),
    fitItem: createFitItemFixture({ itemId: 'red-side-bow', status: 'pass' }),
    visualReviewItem: createVisualReviewItemFixture({
      itemId: 'red-side-bow',
      status: 'pass',
      photoshopDecisionPath:
        'docs/superpowers/audits/photoshop-fit-workbench/hairAccessory-red-side-bow/photoshop-visual-decision.json',
    }),
    photoshopDecisionRecord: createPhotoshopDecisionRecordFixture(),
    productionFiles: createProductionFilesFixture({ itemId: 'red-side-bow', slot: 'hairAccessory' }),
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'hairAccessory-red-side-bow-v001',
        itemId: 'red-side-bow',
        slot: 'hairAccessory',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
    baseNeutralityAudit: createBaseNeutralityAuditFixture({
      itemId: 'red-side-bow',
      slot: 'hairAccessory',
      status: 'fail',
      failedPoseIds: ['idle', 'correct'],
      productionApprovalAllowed: false,
    }),
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.nextState, 'rejected-regenerate');
  assert.equal(result.readyForProductionApproval, false);
  assert.match(result.blockers.join('\n'), /base-neutrality-failed:idle,correct/u);
  assert.equal(result.baseNeutrality.auditStatus, 'fail');
  assert.equal(result.baseNeutrality.productionApprovalAllowed, false);
  assert.deepEqual(result.baseNeutrality.failedPoseIds, ['idle', 'correct']);
  assert.equal(result.baseNeutrality.auditItemIdMatches, true);
  assert.equal(result.baseNeutrality.auditSlotMatches, true);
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
    cleanBaseNativeExecution: createCleanBaseNativeExecutionFixture({ status: 'completed' }),
    cleanBaseCandidateGate: createCleanBaseCandidateGateFixture({ status: 'pass' }),
  });

  assert.equal(report.totalItemCount, 3);
  assert.deepEqual(report.readyItemIds, ['approved-top']);
  assert.deepEqual(report.blockedItemIds.sort(), ['retry-top', 'school-q']);
  assert.equal(report.items.find((item) => item.itemId === 'school-q')?.nextState, 'visually-reviewed-required');
});

test('blocks all production approval while clean base native edit is not validated', () => {
  const report = createCompanionProductionReadinessReport({
    manifest: {
      items: [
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
          items: [createFitItemFixture({ itemId: 'approved-top', status: 'pass' })],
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
    cleanBaseNativeExecution: createCleanBaseNativeExecutionFixture({ status: 'dry-run' }),
    cleanBaseCandidateGate: createCleanBaseCandidateGateFixture({ status: 'fail' }),
  });

  assert.equal(report.cleanBaseReadiness.status, 'blocked');
  assert.deepEqual(report.cleanBaseReadiness.blockers, [
    'clean-base-native-edit-not-validated',
    'clean-base-candidate-gate-not-passed',
  ]);
  assert.deepEqual(report.readyItemIds, []);
  assert.deepEqual(report.blockedItemIds, ['approved-top']);
  assert.equal(report.items[0].status, 'blocked');
  assert.equal(report.items[0].nextState, 'clean-base-required');
  assert.match(report.items[0].blockers.join('\n'), /clean-base-native-edit-not-validated/u);
  assert.match(report.items[0].blockers.join('\n'), /clean-base-candidate-gate-not-passed/u);
});

test('strict production gate fails when clean-base work is still dry-run or any item remains blocked', () => {
  const report = createCompanionProductionReadinessReport({
    manifest: {
      items: [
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
          items: [createFitItemFixture({ itemId: 'approved-top', status: 'pass' })],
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
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'top-approved-top-v001',
        itemId: 'approved-top',
        slot: 'top',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
    cleanBaseNativeExecution: createCleanBaseNativeExecutionFixture({ status: 'dry-run' }),
    cleanBaseCandidateGate: createCleanBaseCandidateGateFixture({ status: 'fail' }),
  });

  const gateResult = createProductionReadinessGateResult(report);

  assert.equal(gateResult.status, 'fail');
  assert.equal(gateResult.exitCode, 1);
  assert.equal(gateResult.readyCount, 0);
  assert.equal(gateResult.blockedCount, 1);
  assert.match(gateResult.blockers.join('\n'), /not-all-items-ready/u);
  assert.match(gateResult.blockers.join('\n'), /clean-base-native-edit-not-completed/u);
  assert.match(gateResult.blockers.join('\n'), /clean-base-candidate-gate-not-passed/u);
});

test('strict production gate passes only when every item is ready and clean-base native edit completed', () => {
  const report = createCompanionProductionReadinessReport({
    manifest: {
      items: [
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
          items: [createFitItemFixture({ itemId: 'approved-top', status: 'pass' })],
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
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'top-approved-top-v001',
        itemId: 'approved-top',
        slot: 'top',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
    cleanBaseNativeExecution: createCleanBaseNativeExecutionFixture({ status: 'completed' }),
    cleanBaseCandidateGate: createCleanBaseCandidateGateFixture({ status: 'pass' }),
  });

  const gateResult = createProductionReadinessGateResult(report);

  assert.equal(gateResult.status, 'pass');
  assert.equal(gateResult.exitCode, 0);
  assert.equal(gateResult.readyCount, 1);
  assert.equal(gateResult.blockedCount, 0);
  assert.deepEqual(gateResult.blockers, []);
});

test('uses base-neutrality audits by item id when creating readiness reports', () => {
  const report = createCompanionProductionReadinessReport({
    manifest: {
      items: [
        createManifestItemFixture({
          id: 'red-side-bow',
          slot: 'hairAccessory',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          imagePattern: '/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png',
        }),
      ],
    },
    fitSummary: {
      slots: {
        hairAccessory: {
          items: [createFitItemFixture({ itemId: 'red-side-bow', status: 'pass' })],
        },
      },
    },
    visualReview: {
      items: [
        createVisualReviewItemFixture({
          itemId: 'red-side-bow',
          status: 'pass',
          photoshopDecisionPath:
            'docs/superpowers/audits/photoshop-fit-workbench/hairAccessory-red-side-bow/photoshop-visual-decision.json',
        }),
      ],
    },
    photoshopDecisionRecordsByItemId: {
      'red-side-bow': createPhotoshopDecisionRecordFixture(),
    },
    productionFilesByItemId: {
      'red-side-bow': createProductionFilesFixture({ itemId: 'red-side-bow', slot: 'hairAccessory' }),
    },
    sourcePixelExtractionBatches: [
      createSourcePixelExtractionBatchFixture({
        batchId: 'hairAccessory-red-side-bow-v001',
        itemId: 'red-side-bow',
        slot: 'hairAccessory',
        status: 'pass',
        productionCopyAllowed: true,
      }),
    ],
    baseNeutralityAuditsByItemId: {
      'red-side-bow': createBaseNeutralityAuditFixture({
        itemId: 'red-side-bow',
        slot: 'hairAccessory',
        status: 'fail',
        failedPoseIds: ['idle'],
        productionApprovalAllowed: false,
      }),
    },
    cleanBaseNativeExecution: createCleanBaseNativeExecutionFixture({ status: 'completed' }),
    cleanBaseCandidateGate: createCleanBaseCandidateGateFixture({ status: 'pass' }),
  });

  assert.deepEqual(report.readyItemIds, []);
  assert.deepEqual(report.blockedItemIds, ['red-side-bow']);
  assert.match(report.items[0].blockers.join('\n'), /base-neutrality-failed:idle/u);
});

function createManifestItemFixture({
  id,
  slot = 'top',
  sourceMode = 'draft',
  approvalStatus = 'draft',
  approvedForMixAndMatch = false,
  imagePattern = `/live2d/study-companion/layers-imagegen/${slot}/${id}/base/q-companion-{pose}.png`,
  ...manifestItemOverrides
}) {
  return {
    id,
    slot,
    label: id,
    sourceMode,
    approvalStatus,
    approvedForMixAndMatch,
    ...manifestItemOverrides,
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

function createVisualReviewItemFixture({
  itemId,
  status,
  photoshopDecisionPath = null,
  photoshopSourcePixelValidationPath = null,
  sourcePixelBatchPath = null,
  sourcePixelReviewPath = null,
  fitResultPath = null,
}) {
  return {
    itemId,
    status,
    reviewedAt: '2026-07-03T00:00:00.000Z',
    reviewer: 'test',
    evidence: ['docs/superpowers/audits/contact-sheet.png'],
    ...(photoshopDecisionPath || photoshopSourcePixelValidationPath || sourcePixelBatchPath || sourcePixelReviewPath || fitResultPath
      ? {
          evidence: {
            contactSheet: 'docs/superpowers/audits/contact-sheet.png',
            photoshopDecisionPath,
            photoshopSourcePixelValidationPath,
            sourcePixelBatchPath,
            sourcePixelReviewPath,
            fitResultPath,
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
    sourcePixelAnchorCoverageGate: {
      status: status === 'pass' ? 'pass' : 'missing',
    },
    sourcePixelDeletionGate: {
      status: status === 'pass' ? 'pass' : 'missing',
      mismatchedPixelCount: 0,
      visibleWhereSourceTransparentPixelCount: 0,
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

function createBaseNeutralityAuditFixture({
  itemId,
  slot,
  status,
  failedPoseIds = [],
  productionApprovalAllowed = status === 'pass',
}) {
  return {
    schemaVersion: 1,
    generatedAt: '2026-07-05T00:00:00.000Z',
    status,
    itemId,
    slot,
    productionApprovalAllowed,
    failedPoseIds,
  };
}

function createCleanBaseNativeExecutionFixture({ status }) {
  return {
    schemaVersion: 1,
    generatedAt: '2026-07-06T00:00:00.000Z',
    status,
    dryRun: status !== 'completed',
    taskCount: REQUIRED_POSES.length,
  };
}

function createCleanBaseCandidateGateFixture({ status }) {
  return {
    schemaVersion: 1,
    generatedAt: '2026-07-06T00:00:00.000Z',
    status,
    failedPoseCount: status === 'pass' ? 0 : 1,
  };
}
