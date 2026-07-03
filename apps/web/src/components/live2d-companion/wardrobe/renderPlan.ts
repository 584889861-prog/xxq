import { resolveWardrobeImagePath } from './manifest';
import type { CompanionPose, WardrobeManifest, WardrobePartDefinition } from './types';

const BASE_LAYER_ID = 'base';
const BASE_LAYER_DRAW_ORDER = 0;
const RENDERABLE_SOURCE_MODE = 'production-png';
const RENDERABLE_APPROVAL_STATUS = 'approved';
const PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';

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
  const selectedLayers = Object.entries(selection).flatMap(([selectedSlot, selectedItemId]) => {
    const selectedItem = manifest.items.find((wardrobeItem) =>
      wardrobeItem.slot === selectedSlot && wardrobeItem.id === selectedItemId,
    );

    if (
      !selectedItem
      || selectedItem.sourceMode !== RENDERABLE_SOURCE_MODE
      || selectedItem.approvalStatus !== RENDERABLE_APPROVAL_STATUS
      || selectedItem.approvedForMixAndMatch !== true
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
      createBaseLayer(pose, baseImagePath),
      ...selectedLayers.sort((leftLayer, rightLayer) => leftLayer.drawOrder - rightLayer.drawOrder),
    ],
  };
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
