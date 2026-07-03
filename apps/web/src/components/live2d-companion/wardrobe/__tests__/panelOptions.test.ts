import { describe, expect, it } from 'vitest';

import { normalizeWardrobeManifestDocument } from '../manifest';
import { createWardrobePanelOptions } from '../panelOptions';
import type { WardrobeManifest } from '../types';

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
          parts: [],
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

  it('disables blocked production-png items and keeps blockedReason for tooltips', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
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

    expect(topGroup?.options[0]).toMatchObject({
      id: 'blocked-top',
      itemId: 'blocked-top',
      displayName: '缺素材上衣',
      disabled: true,
      disabledReason: 'blocked-source',
      blockedReason: 'missing-production-png',
    });
  });

  it('keeps schema version 1 imagegen items disabled after manifest normalization', () => {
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

    expect(topGroup?.options[0]).toMatchObject({
      id: 'legacy-imagegen-top',
      itemId: 'legacy-imagegen-top',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
      disabled: true,
      disabledReason: 'draft-source',
    });
  });

  it('uses stable disabled reasons for reviewing, non-production, and not-mix-ready items', () => {
    const manifest: WardrobeManifest = {
      ...createSlotManifest(['top']),
      items: [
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
      ],
    };

    const [topGroup] = createWardrobePanelOptions(manifest);

    expect(topGroup?.options.map((option) => [option.id, option.disabled, option.disabledReason])).toEqual([
      ['reviewing-top', true, 'reviewing-source'],
      ['cubism-top', true, 'not-production-png'],
      ['preview-top', true, 'not-mix-ready'],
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
});
