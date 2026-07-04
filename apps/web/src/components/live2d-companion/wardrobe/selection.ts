export type WardrobeSelectionMap = Record<string, string>;

export type WardrobeSelectionPanelOption = {
  id: string;
  approvalStatus?: string;
  status?: string;
  approvedForMixAndMatch?: boolean;
  disabledReason?: string;
};

export type WardrobeSelectionPanelSlot = {
  id: string;
  options: readonly WardrobeSelectionPanelOption[];
};

export type CreateWardrobeSelectionChangeParams<TSelection extends WardrobeSelectionMap> = {
  currentSelection: TSelection;
  slotId: string;
  optionId: string;
  panelSlots: readonly WardrobeSelectionPanelSlot[];
};

export type NormalizeWardrobeSelectionParams<TSelection extends WardrobeSelectionMap> = {
  value: unknown;
  panelSlots: readonly WardrobeSelectionPanelSlot[];
  fallbackSelection: TSelection;
};

const APPROVED_WARDROBE_STATUS = 'approved';

export function createNextWardrobeSelectionFromPanelSlots<TSelection extends WardrobeSelectionMap>({
  currentSelection,
  slotId,
  optionId,
  panelSlots,
}: CreateWardrobeSelectionChangeParams<TSelection>): TSelection {
  if (!hasSelectableWardrobePanelOption(panelSlots, slotId, optionId)) {
    return currentSelection;
  }

  return {
    ...currentSelection,
    [slotId]: optionId,
  };
}

export function normalizeWardrobeSelectionFromPanelSlots<TSelection extends WardrobeSelectionMap>({
  value,
  panelSlots,
  fallbackSelection,
}: NormalizeWardrobeSelectionParams<TSelection>): TSelection {
  if (!isRecordLike(value)) {
    return { ...fallbackSelection };
  }

  const normalizedSelection: WardrobeSelectionMap = { ...fallbackSelection };
  for (const panelSlot of panelSlots) {
    const selectedOptionId = value[panelSlot.id];
    if (
      typeof selectedOptionId === 'string' &&
      hasSelectableWardrobePanelOption(panelSlots, panelSlot.id, selectedOptionId)
    ) {
      normalizedSelection[panelSlot.id] = selectedOptionId;
    }
  }

  return normalizedSelection as TSelection;
}

export function hasSelectableWardrobePanelOption(
  panelSlots: readonly WardrobeSelectionPanelSlot[],
  slotId: string,
  optionId: string,
): boolean {
  const panelSlot = panelSlots.find((candidateSlot) => candidateSlot.id === slotId);
  const panelOption = panelSlot?.options.find((candidateOption) => candidateOption.id === optionId);
  return Boolean(panelOption && isSelectableWardrobePanelOption(panelOption));
}

function isSelectableWardrobePanelOption(panelOption: WardrobeSelectionPanelOption): boolean {
  return (
    panelOption.approvedForMixAndMatch === true &&
    resolveWardrobePanelOptionStatus(panelOption) === APPROVED_WARDROBE_STATUS
  );
}

function resolveWardrobePanelOptionStatus(panelOption: WardrobeSelectionPanelOption): string {
  return panelOption.disabledReason ?? panelOption.approvalStatus ?? panelOption.status ?? APPROVED_WARDROBE_STATUS;
}

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object');
}
