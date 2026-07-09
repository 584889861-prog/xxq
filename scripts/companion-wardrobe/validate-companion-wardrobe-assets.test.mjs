import test from 'node:test';
import assert from 'node:assert/strict';

import {
  loadCompanionWardrobeManifest,
  validateCompanionWardrobeManifest,
} from './validate-companion-wardrobe-assets.mjs';

const CANONICAL_CANVAS_SIZE = 1024;
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const IMAGEGEN_LAYER_PATTERN =
  '/live2d/study-companion/layers-imagegen/legwear/white-short-socks/q-companion-{pose}.png';
const PRODUCTION_LAYER_PATTERN =
  '/live2d/study-companion/layers-production/top/white-lolita/q-companion-{pose}.png';
const PRODUCTION_LAYER_PREFIX_ERROR =
  /production-png must use \/live2d\/study-companion\/layers-production\//u;

test('companion wardrobe manifest follows the asset contract', async () => {
  const manifest = await loadCompanionWardrobeManifest();
  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.canvas.width, CANONICAL_CANVAS_SIZE);
  assert.equal(validationResult.summary.canvas.height, CANONICAL_CANVAS_SIZE);
  assert.ok(validationResult.summary.itemCount > 0);
});

test('rejects approved production items that reference unknown slots, masks, or unsafe paths', async () => {
  const manifest = {
    schemaVersion: 2,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    slots: [{ id: 'top' }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    items: [
      {
        id: 'unsafe-top',
        slot: 'missing-slot',
        label: 'Unsafe top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'front',
            role: 'topFront',
            drawOrder: 800,
            anchorSetId: 'missing-anchor',
            fitMaskId: 'missing-mask',
            imagePattern: 'https://example.com/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /unknown slot/u);
  assert.match(errorOutput, /unknown anchorSetId/u);
  assert.match(errorOutput, /unknown maskId/u);
  assert.match(errorOutput, PRODUCTION_LAYER_PREFIX_ERROR);
  assert.match(errorOutput, /must start with \/live2d\/study-companion\//u);
  assert.match(errorOutput, /drawOrder/u);
});

test('rejects approved v2 production parts outside layers-production', async (testContext) => {
  const invalidImagePatterns = [
    IMAGEGEN_LAYER_PATTERN,
    '/live2d/study-companion/layers/top/white-lolita/q-companion-{pose}.png',
    '/live2d/study-companion/layers-canonical/top/white-lolita/q-companion-{pose}.png',
    'https://example.com/q-companion-{pose}.png',
  ];

  for (const imagePattern of invalidImagePatterns) {
    await testContext.test(imagePattern, async () => {
      const manifest = createApprovedV2ProductionManifest({
        part: {
          imagePattern,
        },
      });

      const validationResult = await validateCompanionWardrobeManifest(manifest);
      const errorOutput = validationResult.errors.join('\n');

      assert.match(errorOutput, PRODUCTION_LAYER_PREFIX_ERROR);
    });
  }
});

test('rejects approved v1 production parts outside layers-production', async () => {
  const manifest = createApprovedV1ProductionManifest({
    part: {
      imagePattern: IMAGEGEN_LAYER_PATTERN,
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, PRODUCTION_LAYER_PREFIX_ERROR);
});

test('allows draft production items to reference imagegen paths without approving them', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'draft-top',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
    },
    part: {
      imagePattern: IMAGEGEN_LAYER_PATTERN,
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.approvedItemCount, 0);
});

test('rejects imagegen draft items marked as mix-and-match approved', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'draft-school-q',
      sourceMode: 'imagegen-layer',
      approvalStatus: 'draft',
      approvedForMixAndMatch: true,
    },
    part: {
      imagePattern: IMAGEGEN_LAYER_PATTERN,
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /imagegen-layer items must set approvedForMixAndMatch to false/u);
});

test('rejects imagegen draft items with approved status', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'draft-school-q',
      sourceMode: 'imagegen-layer',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
    },
    part: {
      imagePattern: IMAGEGEN_LAYER_PATTERN,
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /imagegen-layer items must not use approved approvalStatus/u);
});

test('accepts blocked production placeholders without PNG files as warnings', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'blocked-golden-top',
      label: 'Blocked golden top',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: false,
      blockedReason: 'missing-production-png',
    },
    part: {
      imagePattern: '/live2d/study-companion/layers-production/top/blocked-golden-top/q-companion-{pose}.png',
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const warningOutput = validationResult.warnings.join('\n');

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.approvedItemCount, 0);
  assert.equal(validationResult.summary.imageCount, 0);
  assert.match(warningOutput, /blocked placeholder is missing production PNG/u);
});

test('counts draft items separately from approved production items', async () => {
  const manifest = createApprovedV2ProductionManifest();
  manifest.items.push({
    id: 'draft-top',
    slot: 'top',
    label: 'Draft top',
    sourceMode: 'imagegen-layer',
    approvalStatus: 'draft',
    approvedForMixAndMatch: false,
    parts: [
      {
        id: 'front',
        role: 'topFront',
        drawOrder: 500,
        anchorSetId: 'top-template',
        fitMaskId: 'top-fit',
        imagePattern: IMAGEGEN_LAYER_PATTERN,
      },
    ],
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.draftItemCount, 1);
  assert.equal(validationResult.summary.approvedItemCount, 1);
  assert.equal(validationResult.summary.approvedMixAndMatchItemCount, 1);
  assert.equal(validationResult.summary.approvedLockedOutfitItemCount, 0);
});

test('counts approved locked outfit production items without treating them as drafts', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'locked-cat-chef',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
      approvedForLockedOutfit: true,
      sourceMatchedSetId: 'cat-chef-v011-fullsplit',
      baseImagePattern: '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-{pose}.png',
      requires: ['locked-cat-bottom'],
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.draftItemCount, 0);
  assert.equal(validationResult.summary.approvedItemCount, 1);
  assert.equal(validationResult.summary.approvedMixAndMatchItemCount, 0);
  assert.equal(validationResult.summary.approvedLockedOutfitItemCount, 1);
});

test('rejects locked outfit production items without source-matched evidence fields', async () => {
  const manifest = createApprovedV2ProductionManifest({
    item: {
      id: 'bad-locked-cat-chef',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
      approvedForLockedOutfit: true,
    },
  });

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /sourceMatchedSetId/u);
  assert.match(errorOutput, /baseImagePattern/u);
  assert.match(errorOutput, /requires/u);
});

test('rejects asset paths that escape the study companion public root', async () => {
  const manifest = {
    schemaVersion: 2,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    slots: [{ id: 'top' }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    items: [
      {
        id: 'escaping-top',
        slot: 'top',
        label: 'Escaping top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'front',
            role: 'topFront',
            drawOrder: 500,
            anchorSetId: 'top-template',
            fitMaskId: 'top-fit',
            imagePattern: '/live2d/study-companion/../skeletal-companion/base-body.png',
          },
        ],
      },
    ],
  };

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /outside .*\/live2d\/study-companion\//u);
});

test('uses v2 fitMaskId rules even when an approved v2 item has an invalid sourceMode', async () => {
  const manifest = {
    schemaVersion: 2,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    slots: [{ id: 'top' }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    items: [
      {
        id: 'wrong-source-top',
        slot: 'top',
        label: 'Wrong source top',
        sourceMode: 'imagegen-layer',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'front',
            role: 'topFront',
            drawOrder: 500,
            anchorSetId: 'top-template',
            fitMaskId: 'top-fit',
            imagePattern: IMAGEGEN_LAYER_PATTERN,
          },
        ],
      },
    ],
  };

  const validationResult = await validateCompanionWardrobeManifest(manifest);
  const errorOutput = validationResult.errors.join('\n');

  assert.match(errorOutput, /approved item must use one of sourceMode/u);
  assert.doesNotMatch(errorOutput, /must include maskId/u);
});

test('accepts approved v2 production parts with fitMaskId', async () => {
  const manifest = {
    schemaVersion: 2,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    slots: [{ id: 'top' }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    items: [
      {
        id: 'safe-top',
        slot: 'top',
        label: 'Safe top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'front',
            role: 'topFront',
            drawOrder: 500,
            anchorSetId: 'top-template',
            fitMaskId: 'top-fit',
            imagePattern: PRODUCTION_LAYER_PATTERN,
          },
        ],
      },
    ],
  };

  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
});

function createApprovedV1ProductionManifest(overrides = {}) {
  const { item = {}, part = {} } = overrides;

  return {
    schemaVersion: 1,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    templateAnchors: {},
    items: [
      {
        id: 'safe-top',
        slot: 'top',
        label: 'Safe top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        ...item,
        parts: [
          {
            id: 'front',
            drawOrder: 500,
            anchorSetId: 'top-template',
            maskId: 'body-front',
            imagePattern: PRODUCTION_LAYER_PATTERN,
            ...part,
          },
        ],
      },
    ],
  };
}

function createApprovedV2ProductionManifest(overrides = {}) {
  const { item = {}, part = {} } = overrides;

  return {
    schemaVersion: 2,
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    poses: REQUIRED_POSES,
    slots: [{ id: 'top' }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    items: [
      {
        id: 'safe-top',
        slot: 'top',
        label: 'Safe top',
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        ...item,
        parts: [
          {
            id: 'front',
            role: 'topFront',
            drawOrder: 500,
            anchorSetId: 'top-template',
            fitMaskId: 'top-fit',
            imagePattern: PRODUCTION_LAYER_PATTERN,
            ...part,
          },
        ],
      },
    ],
  };
}
