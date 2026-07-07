import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import {
  createLayerTransform,
  createPhotoshopReviewGeometry,
  createPhotoshopLayerOutputPath,
  createTopTargetBounds,
  resolveSourceImagePattern,
  resolvePhotoshopLayerOutputDirectory,
  selectVisualQueueItem,
} from './create-companion-photoshop-fit-workbench.mjs';

test('creates verifier-compatible top target bounds for thinking pose', () => {
  const targetBounds = createTopTargetBounds({
    neck: { x: 512, y: 370 },
    shoulderLeft: { x: 428, y: 402 },
    shoulderRight: { x: 594, y: 402 },
    waist: { x: 512, y: 582 },
  });

  assert.deepEqual(targetBounds, {
    minimumX: 332,
    minimumY: 308,
    maximumX: 690,
    maximumY: 624,
  });
});

test('creates a Photoshop transform that recenters source bounds into target bounds', () => {
  const transform = createLayerTransform({
    sourceBounds: {
      minimumX: 348,
      minimumY: 312,
      maximumX: 673,
      maximumY: 603,
    },
    targetBounds: {
      minimumX: 332,
      minimumY: 308,
      maximumX: 690,
      maximumY: 624,
    },
  });

  assert.deepEqual(transform, {
    mode: 'scale-about-center-then-translate',
    scaleXPercent: 110.1227,
    scaleYPercent: 108.5616,
    translateX: 0.5,
    translateY: 8.5,
    clampedScale: false,
  });
});

test('keeps production-png layers in source coordinates for Photoshop visual evidence', () => {
  const sourceBounds = {
    minimumX: 418,
    minimumY: 500,
    maximumX: 601,
    maximumY: 641,
  };
  const targetBounds = {
    minimumX: 317,
    minimumY: 541,
    maximumX: 706,
    maximumY: 838,
  };
  const reviewGeometry = createPhotoshopReviewGeometry({
    sourceBounds,
    targetBounds,
    manifestItem: {
      sourceMode: 'production-png',
    },
  });

  assert.deepEqual(reviewGeometry, {
    mode: 'source-coordinate-overlay',
    targetBounds: sourceBounds,
    transform: {
      mode: 'source-coordinate-overlay',
      scaleXPercent: 100,
      scaleYPercent: 100,
      translateX: 0,
      translateY: 0,
      clampedScale: false,
    },
  });
});

test('uses manifest production image pattern for production-png Photoshop evidence', () => {
  const sourceImagePattern = resolveSourceImagePattern({
    manifestItem: {
      sourceMode: 'production-png',
      parts: [
        {
          imagePattern: '/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png',
        },
      ],
    },
    selectedQueueItem: {
      imagePaths: {
        idle: '/live2d/study-companion/layers-imagegen/hairAccessory/red-side-bow/q-companion-idle.png',
      },
    },
  });

  assert.equal(
    sourceImagePattern,
    '/live2d/study-companion/layers-production/hairAccessory/red-side-bow/q-companion-{pose}.png',
  );
});

test('routes processed Photoshop layers to the audit batch directory by default', () => {
  const projectRoot = path.resolve('D:/IDEA/xqq');
  const batchDirectoryPath = path.join(
    projectRoot,
    'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden',
  );
  const outputDirectory = resolvePhotoshopLayerOutputDirectory({
    batchDirectoryPath,
    selectedQueueItem: {
      slot: 'top',
      itemId: 'retro-garden',
    },
  });
  const outputPath = createPhotoshopLayerOutputPath({
    layerOutputDirectory: outputDirectory,
    pose: 'cheer',
  });

  assert.equal(
    outputPath,
    path.join(batchDirectoryPath, 'processed-layers', 'q-companion-cheer.png'),
  );
  assert.doesNotMatch(outputPath, /apps[\\/]web[\\/]public/u);
});

test('rejects processed Photoshop layer output roots inside runtime public assets', () => {
  const projectRoot = path.resolve('D:/IDEA/xqq');

  assert.throws(
    () =>
      resolvePhotoshopLayerOutputDirectory({
        batchDirectoryPath: path.join(
          projectRoot,
          'docs/superpowers/audits/photoshop-fit-workbench/top-retro-garden',
        ),
        requestedPhotoshopLayerRoot: path.join(
          projectRoot,
          'apps/web/public/live2d/study-companion/layers-photoshop',
        ),
        selectedQueueItem: {
          slot: 'top',
          itemId: 'retro-garden',
        },
      }),
    /Photoshop processed layer output must stay outside runtime public assets/u,
  );
});

test('recreates a Photoshop queue item from rejected visual evidence', () => {
  const selectedQueueItem = selectVisualQueueItem({
    visualQueue: { items: [] },
    visualEvidence: {
      items: [
        {
          itemId: 'school-q',
          finalDecision: 'rejected-regenerate',
          checks: {
            'body-action-fit: four poses match the current body silhouette and action anchors': 'fail',
            'layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking':
              'not-reviewed-after-rejection',
          },
        },
      ],
    },
    manifest: {
      items: [
        {
          id: 'school-q',
          slot: 'top',
          label: '学校 Q 版',
          parts: [
            {
              imagePattern: '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-{pose}.png',
            },
          ],
        },
      ],
    },
    itemId: 'school-q',
    slot: 'top',
  });

  assert.equal(selectedQueueItem.itemId, 'school-q');
  assert.equal(selectedQueueItem.slot, 'top');
  assert.equal(selectedQueueItem.status, 'evidence-recheck');
  assert.equal(selectedQueueItem.sourceReadinessState, 'recheck-from-visual-evidence');
  assert.equal(
    selectedQueueItem.imagePaths.cheer,
    '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-cheer.png',
  );
  assert.deepEqual(selectedQueueItem.checks, [
    'body-action-fit: four poses match the current body silhouette and action anchors',
    'layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking',
  ]);
});
