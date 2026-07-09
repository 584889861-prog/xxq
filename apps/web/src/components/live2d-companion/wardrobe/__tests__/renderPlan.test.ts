import { describe, expect, it } from 'vitest';
import type { WardrobeManifest } from '../types';
import { createWardrobeRenderPlan } from '../renderPlan';

const ORDERING_GATE_BASE_IMAGE_PATH = '/live2d/study-companion/base/q-companion-base-idle.png';
const LOW_SHOES_DRAW_ORDER = 320;
const HIGH_TOP_DRAW_ORDER = 640;
const TIED_DRAW_ORDER = 500;
const GATED_TOP_DRAW_ORDER = 610;

type WardrobeItem = WardrobeManifest['items'][number];

const manifest: WardrobeManifest = {
  schemaVersion: 2,
  templateId: 'study-companion-v2',
  canvas: { width: 1024, height: 1024 },
  poses: ['idle', 'correct', 'cheer', 'thinking'],
  slots: [],
  drawOrderBands: {},
  anchorSets: {},
  masks: [],
  seams: [],
  items: [
    {
      id: 'top-a',
      slot: 'top',
      label: '上衣 A',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [
        {
          id: 'front',
          role: 'topFront',
          drawOrder: 650,
          imagePattern: '/live2d/study-companion/layers-production/top/top-a/front/q-companion-{pose}.png',
        },
        {
          id: 'back',
          role: 'topBack',
          drawOrder: 450,
          imagePattern: '/live2d/study-companion/layers-production/top/top-a/back/q-companion-{pose}.png',
        },
      ],
    },
    {
      id: 'shoes-a',
      slot: 'shoes',
      label: '鞋 A',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [
        {
          id: 'main',
          role: 'shoes',
          drawOrder: 700,
          imagePattern: '/live2d/study-companion/layers-production/shoes/shoes-a/main/q-companion-{pose}.png',
        },
      ],
    },
  ],
  presets: [],
  compatibilityRules: [],
  unlockRules: [],
  cubismMappings: [],
};

const createApprovedWardrobeItem = ({
  id,
  slot,
  label,
  partId,
  role,
  drawOrder,
}: {
  id: string;
  slot: string;
  label: string;
  partId: string;
  role: string;
  drawOrder: number;
}): WardrobeManifest['items'][number] => ({
  id,
  slot,
  label,
  sourceMode: 'production-png',
  approvalStatus: 'approved',
  approvedForMixAndMatch: true,
  parts: [
    {
      id: partId,
      role,
      drawOrder,
      imagePattern: `/live2d/study-companion/layers-production/${slot}/${id}/${partId}/q-companion-{pose}.png`,
    },
  ],
});

const createLockedSourceMatchedWardrobeItem = ({
  id,
  slot,
  drawOrder,
}: {
  id: string;
  slot: string;
  drawOrder: number;
}): WardrobeManifest['items'][number] => ({
  id,
  slot,
  label: id,
  sourceMode: 'production-png',
  approvalStatus: 'approved',
  approvedForMixAndMatch: false,
  approvedForLockedOutfit: true,
  sourceMatchedSetId: 'cat-chef-v011-fullsplit',
  baseImagePattern: '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-{pose}.png',
  parts: [
    {
      id: slot,
      role: slot,
      drawOrder,
      imagePattern: `/live2d/study-companion/layers-production/${slot}/${id}/q-companion-{pose}.png`,
    },
  ],
});

const createTopGateWardrobeItem = ({
  id,
  sourceMode,
  approvalStatus,
  approvedForMixAndMatch,
  assetRootDirectory = 'layers-production',
  blockedReason,
}: {
  id: string;
  sourceMode: WardrobeItem['sourceMode'];
  approvalStatus: WardrobeItem['approvalStatus'];
  approvedForMixAndMatch: boolean;
  assetRootDirectory?: string;
  blockedReason?: string;
}): WardrobeItem => ({
  id,
  slot: 'top',
  label: id,
  sourceMode,
  approvalStatus,
  approvedForMixAndMatch,
  ...(blockedReason ? { blockedReason } : {}),
  parts: [
    {
      id: 'front',
      role: 'topFront',
      drawOrder: GATED_TOP_DRAW_ORDER,
      imagePattern: `/live2d/study-companion/${assetRootDirectory}/top/${id}/front/q-companion-{pose}.png`,
    },
  ],
});

const NON_RENDERABLE_GATE_ITEMS: Array<[string, WardrobeItem]> = [
  [
    'draft approval status',
    createTopGateWardrobeItem({
      id: 'draft-status-top',
      sourceMode: 'production-png',
      approvalStatus: 'draft',
      approvedForMixAndMatch: true,
    }),
  ],
  [
    'reviewing approval status',
    createTopGateWardrobeItem({
      id: 'reviewing-top',
      sourceMode: 'production-png',
      approvalStatus: 'reviewing',
      approvedForMixAndMatch: true,
    }),
  ],
  [
    'blocked approval status',
    createTopGateWardrobeItem({
      id: 'blocked-top',
      sourceMode: 'production-png',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: true,
      blockedReason: 'missing-production-png',
    }),
  ],
  [
    'approved item without mix-and-match readiness',
    createTopGateWardrobeItem({
      id: 'not-mix-ready-top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
    }),
  ],
  [
    'draft source mode',
    createTopGateWardrobeItem({
      id: 'draft-source-top',
      sourceMode: 'draft',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      assetRootDirectory: 'layers-imagegen',
    }),
  ],
  [
    'cubism source mode',
    createTopGateWardrobeItem({
      id: 'cubism-source-top',
      sourceMode: 'cubism-source',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
    }),
  ],
  [
    'non-production image root',
    createTopGateWardrobeItem({
      id: 'imagegen-root-top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      assetRootDirectory: 'layers-imagegen',
    }),
  ],
];

describe('createWardrobeRenderPlan', () => {
  it('renders approved production-png mix-ready selected parts by drawOrder and expands pose image patterns', () => {
    const plan = createWardrobeRenderPlan({
      manifest,
      pose: 'cheer',
      selection: { shoes: 'shoes-a', top: 'top-a' },
      baseImagePath: '/live2d/study-companion/base/q-companion-base-cheer.png',
    });

    expect(plan.layers.map((layer) => layer.key)).toEqual([
      'base:cheer',
      'top-a:back:cheer',
      'top-a:front:cheer',
      'shoes-a:main:cheer',
    ]);
    expect(plan.layers.map((layer) => `${layer.slot}:${layer.partId}`)).toEqual([
      'base:base',
      'top:back',
      'top:front',
      'shoes:main',
    ]);
    expect(plan.layers.map((layer) => layer.drawOrder)).toEqual([0, 450, 650, 700]);
    expect(plan.layers[1]?.imagePath).toBe(
      '/live2d/study-companion/layers-production/top/top-a/back/q-companion-cheer.png',
    );
  });

  it.each(NON_RENDERABLE_GATE_ITEMS)('keeps only the base layer for %s', (_caseName, nonRenderableItem) => {
    const productionOnlyManifest: WardrobeManifest = {
      ...manifest,
      items: [nonRenderableItem],
    };

    const plan = createWardrobeRenderPlan({
      manifest: productionOnlyManifest,
      pose: 'idle',
      selection: {
        top: nonRenderableItem.id,
      },
      baseImagePath: ORDERING_GATE_BASE_IMAGE_PATH,
    });

    expect(plan.layers.map((layer) => layer.key)).toEqual(['base:idle']);
    expect(plan.layers[0]?.imagePath).toBe(ORDERING_GATE_BASE_IMAGE_PATH);
  });

  it('skips an entire approved item when any part points outside production layers', () => {
    const mixedRootManifest: WardrobeManifest = {
      ...manifest,
      items: [
        {
          id: 'mixed-root-top',
          slot: 'top',
          label: '混合路径上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'front',
              role: 'topFront',
              drawOrder: GATED_TOP_DRAW_ORDER,
              imagePattern: '/live2d/study-companion/layers-production/top/mixed-root/front/q-companion-{pose}.png',
            },
            {
              id: 'trim',
              role: 'topTrim',
              drawOrder: GATED_TOP_DRAW_ORDER + 1,
              imagePattern: '/live2d/study-companion/layers-imagegen/top/mixed-root/trim/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    const plan = createWardrobeRenderPlan({
      manifest: mixedRootManifest,
      pose: 'idle',
      selection: { top: 'mixed-root-top' },
      baseImagePath: ORDERING_GATE_BASE_IMAGE_PATH,
    });

    expect(plan.layers.map((layer) => layer.key)).toEqual(['base:idle']);
  });

  it('renders approved source-matched locked outfit items only when the required base set is complete', () => {
    const sourceMatchedManifest: WardrobeManifest = {
      ...manifest,
      items: [
        createLockedSourceMatchedWardrobeItem({ id: 'cat-chef', slot: 'top', drawOrder: 500 }),
        createLockedSourceMatchedWardrobeItem({ id: 'chef-apron-skirt', slot: 'bottom', drawOrder: 600 }),
        createLockedSourceMatchedWardrobeItem({
          id: 'yellow-mismatched-socks',
          slot: 'legwear',
          drawOrder: 300,
        }),
        createLockedSourceMatchedWardrobeItem({ id: 'yellow-flats', slot: 'shoes', drawOrder: 700 }),
      ],
    };

    const plan = createWardrobeRenderPlan({
      manifest: sourceMatchedManifest,
      pose: 'cheer',
      selection: {
        top: 'cat-chef',
        bottom: 'chef-apron-skirt',
        legwear: 'yellow-mismatched-socks',
        shoes: 'yellow-flats',
      },
      baseImagePath: '/live2d/study-companion/base/q-companion-base-cheer.png',
    });

    expect(plan.layers.map((layer) => layer.key)).toEqual([
      'base:cheer',
      'yellow-mismatched-socks:legwear:cheer',
      'cat-chef:top:cheer',
      'chef-apron-skirt:bottom:cheer',
      'yellow-flats:shoes:cheer',
    ]);
    expect(plan.layers[0]?.imagePath).toBe(
      '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-cheer.png',
    );
  });

  it('drawOrder is the only ordering source for selected item layers', () => {
    const drawOrderOnlyManifest: WardrobeManifest = {
      ...manifest,
      slots: [
        { id: 'top', label: '上衣', userFacingGroup: 'clothing', drawOrderBand: [600, 699] },
        { id: 'shoes', label: '鞋', userFacingGroup: 'clothing', drawOrderBand: [300, 399] },
      ],
      drawOrderBands: {
        top: [600, 699],
        shoes: [300, 399],
      },
      items: [
        createApprovedWardrobeItem({
          id: 'a-top-high',
          slot: 'top',
          label: '高 drawOrder 上衣',
          partId: 'front',
          role: 'aaTopFront',
          drawOrder: HIGH_TOP_DRAW_ORDER,
        }),
        createApprovedWardrobeItem({
          id: 'z-shoes-low',
          slot: 'shoes',
          label: '低 drawOrder 鞋',
          partId: 'main',
          role: 'zzShoesMain',
          drawOrder: LOW_SHOES_DRAW_ORDER,
        }),
      ],
    };

    const plan = createWardrobeRenderPlan({
      manifest: drawOrderOnlyManifest,
      pose: 'idle',
      selection: { top: 'a-top-high', shoes: 'z-shoes-low' },
      baseImagePath: ORDERING_GATE_BASE_IMAGE_PATH,
    });

    expect(plan.layers.map((layer) => `${layer.itemId}:${layer.partId}`)).toEqual([
      'base:base',
      'z-shoes-low:main',
      'a-top-high:front',
    ]);
    expect(plan.layers.map((layer) => layer.drawOrder)).toEqual([
      0,
      LOW_SHOES_DRAW_ORDER,
      HIGH_TOP_DRAW_ORDER,
    ]);
  });

  it('drawOrder is the only ordering source while equal values keep native generation order', () => {
    const stableTieManifest: WardrobeManifest = {
      ...manifest,
      slots: [
        { id: 'shoes', label: '鞋', userFacingGroup: 'clothing', drawOrderBand: [300, 399] },
        { id: 'top', label: '上衣', userFacingGroup: 'clothing', drawOrderBand: [600, 699] },
      ],
      drawOrderBands: {
        shoes: [300, 399],
        top: [600, 699],
      },
      items: [
        createApprovedWardrobeItem({
          id: 'z-top-tie',
          slot: 'top',
          label: '同 drawOrder 上衣',
          partId: 'front',
          role: 'zzTopTie',
          drawOrder: TIED_DRAW_ORDER,
        }),
        createApprovedWardrobeItem({
          id: 'a-shoes-tie',
          slot: 'shoes',
          label: '同 drawOrder 鞋',
          partId: 'main',
          role: 'aaShoesTie',
          drawOrder: TIED_DRAW_ORDER,
        }),
      ],
    };

    const plan = createWardrobeRenderPlan({
      manifest: stableTieManifest,
      pose: 'idle',
      selection: { top: 'z-top-tie', shoes: 'a-shoes-tie' },
      baseImagePath: ORDERING_GATE_BASE_IMAGE_PATH,
    });

    expect(plan.layers.map((layer) => `${layer.itemId}:${layer.partId}`)).toEqual([
      'base:base',
      'z-top-tie:front',
      'a-shoes-tie:main',
    ]);
    expect(plan.layers.map((layer) => layer.drawOrder)).toEqual([
      0,
      TIED_DRAW_ORDER,
      TIED_DRAW_ORDER,
    ]);
  });
});
