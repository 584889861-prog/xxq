import { resolveWardrobeImagePath } from './manifest';
import type { CompanionPose, WardrobeItemDefinition, WardrobeManifest, WardrobePartDefinition } from './types';

const BASE_LAYER_ID = 'base';
const BASE_LAYER_DRAW_ORDER = 0;
const RENDERABLE_SOURCE_MODE = 'production-png';
const RENDERABLE_APPROVAL_STATUS = 'approved';
const PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';
const SOURCE_MATCHED_BASE_REQUIRED_SLOTS: readonly string[] = ['top', 'bottom', 'legwear', 'shoes'];

export type WardrobeSelection = Record<string, string>;

export type WardrobeRenderLayer = {
  key: string;
  itemId: string;
  partId: string;
  slot: string;
  role: string;
  drawOrder: number;
  imagePath: string;
};

export type WardrobeRenderPlan = {
  layers: readonly WardrobeRenderLayer[];
};

export function createWardrobeRenderPlan({
  manifest,
  pose,
  selection,
  baseImagePath,
}: {
  manifest: WardrobeManifest;
  pose: CompanionPose;
  selection: WardrobeSelection;
  baseImagePath: string;
}): WardrobeRenderPlan {
  const selectedRenderableItems = Object.entries(selection).flatMap(([selectedSlot, selectedItemId]) => {
    const selectedItem = findSelectedWardrobeItem({
      manifest,
      selectedItemId,
      selectedSlot,
    });

    return isRenderableWardrobeItem(selectedItem) ? [selectedItem] : [];
  });
  const sourceMatchedBaseImagePath = resolveSourceMatchedBaseImagePath({
    pose,
    selectedRenderableItems,
  });
  const sourceMatchedBaseImagePattern = resolveSourceMatchedBaseImagePattern(selectedRenderableItems);
  const selectedLayers = selectedRenderableItems.flatMap((selectedItem) => {
    if (
      selectedItem.baseImagePattern
      && selectedItem.baseImagePattern !== sourceMatchedBaseImagePattern
    ) {
      return [];
    }

    return selectedItem.parts.flatMap((selectedPart) =>
      createWardrobePartLayer({
        itemId: selectedItem.id,
        slot: selectedItem.slot,
        part: selectedPart,
        pose,
      }),
    );
  });

  return {
    layers: [
      createBaseLayer(pose, sourceMatchedBaseImagePath ?? baseImagePath),
      ...selectedLayers.sort((leftLayer, rightLayer) => leftLayer.drawOrder - rightLayer.drawOrder),
    ],
  };
}

function findSelectedWardrobeItem({
  manifest,
  selectedItemId,
  selectedSlot,
}: {
  manifest: WardrobeManifest;
  selectedItemId: string;
  selectedSlot: string;
}): WardrobeItemDefinition | undefined {
  return manifest.items.find((wardrobeItem) =>
    wardrobeItem.slot === selectedSlot && wardrobeItem.id === selectedItemId,
  );
}

function isRenderableWardrobeItem(
  selectedItem: WardrobeItemDefinition | undefined,
): selectedItem is WardrobeItemDefinition {
  return Boolean(
    selectedItem
    && selectedItem.sourceMode === RENDERABLE_SOURCE_MODE
    && selectedItem.approvalStatus === RENDERABLE_APPROVAL_STATUS
    && selectedItem.approvedForMixAndMatch === true
    && hasOnlyProductionLayerParts(selectedItem.parts),
  );
}

function resolveSourceMatchedBaseImagePath({
  pose,
  selectedRenderableItems,
}: {
  pose: CompanionPose;
  selectedRenderableItems: readonly WardrobeItemDefinition[];
}): string | undefined {
  const sourceMatchedBaseImagePattern = resolveSourceMatchedBaseImagePattern(selectedRenderableItems);

  return sourceMatchedBaseImagePattern ? resolveWardrobeImagePath(sourceMatchedBaseImagePattern, pose) : undefined;
}

function resolveSourceMatchedBaseImagePattern(
  selectedRenderableItems: readonly WardrobeItemDefinition[],
): string | undefined {
  const selectedItemsWithSourceMatchedBase = selectedRenderableItems.filter((selectedItem) =>
    selectedItem.baseImagePattern,
  );

  if (selectedItemsWithSourceMatchedBase.length === 0) {
    return undefined;
  }

  const requiredBaseItems = SOURCE_MATCHED_BASE_REQUIRED_SLOTS.map((requiredSlot) =>
    selectedRenderableItems.find((selectedItem) => selectedItem.slot === requiredSlot),
  );

  if (requiredBaseItems.some((requiredBaseItem) => !requiredBaseItem?.baseImagePattern)) {
    return undefined;
  }

  const sharedBaseImagePattern = requiredBaseItems[0]?.baseImagePattern;
  if (
    !sharedBaseImagePattern
    || requiredBaseItems.some((requiredBaseItem) =>
      requiredBaseItem?.baseImagePattern !== sharedBaseImagePattern,
    )
  ) {
    return undefined;
  }

  return sharedBaseImagePattern;
}

function createBaseLayer(pose: CompanionPose, baseImagePath: string): WardrobeRenderLayer {
  return {
    key: `${BASE_LAYER_ID}:${pose}`,
    itemId: BASE_LAYER_ID,
    partId: BASE_LAYER_ID,
    slot: BASE_LAYER_ID,
    role: BASE_LAYER_ID,
    drawOrder: BASE_LAYER_DRAW_ORDER,
    imagePath: baseImagePath,
  };
}

function createWardrobePartLayer({
  itemId,
  slot,
  part,
  pose,
}: {
  itemId: string;
  slot: string;
  part: WardrobePartDefinition;
  pose: CompanionPose;
}): WardrobeRenderLayer[] {
  if (!part.imagePattern) {
    return [];
  }

  if (!part.imagePattern.startsWith(PRODUCTION_LAYER_PATH_PREFIX)) {
    return [];
  }

  return [{
    key: `${itemId}:${part.id}:${pose}`,
    itemId,
    partId: part.id,
    slot,
    role: part.role,
    drawOrder: part.drawOrder,
    imagePath: resolveWardrobeImagePath(part.imagePattern, pose),
  }];
}

function hasOnlyProductionLayerParts(parts: readonly WardrobePartDefinition[]): boolean {
  return (
    parts.length > 0 &&
    parts.every((part) => part.imagePattern?.startsWith(PRODUCTION_LAYER_PATH_PREFIX) === true)
  );
}
