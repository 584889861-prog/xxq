import type {
  WardrobeApprovalStatus,
  WardrobeItemDefinition,
  WardrobeManifest,
  WardrobeSourceMode,
} from './types';

const PRODUCTION_PNG_SOURCE_MODE: WardrobeSourceMode = 'production-png';
const APPROVED_APPROVAL_STATUS: WardrobeApprovalStatus = 'approved';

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

const DRAFT_SOURCE_DISABLED_REASON = 'draft-source';
const REVIEWING_SOURCE_DISABLED_REASON = 'reviewing-source';
const BLOCKED_SOURCE_DISABLED_REASON = 'blocked-source';
const REJECTED_SOURCE_DISABLED_REASON = 'rejected-source';
const NOT_PRODUCTION_PNG_DISABLED_REASON = 'not-production-png';
const NOT_MIX_READY_DISABLED_REASON = 'not-mix-ready';

export type WardrobePanelSlotId = (typeof WARDROBE_PANEL_SUPPORTED_SLOT_IDS)[number];

export type WardrobePanelDisabledReason =
  | typeof DRAFT_SOURCE_DISABLED_REASON
  | typeof REVIEWING_SOURCE_DISABLED_REASON
  | typeof BLOCKED_SOURCE_DISABLED_REASON
  | typeof REJECTED_SOURCE_DISABLED_REASON
  | typeof NOT_PRODUCTION_PNG_DISABLED_REASON
  | typeof NOT_MIX_READY_DISABLED_REASON;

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

const WARDROBE_PANEL_DISABLED_REASON_BY_APPROVAL_STATUS: Partial<
Record<WardrobeApprovalStatus, WardrobePanelDisabledReason>
> = {
  blocked: BLOCKED_SOURCE_DISABLED_REASON,
  draft: DRAFT_SOURCE_DISABLED_REASON,
  rejected: REJECTED_SOURCE_DISABLED_REASON,
  reviewing: REVIEWING_SOURCE_DISABLED_REASON,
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
      options: (wardrobeItemsBySlot.get(wardrobeSlot.id) ?? []).map(createWardrobePanelOption),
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
  const disabledReason = resolveWardrobePanelDisabledReason(wardrobeItem);

  return {
    id: wardrobeItem.id,
    itemId: wardrobeItem.id,
    displayName: wardrobeItem.label,
    slot: wardrobeItem.slot as WardrobePanelSlotId,
    disabled: disabledReason !== undefined,
    disabledReason,
    sourceMode: wardrobeItem.sourceMode,
    approvalStatus: wardrobeItem.approvalStatus,
    approvedForMixAndMatch: wardrobeItem.approvedForMixAndMatch,
    blockedReason: wardrobeItem.blockedReason,
  };
}

function resolveWardrobePanelDisabledReason(
  wardrobeItem: WardrobeItemDefinition,
): WardrobePanelDisabledReason | undefined {
  if (wardrobeItem.approvalStatus !== APPROVED_APPROVAL_STATUS) {
    return WARDROBE_PANEL_DISABLED_REASON_BY_APPROVAL_STATUS[wardrobeItem.approvalStatus];
  }

  if (wardrobeItem.sourceMode !== PRODUCTION_PNG_SOURCE_MODE) {
    return NOT_PRODUCTION_PNG_DISABLED_REASON;
  }

  if (wardrobeItem.approvedForMixAndMatch !== true) {
    return NOT_MIX_READY_DISABLED_REASON;
  }

  return undefined;
}

function isSupportedWardrobePanelSlotId(slotId: string): slotId is WardrobePanelSlotId {
  return WARDROBE_PANEL_SUPPORTED_SLOT_ID_SET.has(slotId);
}
