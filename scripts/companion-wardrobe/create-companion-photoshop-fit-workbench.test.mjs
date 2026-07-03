import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createLayerTransform,
  createTopTargetBounds,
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
