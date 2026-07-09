import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { normalizeWardrobeManifestDocument } from '../manifest';
import { createWardrobePanelOptions } from '../panelOptions';
import type { WardrobeManifest } from '../types';

const PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';
const REAL_WARDROBE_MANIFEST_PATH = path.join(
  process.cwd(),
  'apps/web/public/live2d/study-companion/wardrobe-manifest.json',
);
const REAL_PRODUCTION_READINESS_PATH = path.join(
  process.cwd(),
  'docs/superpowers/audits/companion-dressup-production-readiness-current.json',
);

const PANEL_SUPPORTED_SLOT_IDS = [
  'hair',
  'top',
  'bottom',
  'legwear',
  'shoes',
  'accessory',
  'headwear',
  'hairAccessory',
  'necklace',
  'jewelry',
  'glasses',
  'earrings',
  'expression',
  'hairColor',
] as const;

const BASE_WARDROBE_MANIFEST: WardrobeManifest = {
  schemaVersion: 2,
  templateId: 'study-companion-v2',
  canvas: { width: 1024, height: 1024 },
  poses: ['idle', 'correct', 'cheer', 'thinking'],
  slots: [],
  drawOrderBands: {},
  anchorSets: {},
  masks: [],
  seams: [],
  items: [],
  presets: [],
  compatibilityRules: [],
  unlockRules: [],
  cubismMappings: [],
};

function createSlotManifest(slotIds: readonly string[]): WardrobeManifest {
  return {
    ...BASE_WARDROBE_MANIFEST,
    slots: slotIds.map((slotId, slotIndex) => ({
      id: slotId,
      label: `分组 ${slotId}`,
      userFacingGroup: `分组 ${slotId}`,
      drawOrderBand: [slotIndex * 100, slotIndex * 100 + 99],
    })),
  };
}

describe('createWardrobePanelOptions', () => {
  it('creates stable groups for every supported wardrobe panel slot declared by the manifest', () => {
    const panelOptions = createWardrobePanelOptions(createSlotManifest(PANEL_SUPPORTED_SLOT_IDS));

    expect(panelOptions.map((slotGroup) => slotGroup.slot)).toEqual(PANEL_SUPPORTED_SLOT_IDS);
    expect(panelOptions.map((slotGroup) => slotGroup.displayName)).toEqual(
      PANEL_SUPPORTED_SLOT_IDS.map((slotId) => `分组 ${slotId}`),
    );
    expect(panelOptions.every((slotGroup) => slotGroup.options.length === 0)).toBe(true);
  });

  it('keeps approved production-png mix-ready items enabled', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
        {
          id: 'approved-top',
          slot: 'top',
          label: '正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'front',
              role: 'front',
              drawOrder: 500,
              anchorSetId: 'top-template',
              fitMaskId: 'top-fit',
              imagePattern: PRODUCTION_LAYER_PATH_PREFIX + 'top/approved-top/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options).toEqual([
      {
        id: 'approved-top',
        itemId: 'approved-top',
        displayName: '正式上衣',
        slot: 'top',
        disabled: false,
        disabledReason: undefined,
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
        blockedReason: undefined,
      },
    ]);
  });

  it('hides approved production items without production layer parts', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
        {
          id: 'empty-approved-top',
          slot: 'top',
          label: '空素材上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [],
        },
        {
          id: 'unsafe-approved-top',
          slot: 'top',
          label: '非生产路径上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'front',
              role: 'front',
              drawOrder: 500,
              anchorSetId: 'top-template',
              fitMaskId: 'top-fit',
              imagePattern: '/live2d/study-companion/layers-imagegen/top/unsafe/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options).toEqual([]);
  });

  it('keeps blocked production-png items visible but disabled for audit status', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
        {
          id: 'approved-top',
          slot: 'top',
          label: '正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'front',
              role: 'front',
              drawOrder: 500,
              anchorSetId: 'top-template',
              fitMaskId: 'top-fit',
              imagePattern: PRODUCTION_LAYER_PATH_PREFIX + 'top/approved-top/q-companion-{pose}.png',
            },
          ],
        },
        {
          id: 'blocked-top',
          slot: 'top',
          label: '缺素材上衣',
          sourceMode: 'production-png',
          approvalStatus: 'blocked',
          approvedForMixAndMatch: false,
          blockedReason: 'missing-production-png',
          parts: [],
        },
      ],
    };

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options).toEqual([
      expect.objectContaining({
        id: 'approved-top',
        disabled: false,
        disabledReason: undefined,
      }),
      expect.objectContaining({
        id: 'blocked-top',
        disabled: true,
        disabledReason: 'blocked-source',
        approvalStatus: 'blocked',
        approvedForMixAndMatch: false,
        blockedReason: 'missing-production-png',
      }),
    ]);
  });

  it('hides schema version 1 imagegen items after manifest normalization', () => {
    const manifest = normalizeWardrobeManifestDocument({
      schemaVersion: 1,
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      masks: [{ id: 'body-front' }],
      items: [
        {
          id: 'legacy-imagegen-top',
          slot: 'top',
          label: '旧版草稿上衣',
          sourceMode: 'imagegen-layer',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-imagegen/top/legacy/q-companion-{pose}.png',
            },
          ],
        },
      ],
    });

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options).toEqual([]);
  });

  it('keeps production-png review states visible but disabled while hiding non-production sources', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
        {
          id: 'approved-top',
          slot: 'top',
          label: '正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'front',
              role: 'front',
              drawOrder: 500,
              anchorSetId: 'top-template',
              fitMaskId: 'top-fit',
              imagePattern: PRODUCTION_LAYER_PATH_PREFIX + 'top/approved-top/q-companion-{pose}.png',
            },
          ],
        },
        {
          id: 'reviewing-top',
          slot: 'top',
          label: '待审上衣',
          sourceMode: 'production-png',
          approvalStatus: 'reviewing',
          approvedForMixAndMatch: true,
          parts: [],
        },
        {
          id: 'cubism-top',
          slot: 'top',
          label: 'Cubism 源文件上衣',
          sourceMode: 'cubism-source',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [],
        },
        {
          id: 'preview-top',
          slot: 'top',
          label: '仅预览上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: false,
          parts: [],
        },
        {
          id: 'locked-top',
          slot: 'top',
          label: '套装限定上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: false,
          approvedForLockedOutfit: true,
          sourceMatchedSetId: 'cat-chef-v011-fullsplit',
          parts: [
            {
              id: 'front',
              role: 'front',
              drawOrder: 500,
              anchorSetId: 'top-template',
              fitMaskId: 'top-fit',
              imagePattern: PRODUCTION_LAYER_PATH_PREFIX + 'top/locked-top/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options).toEqual([
      expect.objectContaining({
        id: 'approved-top',
        disabled: false,
        disabledReason: undefined,
      }),
      expect.objectContaining({
        id: 'reviewing-top',
        disabled: true,
        disabledReason: 'reviewing-source',
      }),
      expect.objectContaining({
        id: 'preview-top',
        disabled: true,
        disabledReason: 'not-mix-ready',
      }),
      expect.objectContaining({
        id: 'locked-top',
        disabled: true,
        disabledReason: 'locked-outfit-only',
      }),
    ]);
  });

  it('returns empty groups for empty slots and ignores unknown slots predictably', () => {
    const emptyPanelOptions = createWardrobePanelOptions(BASE_WARDROBE_MANIFEST);
    const unknownSlotManifest: WardrobeManifest = {
      ...createSlotManifest(['cape']),
      items: [
        {
          id: 'cape-a',
          slot: 'cape',
          label: '披风',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [],
        },
      ],
    };

    expect(emptyPanelOptions).toEqual([]);
    expect(createWardrobePanelOptions(unknownSlotManifest)).toEqual([]);
  });

  it('keeps real manifest panel options backed by approved production PNG parts', () => {
    const realManifest = normalizeWardrobeManifestDocument(
      JSON.parse(readFileSync(REAL_WARDROBE_MANIFEST_PATH, 'utf8')),
    );
    const selectableItemIds = createWardrobePanelOptions(realManifest)
      .flatMap((slotGroup) => slotGroup.options)
      .filter((panelOption) => !panelOption.disabled)
      .map((panelOption) => panelOption.itemId);
    const realItemsById = new Map(realManifest.items.map((wardrobeItem) => [wardrobeItem.id, wardrobeItem]));

    for (const selectableItemId of selectableItemIds) {
      const wardrobeItem = realItemsById.get(selectableItemId);

      expect(wardrobeItem).toMatchObject({
        sourceMode: 'production-png',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
      });
      expect(wardrobeItem?.parts.length).toBeGreaterThan(0);
      expect(wardrobeItem?.parts.every((part) =>
        part.imagePattern?.startsWith(PRODUCTION_LAYER_PATH_PREFIX),
      )).toBe(true);
    }
  });

  it('hides real manifest items that are blocked by production readiness', () => {
    const realManifest = normalizeWardrobeManifestDocument(
      JSON.parse(readFileSync(REAL_WARDROBE_MANIFEST_PATH, 'utf8')),
    );
    const productionReadiness = JSON.parse(readFileSync(REAL_PRODUCTION_READINESS_PATH, 'utf8')) as {
      blockedItemIds?: string[];
    };
    const blockedItemIds = new Set(productionReadiness.blockedItemIds ?? []);
    const selectableItemIds = createWardrobePanelOptions(realManifest)
      .flatMap((slotGroup) => slotGroup.options)
      .filter((panelOption) => !panelOption.disabled)
      .map((panelOption) => panelOption.itemId);

    expect(selectableItemIds.filter((visibleItemId) => blockedItemIds.has(visibleItemId))).toEqual([]);
  });
});
