export type CompanionPose = 'idle' | 'correct' | 'cheer' | 'thinking';

export type WardrobeSourceMode = 'draft' | 'imagegen-layer' | 'production-png' | 'cubism-source';

export type WardrobeApprovalStatus = 'draft' | 'reviewing' | 'approved' | 'rejected' | 'blocked';

export type WardrobeCanvasDefinition = {
  width: number;
  height: number;
};

export type WardrobeSlotDefinition = {
  id: string;
  label: string;
  userFacingGroup: string;
  drawOrderBand: readonly [number, number];
};

export type WardrobePartDefinition = {
  id: string;
  role: string;
  drawOrder: number;
  anchorSetId?: string;
  fitMaskId?: string;
  forbiddenMaskIds?: readonly string[];
  seamIds?: readonly string[];
  bbox?: readonly [number, number, number, number];
  opaqueBBox?: readonly [number, number, number, number];
  alphaCoverage?: number;
  imagePattern?: string;
  contentHash?: string;
  poseContentHashes?: Partial<Record<CompanionPose, string>>;
  cubismPartName?: string;
};

export type WardrobeItemDefinition = {
  id: string;
  slot: string;
  label: string;
  sourceMode: WardrobeSourceMode;
  approvalStatus: WardrobeApprovalStatus;
  approvedForMixAndMatch: boolean;
  approvedForLockedOutfit?: boolean;
  sourceMatchedSetId?: string;
  baseImagePattern?: string;
  blockedReason?: string;
  requires?: readonly string[];
  conflicts?: readonly string[];
  replacesSlots?: readonly string[];
  parts: readonly WardrobePartDefinition[];
};

export type WardrobeManifest = {
  schemaVersion: 2;
  templateId: string;
  templateVersion?: string;
  baseArtVersion?: string;
  styleGuideVersion?: string;
  canvas: WardrobeCanvasDefinition;
  poses: readonly CompanionPose[];
  slots: readonly WardrobeSlotDefinition[];
  drawOrderBands: Record<string, readonly [number, number]>;
  anchorSets: Record<string, unknown>;
  masks: readonly unknown[];
  seams: readonly unknown[];
  items: readonly WardrobeItemDefinition[];
  presets: readonly unknown[];
  compatibilityRules: readonly unknown[];
  unlockRules: readonly unknown[];
  cubismMappings: readonly unknown[];
};
