import { describe, expect, it } from 'vitest';

import {
  createNextWardrobeSelectionFromPanelSlots,
  normalizeWardrobeSelectionFromPanelSlots,
} from '../selection';

const fallbackSelection = {
  top: 'pink-sailor',
  bottom: 'pink-skirt',
  shoes: 'pink-sneakers',
};

const panelSlots = [
  {
    id: 'top',
    label: '上衣',
    options: [
      {
        id: 'pink-sailor',
        label: '粉白水手',
        slot: 'top',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
      },
      {
        id: 'source-extracted-top',
        label: '源图抠出上衣',
        slot: 'top',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
      },
      {
        id: 'reviewing-source-top',
        label: '审核中上衣',
        slot: 'top',
        approvalStatus: 'reviewing',
        approvedForMixAndMatch: true,
      },
      {
        id: 'not-mix-ready-top',
        label: '未验收上衣',
        slot: 'top',
        approvalStatus: 'approved',
        approvedForMixAndMatch: false,
        disabledReason: 'not-mix-ready',
      },
    ],
  },
  {
    id: 'bottom',
    label: '下装',
    options: [
      {
        id: 'pink-skirt',
        label: '粉色短裙',
        slot: 'bottom',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
      },
      {
        id: 'source-extracted-bottom',
        label: '源图抠出下装',
        slot: 'bottom',
        approvalStatus: 'approved',
        approvedForMixAndMatch: true,
      },
    ],
  },
] as const;

describe('wardrobe selection helpers', () => {
  it('selects approved manifest panel options even when they are not legacy hardcoded ids', () => {
    const nextSelection = createNextWardrobeSelectionFromPanelSlots({
      currentSelection: fallbackSelection,
      slotId: 'top',
      optionId: 'source-extracted-top',
      panelSlots,
    });

    expect(nextSelection).toEqual({
      ...fallbackSelection,
      top: 'source-extracted-top',
    });
  });

  it('keeps the current selection for unavailable or unknown panel options', () => {
    expect(createNextWardrobeSelectionFromPanelSlots({
      currentSelection: fallbackSelection,
      slotId: 'top',
      optionId: 'reviewing-source-top',
      panelSlots,
    })).toBe(fallbackSelection);
    expect(createNextWardrobeSelectionFromPanelSlots({
      currentSelection: fallbackSelection,
      slotId: 'top',
      optionId: 'not-mix-ready-top',
      panelSlots,
    })).toBe(fallbackSelection);
    expect(createNextWardrobeSelectionFromPanelSlots({
      currentSelection: fallbackSelection,
      slotId: 'top',
      optionId: 'missing-top',
      panelSlots,
    })).toBe(fallbackSelection);
  });

  it('normalizes stored selections with manifest panel options instead of dropping new approved assets', () => {
    expect(normalizeWardrobeSelectionFromPanelSlots({
      value: {
        top: 'source-extracted-top',
        bottom: 'missing-bottom',
        shoes: 'not-a-string',
      },
      panelSlots,
      fallbackSelection,
    })).toEqual({
      ...fallbackSelection,
      top: 'source-extracted-top',
    });
  });
});
