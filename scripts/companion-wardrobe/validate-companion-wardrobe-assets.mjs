import assert from 'node:assert/strict';
import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PUBLIC_ROOT_RELATIVE_PATH = path.join('apps', 'web', 'public');
const DEFAULT_MANIFEST_RELATIVE_PATH = path.join(
  PUBLIC_ROOT_RELATIVE_PATH,
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const CANONICAL_CANVAS_SIZE = 1024;
const PNG_HEADER_LENGTH = 33;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const ASSET_ROOT_OVERRIDE_ARGUMENT_NAME = '--asset-root';
const CANONICAL_LAYER_ASSET_ROOT = '/live2d/study-companion/layers-canonical';
const PRODUCTION_LAYER_ASSET_ROOT = '/live2d/study-companion/layers-production';
const PRODUCTION_LAYER_PATH_PREFIX = `${PRODUCTION_LAYER_ASSET_ROOT}/`;
const ASSET_ROOT_OVERRIDE_TARGETS = [CANONICAL_LAYER_ASSET_ROOT, PRODUCTION_LAYER_ASSET_ROOT];
const MANIFEST_SCHEMA_VERSION_V1 = 1;
const MANIFEST_SCHEMA_VERSION_V2 = 2;
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const REQUIRED_ANCHORS = [
  'head',
  'neck',
  'shoulderLeft',
  'shoulderRight',
  'waist',
  'hip',
  'handLeft',
  'handRight',
  'kneeLeft',
  'kneeRight',
  'ankleLeft',
  'ankleRight',
  'footLeft',
  'footRight',
];
const CANONICAL_SOURCE_MODE = 'canonical-template';
const IMAGEGEN_SOURCE_MODE = 'imagegen-layer';
const PRODUCTION_PNG_SOURCE_MODE = 'production-png';
const DRAFT_SOURCE_MODE = 'draft';
const APPROVED_APPROVAL_STATUS = 'approved';
const DRAFT_APPROVAL_STATUS = 'draft';
const BLOCKED_APPROVAL_STATUS = 'blocked';
const APPROVED_SOURCE_MODES = new Set([CANONICAL_SOURCE_MODE, IMAGEGEN_SOURCE_MODE, PRODUCTION_PNG_SOURCE_MODE]);
const APPROVED_V2_SOURCE_MODES = new Set([PRODUCTION_PNG_SOURCE_MODE]);
const LEGACY_SOURCE_MODES = new Set(['legacy-diff', 'diff-from-full-outfit']);
const ALLOWED_ASSET_PATH_PREFIX = '/live2d/study-companion/';
const STUDY_COMPANION_PUBLIC_ROOT_RELATIVE_PATH = path.join('live2d', 'study-companion');

export async function loadCompanionWardrobeManifest(options = {}) {
  const projectRoot = options.projectRoot ?? PROJECT_ROOT;
  const manifestPath = options.manifestPath ?? path.join(projectRoot, DEFAULT_MANIFEST_RELATIVE_PATH);
  const manifestContent = await readFile(manifestPath, 'utf8');

  return JSON.parse(manifestContent);
}

export async function validateCompanionWardrobeManifest(manifest, options = {}) {
  const projectRoot = options.projectRoot ?? PROJECT_ROOT;
  const assetRootOverride = normalizeAssetRootOverride(options.assetRootOverride);
  const errors = [];
  const warnings = [];
  const summary = {
    canvas: {
      width: manifest?.canvas?.width,
      height: manifest?.canvas?.height,
    },
    itemCount: Array.isArray(manifest?.items) ? manifest.items.length : 0,
    draftItemCount: 0,
    approvedItemCount: 0,
    approvedMixAndMatchItemCount: 0,
    approvedLockedOutfitItemCount: 0,
    legacyItemCount: 0,
    imageCount: 0,
  };

  if (!isPlainObject(manifest)) {
    return {
      errors: ['manifest must be a JSON object'],
      warnings,
      summary,
    };
  }

  validateManifestShape(manifest, errors);

  if (!Array.isArray(manifest.items)) {
    return {
      errors,
      warnings,
      summary,
    };
  }

  const itemIds = new Set();
  const v2References =
    manifest.schemaVersion === MANIFEST_SCHEMA_VERSION_V2 ? createV2ManifestReferences(manifest) : undefined;

  for (const item of manifest.items) {
    if (!isPlainObject(item)) {
      errors.push('item must be an object');
      continue;
    }

    validateItemIdentity(item, itemIds, errors);

    const isBlockedProductionItem = isBlockedProductionPngItem(item);

    if (isApprovedProductionItem(item)) {
      summary.approvedItemCount += 1;
    }

    if (isApprovedProductionMixAndMatchItem(item)) {
      summary.approvedMixAndMatchItemCount += 1;
    }

    if (isApprovedProductionLockedOutfitItem(item)) {
      summary.approvedLockedOutfitItemCount += 1;
    }

    validateLockedOutfitApproval(item, errors);

    if (isBlockedProductionItem && item.approvedForMixAndMatch !== false) {
      errors.push(`${formatItemName(item)} blocked production placeholder must set approvedForMixAndMatch to false`);
    }

    if (item.sourceMode === IMAGEGEN_SOURCE_MODE) {
      if (item.approvedForMixAndMatch === true) {
        errors.push(`${formatItemName(item)} imagegen-layer items must set approvedForMixAndMatch to false`);
      }

      if (item.approvalStatus === APPROVED_APPROVAL_STATUS) {
        errors.push(`${formatItemName(item)} imagegen-layer items must not use approved approvalStatus`);
      }
    }

    if (item.blockedReason !== undefined && !isNonEmptyString(item.blockedReason)) {
      errors.push(`${formatItemName(item)} blockedReason must be a non-empty string`);
    }

    if (isDraftMixAndMatchItem(item)) {
      summary.draftItemCount += 1;
    }

    if (item.approvedForMixAndMatch === true) {
      const approvedSourceModes = getApprovedSourceModes(manifest.schemaVersion);

      if (!approvedSourceModes.has(item.sourceMode)) {
        errors.push(
          `${formatItemName(item)} approved item must use one of sourceMode ${formatAllowedValues(approvedSourceModes)}`,
        );
      }
    } else if (LEGACY_SOURCE_MODES.has(item.sourceMode)) {
      summary.legacyItemCount += 1;
    }

    if (!Array.isArray(item.parts) || item.parts.length === 0) {
      errors.push(`${formatItemName(item)} must include at least one part`);
      continue;
    }

    for (const part of item.parts) {
      await validateItemPart({
        errors,
        item,
        part,
        assetRootOverride,
        projectRoot,
        summary,
        v2References,
        warnings,
      });
    }
  }

  if (summary.approvedItemCount === 0) {
    warnings.push('manifest currently has no approved mix-and-match items');
  }

  return {
    errors,
    warnings,
    summary,
  };
}

function validateManifestShape(manifest, errors) {
  if (![MANIFEST_SCHEMA_VERSION_V1, MANIFEST_SCHEMA_VERSION_V2].includes(manifest.schemaVersion)) {
    errors.push('manifest.schemaVersion must be 1 or 2');
  }

  if (manifest.canvas?.width !== CANONICAL_CANVAS_SIZE || manifest.canvas?.height !== CANONICAL_CANVAS_SIZE) {
    errors.push(`manifest.canvas must be ${CANONICAL_CANVAS_SIZE}x${CANONICAL_CANVAS_SIZE}`);
  }

  for (const pose of REQUIRED_POSES) {
    if (!manifest.poses?.includes(pose)) {
      errors.push(`manifest.poses must include "${pose}"`);
    }

    if (manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION_V1) {
      continue;
    }

    for (const anchorName of REQUIRED_ANCHORS) {
      const anchor = manifest.templateAnchors?.[pose]?.[anchorName];

      if (!Number.isFinite(anchor?.x) || !Number.isFinite(anchor?.y)) {
        errors.push(`manifest.templateAnchors.${pose}.${anchorName} must include numeric x and y`);
      }
    }
  }
}

function createV2ManifestReferences(manifest) {
  return {
    slotIds: new Set(readObjectIds(manifest.slots)),
    anchorSetIds: new Set(Object.keys(isPlainObject(manifest.anchorSets) ? manifest.anchorSets : {})),
    maskIds: new Set(readObjectIds(manifest.masks)),
    drawOrderBands: isPlainObject(manifest.drawOrderBands) ? manifest.drawOrderBands : {},
  };
}

function readObjectIds(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  return values.map((value) => value?.id).filter(isNonEmptyString);
}

function validateItemIdentity(item, itemIds, errors) {
  if (!isNonEmptyString(item.id)) {
    errors.push('item.id must be a non-empty string');
  } else if (itemIds.has(item.id)) {
    errors.push(`item id "${item.id}" must be unique`);
  } else {
    itemIds.add(item.id);
  }

  if (!isNonEmptyString(item.slot)) {
    errors.push(`${formatItemName(item)} slot must be a non-empty string`);
  }

  if (!isNonEmptyString(item.label)) {
    errors.push(`${formatItemName(item)} label must be a non-empty string`);
  }

  if (!isNonEmptyString(item.sourceMode)) {
    errors.push(`${formatItemName(item)} sourceMode must be a non-empty string`);
  }
}

async function validateItemPart(context) {
  const { errors, item, part, assetRootOverride, projectRoot, summary, v2References, warnings } = context;

  if (!isPlainObject(part)) {
    errors.push(`${formatItemName(item)} part must be an object`);
    return;
  }

  if (!isNonEmptyString(part.id)) {
    errors.push(`${formatItemName(item)} part.id must be a non-empty string`);
  }

  if (!Number.isFinite(part.drawOrder)) {
    errors.push(`${formatItemName(item)} part "${part.id ?? 'unknown'}" must include numeric drawOrder`);
  }

  const isV2Manifest = Boolean(v2References);
  const isV2ApprovedProductionItem = isV2Manifest && isApprovedProductionItem(item);
  const isBlockedProductionItem = isBlockedProductionPngItem(item);

  if (isApprovedProductionItem(item)) {
    if (!isNonEmptyString(part.anchorSetId)) {
      errors.push(`${formatItemName(item)} approved part "${part.id ?? 'unknown'}" must include anchorSetId`);
    }

    if (isV2Manifest && !isNonEmptyString(part.fitMaskId)) {
      errors.push(`${formatItemName(item)} approved part "${part.id ?? 'unknown'}" must include fitMaskId`);
    } else if (!isV2Manifest && !isNonEmptyString(part.maskId)) {
      errors.push(`${formatItemName(item)} approved part "${part.id ?? 'unknown'}" must include maskId`);
    }
  }

  if (isV2ApprovedProductionItem) {
    validateV2ItemPartReferences({
      errors,
      item,
      part,
      v2References,
    });
  }

  for (const pose of REQUIRED_POSES) {
    const manifestImagePath = resolvePartImagePath(part, pose);

    if (!isNonEmptyString(manifestImagePath)) {
      errors.push(`${formatItemName(item)} part "${part.id ?? 'unknown'}" is missing image for pose "${pose}"`);
      continue;
    }

    if (isApprovedProductionItem(item) || isBlockedProductionItem) {
      validateProductionLayerImagePath({
        errors,
        item,
        part,
        imagePath: manifestImagePath,
      });
    }

    const imagePath = applyAssetRootOverride(manifestImagePath, assetRootOverride);
    const resolvedPath = resolvePublicAssetPath(projectRoot, imagePath, errors);

    if (!resolvedPath) {
      continue;
    }

    const pngMetadata = await readPngMetadata(resolvedPath);

    if (pngMetadata.error) {
      if (isBlockedProductionItem) {
        warnings.push(`${formatItemName(item)} ${imagePath}: blocked placeholder is missing production PNG`);
        continue;
      }

      errors.push(`${formatItemName(item)} ${imagePath}: ${pngMetadata.error}`);
      continue;
    }

    summary.imageCount += 1;

    if (pngMetadata.width !== CANONICAL_CANVAS_SIZE || pngMetadata.height !== CANONICAL_CANVAS_SIZE) {
      errors.push(
        `${formatItemName(item)} ${imagePath} must be ${CANONICAL_CANVAS_SIZE}x${CANONICAL_CANVAS_SIZE}, got ${pngMetadata.width}x${pngMetadata.height}`,
      );
    }

    if (!hasPngAlphaChannel(pngMetadata.colorType)) {
      errors.push(`${formatItemName(item)} ${imagePath} must include an alpha channel`);
    }
  }
}

function validateV2ItemPartReferences(context) {
  const { errors, item, part, v2References } = context;
  const partName = part.id ?? 'unknown';

  if (!v2References.slotIds.has(item.slot)) {
    errors.push(`${formatItemName(item)} references unknown slot "${item.slot ?? 'unknown'}"`);
  }

  if (!v2References.anchorSetIds.has(part.anchorSetId)) {
    errors.push(`${formatItemName(item)} part "${partName}" references unknown anchorSetId "${part.anchorSetId ?? 'unknown'}"`);
  }

  if (isNonEmptyString(part.fitMaskId) && !v2References.maskIds.has(part.fitMaskId)) {
    errors.push(`${formatItemName(item)} part "${partName}" references unknown maskId "${part.fitMaskId ?? 'unknown'}"`);
  }

  validateV2DrawOrderBand({
    errors,
    item,
    part,
    partName,
    drawOrderBands: v2References.drawOrderBands,
  });
}

function validateV2DrawOrderBand(context) {
  const { errors, item, part, partName, drawOrderBands } = context;

  if (!Number.isFinite(part.drawOrder)) {
    return;
  }

  const drawOrderBand = drawOrderBands[item.slot];

  if (!isValidDrawOrderBand(drawOrderBand)) {
    errors.push(
      `${formatItemName(item)} part "${partName}" drawOrder ${part.drawOrder} has no configured range for slot "${item.slot ?? 'unknown'}"; available ranges: ${formatDrawOrderBands(drawOrderBands)}`,
    );
    return;
  }

  const [minimumDrawOrder, maximumDrawOrder] = drawOrderBand;

  if (part.drawOrder < minimumDrawOrder || part.drawOrder > maximumDrawOrder) {
    errors.push(
      `${formatItemName(item)} part "${partName}" drawOrder ${part.drawOrder} must be between ${minimumDrawOrder} and ${maximumDrawOrder} for slot "${item.slot}"`,
    );
  }
}

function isValidDrawOrderBand(drawOrderBand) {
  return (
    Array.isArray(drawOrderBand) &&
    drawOrderBand.length === 2 &&
    Number.isFinite(drawOrderBand[0]) &&
    Number.isFinite(drawOrderBand[1])
  );
}

function validateProductionLayerImagePath(context) {
  const { errors, item, part, imagePath } = context;

  if (imagePath.startsWith(PRODUCTION_LAYER_PATH_PREFIX)) {
    return;
  }

  errors.push(
    `${formatItemName(item)} part "${part.id ?? 'unknown'}" ${imagePath} production-png must use ${PRODUCTION_LAYER_PATH_PREFIX}`,
  );
}

function resolvePartImagePath(part, pose) {
  return resolveRawPartImagePath(part, pose);
}

function applyAssetRootOverride(imagePath, assetRootOverride) {
  if (!assetRootOverride || !isNonEmptyString(imagePath)) {
    return imagePath;
  }

  const assetRootOverrideTarget = ASSET_ROOT_OVERRIDE_TARGETS.find((assetRoot) =>
    imagePath === assetRoot || imagePath.startsWith(`${assetRoot}/`),
  );

  if (!assetRootOverrideTarget) {
    return imagePath;
  }

  return imagePath.replace(assetRootOverrideTarget, assetRootOverride);
}

function resolveRawPartImagePath(part, pose) {
  if (isPlainObject(part.images)) {
    return part.images[pose];
  }

  if (isNonEmptyString(part.imagePattern)) {
    return part.imagePattern.replace('{pose}', pose);
  }

  return undefined;
}

function normalizeAssetRootOverride(assetRootOverride) {
  if (!isNonEmptyString(assetRootOverride)) {
    return undefined;
  }

  return assetRootOverride.replace(/\/+$/u, '');
}

function resolvePublicAssetPath(projectRoot, publicAssetPath, errors) {
  if (!publicAssetPath.startsWith(ALLOWED_ASSET_PATH_PREFIX)) {
    errors.push(`${publicAssetPath} must start with ${ALLOWED_ASSET_PATH_PREFIX}`);
    return undefined;
  }

  const publicRoot = path.resolve(projectRoot, PUBLIC_ROOT_RELATIVE_PATH);
  const studyCompanionPublicRoot = path.resolve(publicRoot, STUDY_COMPANION_PUBLIC_ROOT_RELATIVE_PATH);
  const relativePublicAssetPath = publicAssetPath.replace(/^\/+/u, '');
  const resolvedPath = path.resolve(publicRoot, relativePublicAssetPath);

  if (!resolvedPath.startsWith(publicRoot + path.sep)) {
    errors.push(`${publicAssetPath} resolves outside apps/web/public`);
    return undefined;
  }

  if (!isPathInsideDirectory(resolvedPath, studyCompanionPublicRoot)) {
    errors.push(`${publicAssetPath} resolves outside ${ALLOWED_ASSET_PATH_PREFIX}`);
    return undefined;
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

async function readPngMetadata(filePath) {
  let fileHandle;

  try {
    fileHandle = await open(filePath, 'r');
    const headerBuffer = Buffer.alloc(PNG_HEADER_LENGTH);
    const { bytesRead } = await fileHandle.read(headerBuffer, 0, PNG_HEADER_LENGTH, 0);

    if (bytesRead < PNG_HEADER_LENGTH) {
      return { error: 'file is too small to be a PNG' };
    }

    if (!headerBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      return { error: 'file is not a PNG' };
    }

    return {
      width: headerBuffer.readUInt32BE(16),
      height: headerBuffer.readUInt32BE(20),
      bitDepth: headerBuffer[24],
      colorType: headerBuffer[25],
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await fileHandle?.close();
  }
}

function formatItemName(item) {
  return `item "${item.id ?? 'unknown'}"`;
}

function formatAllowedValues(values) {
  return Array.from(values, (value) => `"${value}"`).join(', ');
}

function formatDrawOrderBands(drawOrderBands) {
  const formattedDrawOrderBands = Object.entries(drawOrderBands)
    .filter(([, drawOrderBand]) => isValidDrawOrderBand(drawOrderBand))
    .map(([slotId, [minimumDrawOrder, maximumDrawOrder]]) => `${slotId} [${minimumDrawOrder}, ${maximumDrawOrder}]`);

  if (formattedDrawOrderBands.length === 0) {
    return 'none';
  }

  return formattedDrawOrderBands.join(', ');
}

function getApprovedSourceModes(schemaVersion) {
  if (schemaVersion === MANIFEST_SCHEMA_VERSION_V2) {
    return APPROVED_V2_SOURCE_MODES;
  }

  return APPROVED_SOURCE_MODES;
}

function isApprovedProductionMixAndMatchItem(item) {
  return (
    item.approvalStatus === APPROVED_APPROVAL_STATUS &&
    item.approvedForMixAndMatch === true &&
    item.sourceMode === PRODUCTION_PNG_SOURCE_MODE
  );
}

function isApprovedProductionLockedOutfitItem(item) {
  return (
    item.approvalStatus === APPROVED_APPROVAL_STATUS &&
    item.approvedForLockedOutfit === true &&
    item.sourceMode === PRODUCTION_PNG_SOURCE_MODE
  );
}

function isApprovedProductionItem(item) {
  return isApprovedProductionMixAndMatchItem(item) || isApprovedProductionLockedOutfitItem(item);
}

function validateLockedOutfitApproval(item, errors) {
  if (item.approvedForLockedOutfit !== true) {
    return;
  }

  if (item.approvedForMixAndMatch === true) {
    errors.push(`${formatItemName(item)} locked outfit item must not also set approvedForMixAndMatch to true`);
  }

  if (!isNonEmptyString(item.sourceMatchedSetId)) {
    errors.push(`${formatItemName(item)} locked outfit item must include sourceMatchedSetId`);
  }

  if (!isNonEmptyString(item.baseImagePattern)) {
    errors.push(`${formatItemName(item)} locked outfit item must include baseImagePattern`);
  }

  if (!Array.isArray(item.requires) || item.requires.length === 0) {
    errors.push(`${formatItemName(item)} locked outfit item must include requires`);
  }
}

function isBlockedProductionPngItem(item) {
  return (
    item.approvalStatus === BLOCKED_APPROVAL_STATUS &&
    item.sourceMode === PRODUCTION_PNG_SOURCE_MODE
  );
}

function isDraftMixAndMatchItem(item) {
  if (isApprovedProductionItem(item)) {
    return false;
  }

  return (
    item.sourceMode === DRAFT_SOURCE_MODE ||
    item.sourceMode === IMAGEGEN_SOURCE_MODE ||
    item.approvalStatus === DRAFT_APPROVAL_STATUS ||
    item.approvedForMixAndMatch !== true
  );
}

function hasPngAlphaChannel(colorType) {
  return colorType === 4 || colorType === 6;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifest = await loadCompanionWardrobeManifest();
  const validationResult = await validateCompanionWardrobeManifest(manifest, cliOptions);

  if (validationResult.errors.length > 0) {
    console.error(validationResult.errors.join('\n'));
    process.exitCode = FAILURE_EXIT_CODE;
    return;
  }

  console.log(`Companion wardrobe manifest passed: ${JSON.stringify(validationResult.summary)}`);

  if (validationResult.warnings.length > 0) {
    console.warn(validationResult.warnings.join('\n'));
  }

  process.exitCode = SUCCESS_EXIT_CODE;
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === ASSET_ROOT_OVERRIDE_ARGUMENT_NAME) {
      const assetRootOverride = args[index + 1];

      if (!isNonEmptyString(assetRootOverride)) {
        throw new Error(`${ASSET_ROOT_OVERRIDE_ARGUMENT_NAME} requires a non-empty value`);
      }

      options.assetRootOverride = assetRootOverride;
      index += 1;
      continue;
    }

    throw new Error(`unknown argument: ${argument}`);
  }

  return options;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
