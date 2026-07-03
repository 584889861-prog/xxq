export type WardrobeSelectionCompatibilityConflict = {
  code: 'missing-required-item' | 'conflicting-item-selected';
  itemId: string;
  relatedItemId: string;
};

export type WardrobeSelectionCompatibilityRule = {
  replacesSlots?: readonly string[];
  conflicts?: readonly string[];
  requires?: readonly string[];
};

export type ApplyWardrobeSelectionChangeParams = {
  currentSelection: Readonly<Record<string, string>>;
  changedSlot: string;
  changedItemId: string;
  itemRules: Readonly<Record<string, WardrobeSelectionCompatibilityRule>>;
};

export type ApplyWardrobeSelectionChangeResult = {
  selection: Record<string, string>;
  conflicts: WardrobeSelectionCompatibilityConflict[];
  removedSlotIds: string[];
};

const WARDROBE_EMPTY_ITEM_ID = 'none';

export function applyWardrobeSelectionChange({
  currentSelection,
  changedSlot,
  changedItemId,
  itemRules,
}: ApplyWardrobeSelectionChangeParams): ApplyWardrobeSelectionChangeResult {
  const changedItemRules = itemRules[changedItemId] ?? {};
  const nextSelection = { ...currentSelection, [changedSlot]: changedItemId };
  const removedSlotIds = applyReplacedSlots({
    selection: nextSelection,
    changedSlot,
    replacesSlots: changedItemRules.replacesSlots ?? [],
  });
  const selectedItemIds = createSelectedWardrobeItemIdSet(nextSelection);

  return {
    selection: nextSelection,
    conflicts: [
      ...createMissingRequiredItemConflicts({
        itemId: changedItemId,
        requiredItemIds: changedItemRules.requires ?? [],
        selectedItemIds,
      }),
      ...createConflictingItemSelectedConflicts({
        itemId: changedItemId,
        conflictingItemIds: changedItemRules.conflicts ?? [],
        selectedItemIds,
      }),
    ],
    removedSlotIds,
  };
}

function applyReplacedSlots({
  selection,
  changedSlot,
  replacesSlots,
}: {
  selection: Record<string, string>;
  changedSlot: string;
  replacesSlots: readonly string[];
}): string[] {
  const removedSlotIds: string[] = [];
  const visitedSlotIds = new Set<string>();

  for (const replacedSlotId of replacesSlots) {
    if (replacedSlotId === changedSlot || visitedSlotIds.has(replacedSlotId)) {
      continue;
    }

    visitedSlotIds.add(replacedSlotId);

    if (selection[replacedSlotId] !== undefined && selection[replacedSlotId] !== WARDROBE_EMPTY_ITEM_ID) {
      removedSlotIds.push(replacedSlotId);
    }

    selection[replacedSlotId] = WARDROBE_EMPTY_ITEM_ID;
  }

  return removedSlotIds;
}

function createSelectedWardrobeItemIdSet(selection: Readonly<Record<string, string>>): ReadonlySet<string> {
  return new Set(
    Object.values(selection).filter((selectedItemId) => selectedItemId !== WARDROBE_EMPTY_ITEM_ID),
  );
}

function createMissingRequiredItemConflicts({
  itemId,
  requiredItemIds,
  selectedItemIds,
}: {
  itemId: string;
  requiredItemIds: readonly string[];
  selectedItemIds: ReadonlySet<string>;
}): WardrobeSelectionCompatibilityConflict[] {
  return requiredItemIds
    .filter((requiredItemId) => !selectedItemIds.has(requiredItemId))
    .map((requiredItemId) => ({
      code: 'missing-required-item',
      itemId,
      relatedItemId: requiredItemId,
    }));
}

function createConflictingItemSelectedConflicts({
  itemId,
  conflictingItemIds,
  selectedItemIds,
}: {
  itemId: string;
  conflictingItemIds: readonly string[];
  selectedItemIds: ReadonlySet<string>;
}): WardrobeSelectionCompatibilityConflict[] {
  return conflictingItemIds
    .filter((conflictingItemId) => selectedItemIds.has(conflictingItemId))
    .map((conflictingItemId) => ({
      code: 'conflicting-item-selected',
      itemId,
      relatedItemId: conflictingItemId,
    }));
}
