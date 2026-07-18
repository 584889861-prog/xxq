import type { CompanionPose, WardrobeItemDefinition, WardrobeManifest } from './types';

const LEGACY_WARDROBE_MANIFEST_SCHEMA_VERSION = 1;
const WARDROBE_MANIFEST_SCHEMA_VERSION = 2;
const WARDROBE_CANVAS_SIZE_PX = 1024;
const WARDROBE_ASSET_PATH_PREFIX = '/live2d/study-companion/';
const WARDROBE_POSE_TOKEN = '{pose}';
const REQUIRED_WARDROBE_POSES: readonly CompanionPose[] = ['idle', 'correct', 'cheer', 'thinking'];
const DRAFT_WARDROBE_SOURCE_MODE = 'draft';
const APPROVED_WARDROBE_SOURCE_MODE = 'production-png';
const BLOCKED_WARDROBE_STATUS = 'blocked';
const DRAFT_WARDROBE_STATUS = 'draft';
const APPROVED_WARDROBE_STATUS = 'approved';
const MISSING_PRODUCTION_PNG_REASON = 'missing-production-png';
const PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';
const REMOTE_ASSET_URL_PATTERN = /^[a-z][a-z\d+.-]*:\/\//iu;
const PROTOCOL_RELATIVE_ASSET_PATH_PREFIX = '//';
const TRAVERSAL_PATH_SEGMENT = '..';
const FORBIDDEN_ASSET_PATH_CHAR_PATTERN = /[:\s?#]/u;
const WARDROBE_SOURCE_MODES = new Set(['draft', 'imagegen-layer', 'production-png', 'cubism-source']);
const WARDROBE_APPROVAL_STATUSES = new Set(['draft', 'reviewing', 'approved', 'rejected', 'blocked']);
const REQUIRED_WARDROBE_ARRAY_PROPERTIES = [
  'slots',
  'masks',
  'seams',
  'items',
  'presets',
  'compatibilityRules',
  'unlockRules',
  'cubismMappings',
] as const;
const REQUIRED_WARDROBE_RECORD_PROPERTIES = ['drawOrderBands', 'anchorSets'] as const;
const LEGACY_DRAFT_SLOT_DRAW_ORDER_BAND = [1, 999] as const;
const LEGACY_SLOT_LABELS: Record<string, string> = {
  accessory: '配饰',
  bottom: '下装',
  hairAccessory: '发饰',
  headwear: '头饰',
  jewelry: '首饰',
  legwear: '袜子',
  necklace: '项链',
  shoes: '鞋',
  top: '上衣',
};

export function normalizeWardrobeManifestDocument(value: unknown): WardrobeManifest {
  if (isLegacyWardrobeManifestDocument(value)) {
    return normalizeWardrobeManifest(convertLegacyWardrobeManifestToDraftDocument(value));
  }

  return normalizeWardrobeManifest(value);
}

export function normalizeWardrobeManifest(value: unknown): WardrobeManifest {
  if (!isObjectRecord(value)) {
    throw new Error('wardrobe manifest must be an object');
  }

  if (value.schemaVersion !== WARDROBE_MANIFEST_SCHEMA_VERSION) {
    throw new Error('wardrobe manifest schemaVersion must be 2');
  }

  if (!isObjectRecord(value.canvas)) {
    throw new Error('wardrobe manifest canvas must be 1024x1024');
  }

  if (
    value.canvas.width !== WARDROBE_CANVAS_SIZE_PX
    || value.canvas.height !== WARDROBE_CANVAS_SIZE_PX
  ) {
    throw new Error('wardrobe manifest canvas must be 1024x1024');
  }

  if (!Array.isArray(value.poses)) {
    throw new Error('wardrobe manifest poses must be an array');
  }

  for (const requiredWardrobePose of REQUIRED_WARDROBE_POSES) {
    if (!value.poses.includes(requiredWardrobePose)) {
      throw new Error(`wardrobe manifest missing pose: ${requiredWardrobePose}`);
    }
  }

  if (value.poses.length !== REQUIRED_WARDROBE_POSES.length) {
    throw new Error('wardrobe manifest poses must include exactly four required poses');
  }

  for (const requiredWardrobeArrayProperty of REQUIRED_WARDROBE_ARRAY_PROPERTIES) {
    if (!Array.isArray(value[requiredWardrobeArrayProperty])) {
      throw new Error(`wardrobe manifest ${requiredWardrobeArrayProperty} must be an array`);
    }
  }

  for (const requiredWardrobeRecordProperty of REQUIRED_WARDROBE_RECORD_PROPERTIES) {
    if (!isObjectRecord(value[requiredWardrobeRecordProperty])) {
      throw new Error(`wardrobe manifest ${requiredWardrobeRecordProperty} must be an object`);
    }
  }

  validateWardrobeDrawOrderBands(value.drawOrderBands);
  validateWardrobeSlots(value.slots);
  validateWardrobeItems(value.items);

  return value as WardrobeManifest;
}

export function filterApprovedWardrobeItems(manifest: WardrobeManifest): WardrobeItemDefinition[] {
  return manifest.items.filter((wardrobeItem) =>
    wardrobeItem.sourceMode === APPROVED_WARDROBE_SOURCE_MODE
    && wardrobeItem.approvalStatus === APPROVED_WARDROBE_STATUS
    && wardrobeItem.approvedForMixAndMatch,
  );
}

export function resolveWardrobeImagePath(imagePattern: string, pose: CompanionPose): string {
  const resolvedImagePath = imagePattern.replace(WARDROBE_POSE_TOKEN, pose);
  const decodedImagePath = decodeWardrobeImagePath(resolvedImagePath);

  if (
    !resolvedImagePath.startsWith(WARDROBE_ASSET_PATH_PREFIX)
    || resolvedImagePath.startsWith(PROTOCOL_RELATIVE_ASSET_PATH_PREFIX)
    || REMOTE_ASSET_URL_PATTERN.test(resolvedImagePath)
    || decodedImagePath.includes(TRAVERSAL_PATH_SEGMENT)
    || decodedImagePath.includes('\\')
    || FORBIDDEN_ASSET_PATH_CHAR_PATTERN.test(decodedImagePath)
  ) {
    throwInvalidWardrobeAssetPathError();
  }

  return resolvedImagePath;
}

function validateWardrobeSlots(slots: unknown): void {
  if (!Array.isArray(slots)) {
    throw new Error('wardrobe manifest slots must be an array');
  }

  for (const [slotIndex, wardrobeSlot] of slots.entries()) {
    if (!isObjectRecord(wardrobeSlot)) {
      throw new Error(`wardrobe manifest slots[${slotIndex}] must be an object`);
    }
    if (!isNonEmptyString(wardrobeSlot.id)) {
      throw new Error(`wardrobe manifest slots[${slotIndex}].id must be a string`);
    }
    if (!isNonEmptyString(wardrobeSlot.label)) {
      throw new Error(`wardrobe manifest slots[${slotIndex}].label must be a string`);
    }
    if (!isNonEmptyString(wardrobeSlot.userFacingGroup)) {
      throw new Error(`wardrobe manifest slots[${slotIndex}].userFacingGroup must be a string`);
    }
    if (!isNumberTuple(wardrobeSlot.drawOrderBand, 2)) {
      throw new Error(`wardrobe manifest slots[${slotIndex}].drawOrderBand must be a number tuple`);
    }
  }
}

function validateWardrobeDrawOrderBands(drawOrderBands: unknown): void {
  if (!isObjectRecord(drawOrderBands)) {
    throw new Error('wardrobe manifest drawOrderBands must be an object');
  }

  for (const [drawOrderBandId, drawOrderBand] of Object.entries(drawOrderBands)) {
    if (!isNumberTuple(drawOrderBand, 2)) {
      throw new Error(`wardrobe manifest drawOrderBands.${drawOrderBandId} must be a number tuple`);
    }
  }
}

function validateWardrobeItems(items: unknown): void {
  if (!Array.isArray(items)) {
    throw new Error('wardrobe manifest items must be an array');
  }

  for (const [itemIndex, wardrobeItem] of items.entries()) {
    if (!isObjectRecord(wardrobeItem)) {
      throw new Error(`wardrobe manifest items[${itemIndex}] must be an object`);
    }
    validateWardrobeItem(wardrobeItem, itemIndex);
  }
}

function validateWardrobeItem(wardrobeItem: Record<string, unknown>, itemIndex: number): void {
  for (const requiredStringProperty of ['id', 'slot', 'label'] as const) {
    if (!isNonEmptyString(wardrobeItem[requiredStringProperty])) {
      throw new Error(`wardrobe manifest items[${itemIndex}].${requiredStringProperty} must be a string`);
    }
  }

  if (!isStringInSet(wardrobeItem.sourceMode, WARDROBE_SOURCE_MODES)) {
    throw new Error(`wardrobe manifest items[${itemIndex}].sourceMode is invalid`);
  }

  if (!isStringInSet(wardrobeItem.approvalStatus, WARDROBE_APPROVAL_STATUSES)) {
    throw new Error(`wardrobe manifest items[${itemIndex}].approvalStatus is invalid`);
  }

  if (typeof wardrobeItem.approvedForMixAndMatch !== 'boolean') {
    throw new Error(`wardrobe manifest items[${itemIndex}].approvedForMixAndMatch must be a boolean`);
  }

  if (
    wardrobeItem.approvedForLockedOutfit !== undefined
    && typeof wardrobeItem.approvedForLockedOutfit !== 'boolean'
  ) {
    throw new Error(`wardrobe manifest items[${itemIndex}].approvedForLockedOutfit must be a boolean`);
  }

  for (const optionalItemStringProperty of ['baseImagePattern', 'blockedReason', 'sourceMatchedSetId'] as const) {
    if (
      wardrobeItem[optionalItemStringProperty] !== undefined
      && !isNonEmptyString(wardrobeItem[optionalItemStringProperty])
    ) {
      throw new Error(`wardrobe manifest items[${itemIndex}].${optionalItemStringProperty} must be a string`);
    }
  }

  for (const optionalStringArrayProperty of ['requires', 'conflicts', 'replacesSlots'] as const) {
    if (
      wardrobeItem[optionalStringArrayProperty] !== undefined
      && !isStringArray(wardrobeItem[optionalStringArrayProperty])
    ) {
      throw new Error(`wardrobe manifest items[${itemIndex}].${optionalStringArrayProperty} must be a string array`);
    }
  }

  if (!Array.isArray(wardrobeItem.parts)) {
    throw new Error(`wardrobe manifest items[${itemIndex}].parts must be an array`);
  }

  for (const [partIndex, wardrobePart] of wardrobeItem.parts.entries()) {
    if (!isObjectRecord(wardrobePart)) {
      throw new Error(`wardrobe manifest items[${itemIndex}].parts[${partIndex}] must be an object`);
    }
    validateWardrobePart(wardrobePart, itemIndex, partIndex);
  }
}

function validateWardrobePart(
  wardrobePart: Record<string, unknown>,
  itemIndex: number,
  partIndex: number,
): void {
  for (const requiredStringProperty of ['id', 'role'] as const) {
    if (!isNonEmptyString(wardrobePart[requiredStringProperty])) {
      throw new Error(
        `wardrobe manifest items[${itemIndex}].parts[${partIndex}].${requiredStringProperty} must be a string`,
      );
    }
  }

  if (!isFiniteNumber(wardrobePart.drawOrder)) {
    throw new Error(`wardrobe manifest items[${itemIndex}].parts[${partIndex}].drawOrder must be a number`);
  }

  for (
    const optionalStringProperty of [
      'anchorSetId',
      'fitMaskId',
      'imagePattern',
      'contentHash',
      'cubismPartName',
    ] as const
  ) {
    if (
      wardrobePart[optionalStringProperty] !== undefined
      && !isNonEmptyString(wardrobePart[optionalStringProperty])
    ) {
      throw new Error(
        `wardrobe manifest items[${itemIndex}].parts[${partIndex}].${optionalStringProperty} must be a string`,
      );
    }
  }

  for (const optionalStringArrayProperty of ['forbiddenMaskIds', 'seamIds'] as const) {
    if (
      wardrobePart[optionalStringArrayProperty] !== undefined
      && !isStringArray(wardrobePart[optionalStringArrayProperty])
    ) {
      throw new Error(
        `wardrobe manifest items[${itemIndex}].parts[${partIndex}].${optionalStringArrayProperty} must be a string array`,
      );
    }
  }

  for (const optionalNumberTupleProperty of ['bbox', 'opaqueBBox'] as const) {
    if (
      wardrobePart[optionalNumberTupleProperty] !== undefined
      && !isNumberTuple(wardrobePart[optionalNumberTupleProperty], 4)
    ) {
      throw new Error(
        `wardrobe manifest items[${itemIndex}].parts[${partIndex}].${optionalNumberTupleProperty} must be a number tuple`,
      );
    }
  }

  if (wardrobePart.alphaCoverage !== undefined && !isFiniteNumber(wardrobePart.alphaCoverage)) {
    throw new Error(`wardrobe manifest items[${itemIndex}].parts[${partIndex}].alphaCoverage must be a number`);
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isLegacyWardrobeManifestDocument(value: unknown): value is Record<string, unknown> {
  return isObjectRecord(value) && value.schemaVersion === LEGACY_WARDROBE_MANIFEST_SCHEMA_VERSION;
}

function convertLegacyWardrobeManifestToDraftDocument(legacyManifest: Record<string, unknown>): unknown {
  if (!isObjectRecord(legacyManifest.canvas)) {
    throw new Error('legacy wardrobe manifest canvas must be 1024x1024');
  }

  if (!Array.isArray(legacyManifest.poses)) {
    throw new Error('legacy wardrobe manifest poses must be an array');
  }

  if (!Array.isArray(legacyManifest.items)) {
    throw new Error('legacy wardrobe manifest items must be an array');
  }

  const legacyItems = legacyManifest.items.filter(isObjectRecord);
  const slotIds = Array.from(new Set(legacyItems.map((item) => item.slot).filter(isNonEmptyString)));
  const drawOrderBands = Object.fromEntries(
    slotIds.map((slotId) => [slotId, LEGACY_DRAFT_SLOT_DRAW_ORDER_BAND]),
  );

  const convertedManifest = {
    schemaVersion: WARDROBE_MANIFEST_SCHEMA_VERSION,
    templateId: 'study-companion-legacy-v1',
    templateVersion: 'legacy-v1-draft-adapter',
    canvas: legacyManifest.canvas,
    poses: legacyManifest.poses,
    slots: slotIds.map((slotId) => ({
      id: slotId,
      label: LEGACY_SLOT_LABELS[slotId] ?? slotId,
      userFacingGroup: LEGACY_SLOT_LABELS[slotId] ?? slotId,
      drawOrderBand: LEGACY_DRAFT_SLOT_DRAW_ORDER_BAND,
    })),
    drawOrderBands,
    anchorSets: {},
    masks: Array.isArray(legacyManifest.masks) ? legacyManifest.masks : [],
    seams: [],
    items: legacyItems.map(convertLegacyWardrobeItemToRuntimeItem),
    presets: [],
    compatibilityRules: [],
    unlockRules: [],
    cubismMappings: [],
  };

  return convertedManifest;
}

function convertLegacyWardrobeItemToRuntimeItem(legacyItem: Record<string, unknown>): WardrobeItemDefinition {
  const isBlockedProductionPlaceholder =
    legacyItem.sourceMode === APPROVED_WARDROBE_SOURCE_MODE
    && legacyItem.approvalStatus === BLOCKED_WARDROBE_STATUS;
  const isApprovedProductionItem =
    legacyItem.sourceMode === APPROVED_WARDROBE_SOURCE_MODE
    && legacyItem.approvalStatus === APPROVED_WARDROBE_STATUS
    && legacyItem.approvedForMixAndMatch === true
    && hasOnlyProductionLayerParts(legacyItem.parts);
  const isApprovedLockedProductionItem =
    legacyItem.sourceMode === APPROVED_WARDROBE_SOURCE_MODE
    && legacyItem.approvalStatus === APPROVED_WARDROBE_STATUS
    && legacyItem.approvedForLockedOutfit === true
    && hasOnlyProductionLayerParts(legacyItem.parts);

  return {
    id: readLegacyString(legacyItem.id, 'legacy-item'),
    slot: readLegacyString(legacyItem.slot, 'legacy-slot'),
    label: readLegacyString(legacyItem.label, '旧版草稿'),
    sourceMode: isBlockedProductionPlaceholder || isApprovedProductionItem || isApprovedLockedProductionItem
      ? APPROVED_WARDROBE_SOURCE_MODE
      : DRAFT_WARDROBE_SOURCE_MODE,
    approvalStatus: isApprovedProductionItem || isApprovedLockedProductionItem
      ? APPROVED_WARDROBE_STATUS
      : isBlockedProductionPlaceholder
        ? BLOCKED_WARDROBE_STATUS
        : DRAFT_WARDROBE_STATUS,
    approvedForMixAndMatch: isApprovedProductionItem,
    approvedForLockedOutfit: isApprovedLockedProductionItem ? true : undefined,
    baseImagePattern: isNonEmptyString(legacyItem.baseImagePattern) ? legacyItem.baseImagePattern : undefined,
    blockedReason: isBlockedProductionPlaceholder
      ? readLegacyString(legacyItem.blockedReason, MISSING_PRODUCTION_PNG_REASON)
      : undefined,
    conflicts: readLegacyOptionalStringArray(legacyItem.conflicts),
    parts: Array.isArray(legacyItem.parts)
      ? legacyItem.parts.filter(isObjectRecord).map(convertLegacyWardrobePartToDraftPart)
      : [],
    replacesSlots: readLegacyOptionalStringArray(legacyItem.replacesSlots),
    requires: readLegacyOptionalStringArray(legacyItem.requires),
    sourceMatchedSetId: isNonEmptyString(legacyItem.sourceMatchedSetId) ? legacyItem.sourceMatchedSetId : undefined,
  };
}

function hasOnlyProductionLayerParts(parts: unknown): boolean {
  return Array.isArray(parts)
    && parts.length > 0
    && parts.every((part) =>
      isObjectRecord(part)
      && typeof part.imagePattern === 'string'
      && part.imagePattern.startsWith(PRODUCTION_LAYER_PATH_PREFIX),
    );
}

function convertLegacyWardrobePartToDraftPart(legacyPart: Record<string, unknown>) {
  return {
    id: readLegacyString(legacyPart.id, 'legacy-part'),
    role: readLegacyString(legacyPart.role, readLegacyString(legacyPart.id, 'legacy-part')),
    drawOrder: isFiniteNumber(legacyPart.drawOrder) ? legacyPart.drawOrder : BASE_DRAFT_DRAW_ORDER,
    anchorSetId: isNonEmptyString(legacyPart.anchorSetId) ? legacyPart.anchorSetId : undefined,
    fitMaskId: isNonEmptyString(legacyPart.fitMaskId)
      ? legacyPart.fitMaskId
      : isNonEmptyString(legacyPart.maskId)
        ? legacyPart.maskId
        : undefined,
    imagePattern: isNonEmptyString(legacyPart.imagePattern) ? legacyPart.imagePattern : undefined,
    contentHash: isNonEmptyString(legacyPart.contentHash) ? legacyPart.contentHash : undefined,
  };
}

const BASE_DRAFT_DRAW_ORDER = 1;

function readLegacyString(value: unknown, fallbackValue: string): string {
  return isNonEmptyString(value) ? value : fallbackValue;
}

function readLegacyOptionalStringArray(value: unknown): string[] | undefined {
  return isStringArray(value) ? value : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringInSet(value: unknown, allowedValues: ReadonlySet<string>): value is string {
  return typeof value === 'string' && allowedValues.has(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isNonEmptyString);
}

function isNumberTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && value.every(isFiniteNumber);
}

function decodeWardrobeImagePath(imagePath: string): string {
  try {
    return decodeURIComponent(imagePath);
  } catch {
    throwInvalidWardrobeAssetPathError();
  }
}

function throwInvalidWardrobeAssetPathError(): never {
  throw new Error('invalid wardrobe asset path');
}
