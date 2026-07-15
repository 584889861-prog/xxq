import type {
  WardrobeApprovalStatus,
  WardrobeItemDefinition,
  WardrobeManifest,
  WardrobeSourceMode,
} from './types';

const PRODUCTION_PNG_SOURCE_MODE: WardrobeSourceMode = 'production-png';
const APPROVED_APPROVAL_STATUS: WardrobeApprovalStatus = 'approved';
const DRAFT_APPROVAL_STATUS: WardrobeApprovalStatus = 'draft';
const REVIEWING_APPROVAL_STATUS: WardrobeApprovalStatus = 'reviewing';
const REJECTED_APPROVAL_STATUS: WardrobeApprovalStatus = 'rejected';
const BLOCKED_APPROVAL_STATUS: WardrobeApprovalStatus = 'blocked';
const PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';

export const WARDROBE_PANEL_SUPPORTED_SLOT_IDS = [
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

const WARDROBE_PANEL_SUPPORTED_SLOT_ID_SET: ReadonlySet<string> = new Set(WARDROBE_PANEL_SUPPORTED_SLOT_IDS);

export type WardrobePanelSlotId = (typeof WARDROBE_PANEL_SUPPORTED_SLOT_IDS)[number];

export type WardrobePanelDisabledReason =
  | 'draft-source'
  | 'reviewing-source'
  | 'blocked-source'
  | 'rejected-source'
  | 'not-production-png'
  | 'locked-outfit-only'
  | 'not-mix-ready';

export type WardrobePanelOption = {
  id: string;
  itemId: string;
  displayName: string;
  slot: WardrobePanelSlotId;
  disabled: boolean;
  disabledReason?: WardrobePanelDisabledReason;
  sourceMode: WardrobeSourceMode;
  approvalStatus: WardrobeApprovalStatus;
  approvedForMixAndMatch: boolean;
  blockedReason?: string;
};

export type WardrobePanelSlotOptionGroup = {
  slot: WardrobePanelSlotId;
  slotId: WardrobePanelSlotId;
  displayName: string;
  options: readonly WardrobePanelOption[];
};

export function createWardrobePanelOptions(manifest: WardrobeManifest): WardrobePanelSlotOptionGroup[] {
  const wardrobeItemsBySlot = groupWardrobeItemsBySlot(manifest.items);
  const seenSlotIds = new Set<WardrobePanelSlotId>();
  const panelOptionGroups: WardrobePanelSlotOptionGroup[] = [];

  for (const wardrobeSlot of manifest.slots) {
    if (!isSupportedWardrobePanelSlotId(wardrobeSlot.id) || seenSlotIds.has(wardrobeSlot.id)) {
      continue;
    }

    seenSlotIds.add(wardrobeSlot.id);
    panelOptionGroups.push({
      slot: wardrobeSlot.id,
      slotId: wardrobeSlot.id,
      displayName: wardrobeSlot.label,
      options: (wardrobeItemsBySlot.get(wardrobeSlot.id) ?? [])
        .filter(isWardrobeItemAuditableInPanel)
        .map(createWardrobePanelOption),
    });
  }

  return panelOptionGroups;
}

function groupWardrobeItemsBySlot(
  wardrobeItems: readonly WardrobeItemDefinition[],
): Map<WardrobePanelSlotId, WardrobeItemDefinition[]> {
  const wardrobeItemsBySlot = new Map<WardrobePanelSlotId, WardrobeItemDefinition[]>();

  for (const wardrobeItem of wardrobeItems) {
    if (!isSupportedWardrobePanelSlotId(wardrobeItem.slot)) {
      continue;
    }

    const slotItems = wardrobeItemsBySlot.get(wardrobeItem.slot);
    if (slotItems) {
      slotItems.push(wardrobeItem);
    } else {
      wardrobeItemsBySlot.set(wardrobeItem.slot, [wardrobeItem]);
    }
  }

  return wardrobeItemsBySlot;
}

function createWardrobePanelOption(wardrobeItem: WardrobeItemDefinition): WardrobePanelOption {
  const isSelectable = isWardrobeItemSelectableInPanel(wardrobeItem);

  return {
    id: wardrobeItem.id,
    itemId: wardrobeItem.id,
    displayName: wardrobeItem.label,
    slot: wardrobeItem.slot as WardrobePanelSlotId,
    disabled: !isSelectable,
    disabledReason: isSelectable ? undefined : createWardrobePanelDisabledReason(wardrobeItem),
    sourceMode: wardrobeItem.sourceMode,
    approvalStatus: wardrobeItem.approvalStatus,
    approvedForMixAndMatch: wardrobeItem.approvedForMixAndMatch,
    blockedReason: wardrobeItem.blockedReason,
  };
}

function isWardrobeItemAuditableInPanel(wardrobeItem: WardrobeItemDefinition): boolean {
  if (wardrobeItem.sourceMode !== PRODUCTION_PNG_SOURCE_MODE) {
    return false;
  }

  return (
    isWardrobeItemSelectableInPanel(wardrobeItem)
    || wardrobeItem.approvalStatus !== APPROVED_APPROVAL_STATUS
    || wardrobeItem.approvedForMixAndMatch !== true
  );
}

function isWardrobeItemSelectableInPanel(wardrobeItem: WardrobeItemDefinition): boolean {
  return (
    wardrobeItem.approvalStatus === APPROVED_APPROVAL_STATUS &&
    wardrobeItem.sourceMode === PRODUCTION_PNG_SOURCE_MODE &&
    wardrobeItem.approvedForMixAndMatch === true &&
    hasOnlyProductionLayerParts(wardrobeItem)
  );
}

function createWardrobePanelDisabledReason(
  wardrobeItem: WardrobeItemDefinition,
): WardrobePanelDisabledReason {
  if (wardrobeItem.sourceMode !== PRODUCTION_PNG_SOURCE_MODE) {
    return 'not-production-png';
  }

  if (wardrobeItem.approvalStatus === DRAFT_APPROVAL_STATUS) {
    return 'draft-source';
  }

  if (wardrobeItem.approvalStatus === REVIEWING_APPROVAL_STATUS) {
    return 'reviewing-source';
  }

  if (wardrobeItem.approvalStatus === REJECTED_APPROVAL_STATUS) {
    return 'rejected-source';
  }

  if (wardrobeItem.approvalStatus === BLOCKED_APPROVAL_STATUS) {
    return 'blocked-source';
  }

  if (wardrobeItem.approvedForMixAndMatch !== true) {
    if (wardrobeItem.approvedForLockedOutfit === true) {
      return 'locked-outfit-only';
    }

    return 'not-mix-ready';
  }

  return 'not-production-png';
}

function hasOnlyProductionLayerParts(wardrobeItem: WardrobeItemDefinition): boolean {
  return (
    wardrobeItem.parts.length > 0 &&
    wardrobeItem.parts.every((part) => part.imagePattern?.startsWith(PRODUCTION_LAYER_PATH_PREFIX) === true)
  );
}

function isSupportedWardrobePanelSlotId(slotId: string): slotId is WardrobePanelSlotId {
  return WARDROBE_PANEL_SUPPORTED_SLOT_ID_SET.has(slotId);
}
