import { describe, expect, it } from 'vitest';

import { applyWardrobeSelectionChange } from '../compatibility';

describe('applyWardrobeSelectionChange', () => {
  it('clears replaced slots while preserving unrelated slots', () => {
    const currentSelection = { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' };

    const result = applyWardrobeSelectionChange({
      currentSelection,
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { replacesSlots: ['bottom'] },
      },
    });

    expect(result.selection).toEqual({ top: 'navy-dress', bottom: 'none', shoes: 'loafers' });
    expect(result.conflicts).toEqual([]);
    expect(result.removedSlotIds).toEqual(['bottom']);
  });

  it('does not clear the changed slot when replacesSlots includes it', () => {
    const currentSelection = { top: 'pink-sailor', bottom: 'pink-skirt' };

    const result = applyWardrobeSelectionChange({
      currentSelection,
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { replacesSlots: ['top', 'bottom'] },
      },
    });

    expect(result.selection).toEqual({ top: 'navy-dress', bottom: 'none' });
    expect(result.removedSlotIds).toEqual(['bottom']);
    expect(result.removedSlotIds).not.toContain('top');
  });

  it('reports missing required items', () => {
    const result = applyWardrobeSelectionChange({
      currentSelection: { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' },
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { requires: ['matching-bow'] },
      },
    });

    expect(result.conflicts).toEqual([
      {
        code: 'missing-required-item',
        itemId: 'navy-dress',
        relatedItemId: 'matching-bow',
      },
    ]);
  });

  it('reports selected conflicting items', () => {
    const result = applyWardrobeSelectionChange({
      currentSelection: { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' },
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { conflicts: ['pink-skirt'] },
      },
    });

    expect(result.conflicts).toEqual([
      {
        code: 'conflicting-item-selected',
        itemId: 'navy-dress',
        relatedItemId: 'pink-skirt',
      },
    ]);
  });

  it('reports both missing requirements and selected conflicts for the changed item', () => {
    const result = applyWardrobeSelectionChange({
      currentSelection: { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers', necklace: 'none' },
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': {
          requires: ['matching-bow'],
          conflicts: ['pink-skirt'],
        },
      },
    });

    expect(result.conflicts).toEqual([
      {
        code: 'missing-required-item',
        itemId: 'navy-dress',
        relatedItemId: 'matching-bow',
      },
      {
        code: 'conflicting-item-selected',
        itemId: 'navy-dress',
        relatedItemId: 'pink-skirt',
      },
    ]);
  });

  it('treats none as an empty slot instead of a selected item', () => {
    const result = applyWardrobeSelectionChange({
      currentSelection: { top: 'pink-sailor', bottom: 'none', shoes: 'loafers' },
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': {
          requires: ['none'],
          conflicts: ['none'],
        },
      },
    });

    expect(result.conflicts).toEqual([
      {
        code: 'missing-required-item',
        itemId: 'navy-dress',
        relatedItemId: 'none',
      },
    ]);
  });

  it('handles empty selections and unknown item rules without conflicts', () => {
    const result = applyWardrobeSelectionChange({
      currentSelection: {},
      changedSlot: 'accessoryFront',
      changedItemId: 'unknown-bag',
      itemRules: {},
    });

    expect(result.selection).toEqual({ accessoryFront: 'unknown-bag' });
    expect(result.conflicts).toEqual([]);
    expect(result.removedSlotIds).toEqual([]);
  });

  it('does not mutate the current selection when replacing slots', () => {
    const currentSelection = { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' };
    const originalSelection = { ...currentSelection };

    const result = applyWardrobeSelectionChange({
      currentSelection,
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { replacesSlots: ['bottom'] },
      },
    });

    expect(result.selection).toEqual({ top: 'navy-dress', bottom: 'none', shoes: 'loafers' });
    expect(currentSelection).toEqual(originalSelection);
  });

  it('returns a new selection without mutating the current selection when there are no conflicts', () => {
    const currentSelection = { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' };
    const originalSelection = { ...currentSelection };

    const result = applyWardrobeSelectionChange({
      currentSelection,
      changedSlot: 'shoes',
      changedItemId: 'boots',
      itemRules: {
        boots: {},
      },
    });

    expect(result.selection).toEqual({ top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'boots' });
    expect(result.selection).not.toBe(currentSelection);
    expect(result.conflicts).toEqual([]);
    expect(result.removedSlotIds).toEqual([]);
    expect(currentSelection).toEqual(originalSelection);
  });
});
