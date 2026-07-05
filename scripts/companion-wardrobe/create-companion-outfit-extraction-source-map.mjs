import assert from 'node:assert/strict';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PUBLIC_ROOT_RELATIVE_PATH = path.join('apps', 'web', 'public');
const DEFAULT_MANIFEST_RELATIVE_PATH = path.join(
  PUBLIC_ROOT_RELATIVE_PATH,
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_LAYER_SOURCES_RELATIVE_PATH = path.join('scripts', 'generate-companion-wardrobe-layers.py');
const DEFAULT_OUTPUT_RELATIVE_PATH = path.join(
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-outfit-extraction-source-map.json',
);
const STUDY_COMPANION_PUBLIC_ROOT = '/live2d/study-companion';
const LIVE2D_PUBLIC_ROOT_RELATIVE_PATH = path.join(PUBLIC_ROOT_RELATIVE_PATH, 'live2d');
const POSE_IMAGE_PATTERN = 'q-companion-{pose}.png';
const BASE_POSE_IMAGE_PATTERN = 'q-companion-base-{pose}.png';
const AUDIT_SCHEMA_VERSION = 1;
const FULL_OUTFIT_REFERENCE_ROLE = 'source-image-edit-target-only';
const MISSING_REFERENCE_ROLE = 'missing';
const SAFE_BASE_REFERENCE_ROLE = 'geometry-authority-safe-base';
const ANCHOR_REFERENCE_ROLE = 'geometry-authority-anchors';
const EXISTING_EXTRACTED_LAYER_ROLE = 'existing-extracted-layer';
const ALIGNMENT_AUTHORITY = 'base-pose-and-manifest-anchors';
const SAFE_BODY_REFERENCE_POLICY = {
  policyId: 'neutral-opaque-base-reference-v1',
  geometryAuthority: 'base-pose-images-and-manifest-anchors',
  allowedBaseReferences: ['neutral-opaque-base', 'opaque-bodysuit-reference', 'existing-base-art'],
  nudeOrUndressedBaseGenerationAllowed: false,
  mustNotGenerate: [
    'nude-body',
    'undressed-body',
    'underwear-only-body',
    'transparent-anatomy-only-body',
    'skin-detail-body-reference',
  ],
  requiredOutputBoundary: 'isolated-wardrobe-layer-or-audit-only',
};
const SOURCE_MAP_DERIVATION_METHODS = [
  'scripts/generate-companion-wardrobe-layers.py LAYER_SOURCES mapping',
  'exact outfit directory fallback',
];
const LAYER_SOURCES_BLOCK_PATTERN = /LAYER_SOURCES\s*=\s*\{([\s\S]*?)\n\}/u;
const LAYER_SOURCE_ENTRY_PATTERN = /\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\)\s*:\s*"([^"]+)"/gu;
const JSON_EXTENSION = '.json';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const RGBA_CHANNEL_COUNT = 4;
const POSE_GEOMETRY_BBOX_TOLERANCE_PX = 96;

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function loadCompanionLayerSourceOutfitMap(layerSourcesPath) {
  let layerSourcesContent;

  try {
    layerSourcesContent = await readFile(layerSourcesPath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return new Map();
    }

    throw error;
  }

  const layerSourcesBlock = LAYER_SOURCES_BLOCK_PATTERN.exec(layerSourcesContent)?.[1] ?? '';
  const sourceOutfitMap = new Map();

  for (const entryMatch of layerSourcesBlock.matchAll(LAYER_SOURCE_ENTRY_PATTERN)) {
    const [, slot, itemId, outfitId] = entryMatch;
    sourceOutfitMap.set(createSourceOutfitMapKey(slot, itemId), outfitId);
  }

  return sourceOutfitMap;
}

export async function createCompanionOutfitExtractionSourceMap(options = {}) {
  const projectRoot = options.projectRoot ?? PROJECT_ROOT;
  const manifestPath =
    options.manifestPath ?? path.join(projectRoot, ...DEFAULT_MANIFEST_RELATIVE_PATH.split(path.sep));
  const layerSourcesPath =
    options.layerSourcesPath ?? path.join(projectRoot, ...DEFAULT_LAYER_SOURCES_RELATIVE_PATH.split(path.sep));
  const manifest = options.manifest ?? (await loadJsonFile(manifestPath));
  const poses = resolveManifestPoses(manifest);
  const items = resolveManifestItems(manifest);
  const sourceOutfitMap =
    options.sourceOutfitMap === undefined
      ? await loadCompanionLayerSourceOutfitMap(layerSourcesPath)
      : normalizeSourceOutfitMap(options.sourceOutfitMap);
  const outfitDirectoryIds = await listDirectoryNamesIfExists(
    resolvePublicAssetPath(projectRoot, `${STUDY_COMPANION_PUBLIC_ROOT}/outfits`).filePath,
  );
  const baseSourcesByPose = await inspectBaseSourcesByPose({ manifest, poses, projectRoot });
  const live2DManifestFiles = await collectLive2DManifestFiles(projectRoot);
  const itemSourceMaps = [];

  for (const item of items) {
    itemSourceMaps.push(
      await createItemSourceMap({
        baseSourcesByPose,
        item,
        manifest,
        outfitDirectoryIds,
        poses,
        projectRoot,
        sourceOutfitMap,
      }),
    );
  }

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    sourceAuthorityPolicy: createSourceAuthorityPolicy(),
    scope: {
      sourceManifests: [
        {
          role: 'wardrobe-manifest',
          path: normalizeMaybeProjectRelativePath(projectRoot, manifestPath),
          schemaVersion: manifest.schemaVersion ?? null,
        },
      ],
      live2DManifestFiles,
      assetRoot: manifest.assetRoot ?? STUDY_COMPANION_PUBLIC_ROOT,
      publicAssetRoot: normalizePublicRootPath(PUBLIC_ROOT_RELATIVE_PATH),
      inspectedAssetRoots: [
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/base`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/outfits`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/layers`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/layers-canonical`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/layers-imagegen`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/layers-photoshop`,
        `${PUBLIC_ROOT_RELATIVE_PATH}/live2d/study-companion/layers-production`,
      ],
      sourceOutfitMapDerivation: SOURCE_MAP_DERIVATION_METHODS,
      layerSourcesPath: normalizeMaybeProjectRelativePath(projectRoot, layerSourcesPath),
      poses,
    },
    summary: createSummary({
      baseSourcesByPose,
      items: itemSourceMaps,
      manifestItems: items,
      poses,
    }),
    baseSources: {
      safeBasePolicyId: SAFE_BODY_REFERENCE_POLICY.policyId,
      byPose: baseSourcesByPose,
    },
    slots: createSlotSummaries(itemSourceMaps),
    items: itemSourceMaps,
  };
}

export async function writeCompanionOutfitExtractionSourceMap(options = {}) {
  const projectRoot = options.projectRoot ?? PROJECT_ROOT;
  const outputPath = options.outputPath ?? path.join(projectRoot, ...DEFAULT_OUTPUT_RELATIVE_PATH.split(path.sep));
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    ...options,
    projectRoot,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(sourceMap, null, 2)}\n`, 'utf8');

  return sourceMap;
}

async function createItemSourceMap({
  baseSourcesByPose,
  item,
  manifest,
  outfitDirectoryIds,
  poses,
  projectRoot,
  sourceOutfitMap,
}) {
  const sourceOutfitId = resolveSourceOutfitId({ item, outfitDirectoryIds, sourceOutfitMap });
  const poseSourceMaps = [];

  for (const pose of poses) {
    const extractedLayers = [];

    for (const part of Array.isArray(item.parts) ? item.parts : []) {
      extractedLayers.push(await inspectExtractedLayer({ item, part, pose, projectRoot }));
    }

    const poseSourceMap = {
      pose,
      fullOutfitSource: await inspectFullOutfitSource({
        manifest,
        pose,
        projectRoot,
        sourceOutfitId,
      }),
      basePose: baseSourcesByPose[pose],
      anchors: inspectPoseAnchors({ manifest, pose }),
      extractedLayers,
    };

    poseSourceMaps.push({
      ...poseSourceMap,
      poseGeometryCompatibility: createPoseGeometryCompatibility({
        basePose: poseSourceMap.basePose,
        fullOutfitSource: poseSourceMap.fullOutfitSource,
        pose,
      }),
    });
  }

  return {
    itemId: item.id ?? null,
    slot: item.slot ?? null,
    label: item.label ?? null,
    sourceMode: item.sourceMode ?? null,
    approvalStatus: item.approvalStatus ?? null,
    approvedForMixAndMatch: item.approvedForMixAndMatch ?? null,
    blockedReason: item.blockedReason ?? null,
    sourceOutfitId,
    extractionPolicy: {
      fullOutfitReferenceRole: FULL_OUTFIT_REFERENCE_ROLE,
      fullOutfitGeometryAuthority: false,
      geometryAuthority: ALIGNMENT_AUTHORITY,
      safeBasePolicyId: SAFE_BODY_REFERENCE_POLICY.policyId,
    },
    summary: createItemSummary(poseSourceMaps),
    poses: poseSourceMaps,
  };
}

async function inspectFullOutfitSource({ manifest, pose, projectRoot, sourceOutfitId }) {
  if (sourceOutfitId === null) {
    return createMissingSource({
      missingReason: 'source-outfit-mapping-not-found',
      referenceRole: MISSING_REFERENCE_ROLE,
      geometryAuthority: false,
    });
  }

  const publicPath = `${manifest.assetRoot ?? STUDY_COMPANION_PUBLIC_ROOT}/outfits/${sourceOutfitId}/${POSE_IMAGE_PATTERN.replace(
    '{pose}',
    pose,
  )}`;
  const resolvedPath = resolvePublicAssetPath(projectRoot, publicPath);
  const exists = await fileExists(resolvedPath.filePath);

  return {
    outfitId: sourceOutfitId,
    publicPath,
    path: normalizeMaybeProjectRelativePath(projectRoot, resolvedPath.filePath),
    exists,
    referenceRole: exists ? FULL_OUTFIT_REFERENCE_ROLE : MISSING_REFERENCE_ROLE,
    geometryAuthority: false,
    allowedUses: ['source-image-edit-target', 'visible-pixel-authority', 'same-coordinate-pixel-copy'],
    forbiddenUses: [
      'pose-geometry',
      'body-geometry',
      'anchor-authority',
      'body-generation',
      'garment-construction-reference',
      'reference-only-prompting',
      'hidden-backside-inference',
    ],
    alphaInspection: exists
      ? await inspectPngAlphaGeometry(resolvedPath.filePath)
      : createSkippedAlphaInspection('full-outfit-source-not-found'),
    missingReason: exists ? null : 'full-outfit-source-not-found',
  };
}

async function inspectBaseSourcesByPose({ manifest, poses, projectRoot }) {
  const baseSourcesByPose = {};

  for (const pose of poses) {
    const publicPath = `${manifest.assetRoot ?? STUDY_COMPANION_PUBLIC_ROOT}/base/${BASE_POSE_IMAGE_PATTERN.replace(
      '{pose}',
      pose,
    )}`;
    const resolvedPath = resolvePublicAssetPath(projectRoot, publicPath);
    const exists = await fileExists(resolvedPath.filePath);

    baseSourcesByPose[pose] = {
      pose,
      publicPath,
      path: normalizeMaybeProjectRelativePath(projectRoot, resolvedPath.filePath),
      exists,
      referenceRole: SAFE_BASE_REFERENCE_ROLE,
      geometryAuthority: true,
      safeBasePolicyId: SAFE_BODY_REFERENCE_POLICY.policyId,
      alphaInspection: exists
        ? await inspectPngAlphaGeometry(resolvedPath.filePath)
        : createSkippedAlphaInspection('base-pose-source-not-found'),
      missingReason: exists ? null : 'base-pose-source-not-found',
    };
  }

  return baseSourcesByPose;
}

function inspectPoseAnchors({ manifest, pose }) {
  const anchors = manifest.templateAnchors?.[pose];
  const anchorNames = isPlainObject(anchors) ? Object.keys(anchors).sort(compareAsciiStrings) : [];

  return {
    pose,
    exists: anchorNames.length > 0,
    referenceRole: ANCHOR_REFERENCE_ROLE,
    geometryAuthority: true,
    anchorCount: anchorNames.length,
    anchorNames,
    missingReason: anchorNames.length > 0 ? null : 'manifest-template-anchors-not-found',
  };
}

async function inspectExtractedLayer({ item, part, pose, projectRoot }) {
  if (!isPlainObject(part) || typeof part.imagePattern !== 'string' || part.imagePattern.length === 0) {
    return createMissingLayerSource({
      item,
      part,
      pose,
      missingReason: 'manifest-part-image-pattern-missing',
    });
  }

  const publicPath = expandPosePattern(part.imagePattern, pose);
  const resolvedPath = resolvePublicAssetPath(projectRoot, publicPath);
  const exists = await fileExists(resolvedPath.filePath);

  return {
    partId: part.id ?? null,
    pose,
    publicPath,
    path: normalizeMaybeProjectRelativePath(projectRoot, resolvedPath.filePath),
    exists,
    referenceRole: exists ? EXISTING_EXTRACTED_LAYER_ROLE : MISSING_REFERENCE_ROLE,
    geometryAuthority: false,
    alignmentAuthority: ALIGNMENT_AUTHORITY,
    sourceMode: item.sourceMode ?? null,
    drawOrder: part.drawOrder ?? null,
    anchorSetId: part.anchorSetId ?? null,
    maskId: part.maskId ?? null,
    missingReason: exists ? null : 'extracted-layer-source-not-found',
  };
}

function createMissingLayerSource({ part, pose, missingReason }) {
  return {
    partId: part?.id ?? null,
    pose,
    publicPath: null,
    path: null,
    exists: false,
    referenceRole: MISSING_REFERENCE_ROLE,
    geometryAuthority: false,
    alignmentAuthority: ALIGNMENT_AUTHORITY,
    sourceMode: null,
    drawOrder: part?.drawOrder ?? null,
    anchorSetId: part?.anchorSetId ?? null,
    maskId: part?.maskId ?? null,
    missingReason,
  };
}

function createMissingSource({ missingReason, referenceRole, geometryAuthority }) {
  return {
    outfitId: null,
    publicPath: null,
    path: null,
    exists: false,
    referenceRole,
    geometryAuthority,
    allowedUses: [],
    forbiddenUses: ['pose-geometry', 'body-geometry', 'anchor-authority', 'body-generation'],
    missingReason,
  };
}

function createSourceAuthorityPolicy() {
  return {
    fullOutfitSource: {
      referenceRole: FULL_OUTFIT_REFERENCE_ROLE,
      geometryAuthority: false,
      allowedUses: ['texture', 'palette', 'style', 'garment-construction-reference'],
      forbiddenUses: ['pose-geometry', 'body-geometry', 'anchor-authority', 'body-generation'],
      note: 'Full outfit sources are merged reference images only. They must not override base pose images or manifest anchors.',
    },
    extractedLayerSource: {
      referenceRole: EXISTING_EXTRACTED_LAYER_ROLE,
      geometryAuthority: false,
      alignmentAuthority: ALIGNMENT_AUTHORITY,
      note: 'Existing layer PNGs are current separated wardrobe assets and must remain aligned to base pose images and manifest anchors.',
    },
    basePoseAndAnchors: {
      referenceRole: SAFE_BASE_REFERENCE_ROLE,
      geometryAuthority: true,
      authoritySources: ['base pose images', 'wardrobe-manifest.templateAnchors'],
      safeBasePolicy: SAFE_BODY_REFERENCE_POLICY,
    },
  };
}

function createSummary({ baseSourcesByPose, items, manifestItems, poses }) {
  const poseRecords = items.flatMap((item) => item.poses);
  const extractedLayerRecords = poseRecords.flatMap((poseRecord) => poseRecord.extractedLayers);
  const uniqueSlots = new Set(manifestItems.map((item) => item.slot).filter((slot) => typeof slot === 'string'));

  return {
    itemCount: manifestItems.length,
    slotCount: uniqueSlots.size,
    poseCount: poses.length,
    itemPoseCount: poseRecords.length,
    fullOutfitPoseSourceCount: poseRecords.filter((poseRecord) => poseRecord.fullOutfitSource.exists).length,
    missingFullOutfitPoseSourceCount: poseRecords.filter((poseRecord) => !poseRecord.fullOutfitSource.exists).length,
    extractedLayerPosePartCount: extractedLayerRecords.filter((layerRecord) => layerRecord.exists).length,
    missingExtractedLayerPosePartCount: extractedLayerRecords.filter((layerRecord) => !layerRecord.exists).length,
    basePoseSourceCount: Object.values(baseSourcesByPose).filter((baseSource) => baseSource.exists).length,
    missingBasePoseSourceCount: Object.values(baseSourcesByPose).filter((baseSource) => !baseSource.exists).length,
    anchorPoseCount: poseRecords.filter((poseRecord) => poseRecord.anchors.exists).length,
    missingAnchorPoseCount: poseRecords.filter((poseRecord) => !poseRecord.anchors.exists).length,
    itemsWithAnyFullOutfitSource: items.filter((item) =>
      item.poses.some((poseRecord) => poseRecord.fullOutfitSource.exists),
    ).length,
    itemsWithCompleteFullOutfitSources: items.filter((item) =>
      item.poses.every((poseRecord) => poseRecord.fullOutfitSource.exists),
    ).length,
    itemsWithAnyExtractedLayerSource: items.filter((item) =>
      item.poses.some((poseRecord) => poseRecord.extractedLayers.some((layerRecord) => layerRecord.exists)),
    ).length,
    itemsWithCompleteExtractedLayerSources: items.filter((item) =>
      item.poses.every(
        (poseRecord) =>
          poseRecord.extractedLayers.length > 0 &&
          poseRecord.extractedLayers.every((layerRecord) => layerRecord.exists),
      ),
    ).length,
    safeBasePolicyPresent: true,
    nudeOrUndressedBaseGenerationAllowed: SAFE_BODY_REFERENCE_POLICY.nudeOrUndressedBaseGenerationAllowed,
    poseGeometryCompatibilityPassCount: poseRecords.filter(
      (poseRecord) => poseRecord.poseGeometryCompatibility?.status === 'pass',
    ).length,
    poseGeometryCompatibilityFailCount: poseRecords.filter(
      (poseRecord) => poseRecord.poseGeometryCompatibility?.status === 'fail',
    ).length,
    poseGeometryCompatibilityNotInspectedCount: poseRecords.filter(
      (poseRecord) => poseRecord.poseGeometryCompatibility?.status === 'not-inspected',
    ).length,
  };
}

function createItemSummary(poseSourceMaps) {
  const extractedLayerRecords = poseSourceMaps.flatMap((poseSourceMap) => poseSourceMap.extractedLayers);

  return {
    fullOutfitPoseSourceCount: poseSourceMaps.filter((poseSourceMap) => poseSourceMap.fullOutfitSource.exists).length,
    missingFullOutfitPoseSourceCount: poseSourceMaps.filter((poseSourceMap) => !poseSourceMap.fullOutfitSource.exists)
      .length,
    extractedLayerPosePartCount: extractedLayerRecords.filter((layerRecord) => layerRecord.exists).length,
    missingExtractedLayerPosePartCount: extractedLayerRecords.filter((layerRecord) => !layerRecord.exists).length,
  };
}

async function inspectPngAlphaGeometry(filePath) {
  try {
    const pngPixels = await readPngRgbaPixels(filePath);
    const alphaSummary = summarizeVisibleAlpha(pngPixels);

    return {
      status: 'pass',
      width: pngPixels.width,
      height: pngPixels.height,
      visibleAlphaPixels: alphaSummary.visibleAlphaPixels,
      visibleBBox: alphaSummary.visibleBBox,
    };
  } catch (error) {
    return {
      status: 'not-inspected',
      errorCode: 'png-alpha-inspection-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function createSkippedAlphaInspection(reason) {
  return {
    status: 'not-inspected',
    errorCode: reason,
    message: reason,
  };
}

function summarizeVisibleAlpha(pngPixels) {
  let visibleAlphaPixels = 0;
  let visibleBBox = null;

  for (let y = 0; y < pngPixels.height; y += 1) {
    for (let x = 0; x < pngPixels.width; x += 1) {
      const alpha = pngPixels.rgba[(y * pngPixels.width + x) * RGBA_CHANNEL_COUNT + 3] ?? 0;

      if (alpha <= 0) {
        continue;
      }

      visibleAlphaPixels += 1;
      visibleBBox = expandVisibleBBox(visibleBBox, x, y);
    }
  }

  return {
    visibleAlphaPixels,
    visibleBBox,
  };
}

function expandVisibleBBox(visibleBBox, x, y) {
  if (!visibleBBox) {
    return {
      minimumX: x,
      minimumY: y,
      maximumX: x,
      maximumY: y,
    };
  }

  return {
    minimumX: Math.min(visibleBBox.minimumX, x),
    minimumY: Math.min(visibleBBox.minimumY, y),
    maximumX: Math.max(visibleBBox.maximumX, x),
    maximumY: Math.max(visibleBBox.maximumY, y),
  };
}

function createPoseGeometryCompatibility({
  basePose,
  fullOutfitSource,
  pose,
}) {
  const baseAlphaInspection = basePose?.alphaInspection;
  const sourceAlphaInspection = fullOutfitSource?.alphaInspection;

  if (baseAlphaInspection?.status !== 'pass' || sourceAlphaInspection?.status !== 'pass') {
    return {
      pose,
      status: 'not-inspected',
      tolerancePx: POSE_GEOMETRY_BBOX_TOLERANCE_PX,
      reason: 'alpha-inspection-not-available',
    };
  }

  if (!baseAlphaInspection.visibleBBox || !sourceAlphaInspection.visibleBBox) {
    return {
      pose,
      status: 'fail',
      tolerancePx: POSE_GEOMETRY_BBOX_TOLERANCE_PX,
      reason: 'missing-visible-alpha-bbox',
    };
  }

  const bboxDelta = createBBoxDelta({
    baseBBox: baseAlphaInspection.visibleBBox,
    sourceBBox: sourceAlphaInspection.visibleBBox,
  });
  const maximumAbsoluteDelta = Math.max(
    Math.abs(bboxDelta.minimumX),
    Math.abs(bboxDelta.minimumY),
    Math.abs(bboxDelta.maximumX),
    Math.abs(bboxDelta.maximumY),
  );
  const isWithinTolerance = maximumAbsoluteDelta <= POSE_GEOMETRY_BBOX_TOLERANCE_PX;

  return {
    pose,
    status: isWithinTolerance ? 'pass' : 'fail',
    tolerancePx: POSE_GEOMETRY_BBOX_TOLERANCE_PX,
    maximumAbsoluteDelta,
    bboxDelta,
    baseVisibleBBox: baseAlphaInspection.visibleBBox,
    fullOutfitVisibleBBox: sourceAlphaInspection.visibleBBox,
    reason: isWithinTolerance ? null : 'full-outfit-alpha-bbox-does-not-match-base-pose',
  };
}

function createBBoxDelta({
  baseBBox,
  sourceBBox,
}) {
  return {
    minimumX: sourceBBox.minimumX - baseBBox.minimumX,
    minimumY: sourceBBox.minimumY - baseBBox.minimumY,
    maximumX: sourceBBox.maximumX - baseBBox.maximumX,
    maximumY: sourceBBox.maximumY - baseBBox.maximumY,
  };
}

function createSlotSummaries(items) {
  const itemsBySlot = new Map();

  for (const item of items) {
    const slot = item.slot ?? 'unknown';
    const slotItems = itemsBySlot.get(slot) ?? [];
    slotItems.push(item);
    itemsBySlot.set(slot, slotItems);
  }

  return [...itemsBySlot.entries()]
    .sort(([leftSlot], [rightSlot]) => compareAsciiStrings(leftSlot, rightSlot))
    .map(([slot, slotItems]) => ({
      slot,
      itemCount: slotItems.length,
      itemIds: slotItems.map((item) => item.itemId).sort(compareAsciiStrings),
      fullOutfitPoseSourceCount: slotItems.reduce(
        (totalCount, item) => totalCount + item.summary.fullOutfitPoseSourceCount,
        0,
      ),
      missingFullOutfitPoseSourceCount: slotItems.reduce(
        (totalCount, item) => totalCount + item.summary.missingFullOutfitPoseSourceCount,
        0,
      ),
      extractedLayerPosePartCount: slotItems.reduce(
        (totalCount, item) => totalCount + item.summary.extractedLayerPosePartCount,
        0,
      ),
      missingExtractedLayerPosePartCount: slotItems.reduce(
        (totalCount, item) => totalCount + item.summary.missingExtractedLayerPosePartCount,
        0,
      ),
    }));
}

function resolveSourceOutfitId({ item, outfitDirectoryIds, sourceOutfitMap }) {
  const mappedOutfitId = sourceOutfitMap.get(createSourceOutfitMapKey(item.slot, item.id));

  if (typeof mappedOutfitId === 'string' && mappedOutfitId.length > 0) {
    return mappedOutfitId;
  }

  if (outfitDirectoryIds.includes(item.id)) {
    return item.id;
  }

  return null;
}

function normalizeSourceOutfitMap(sourceOutfitMap) {
  if (sourceOutfitMap instanceof Map) {
    return sourceOutfitMap;
  }

  if (!isPlainObject(sourceOutfitMap)) {
    throw new Error('sourceOutfitMap must be a Map or plain object');
  }

  return new Map(Object.entries(sourceOutfitMap));
}

function createSourceOutfitMapKey(slot, itemId) {
  return `${slot}:${itemId}`;
}

function resolveManifestPoses(manifest) {
  if (!Array.isArray(manifest?.poses) || manifest.poses.length === 0) {
    throw new Error('manifest.poses must be a non-empty array');
  }

  return manifest.poses.map((pose) => {
    if (typeof pose !== 'string' || pose.length === 0) {
      throw new Error('manifest.poses must contain non-empty strings');
    }

    return pose;
  });
}

function resolveManifestItems(manifest) {
  if (!Array.isArray(manifest?.items)) {
    throw new Error('manifest.items must be an array');
  }

  return manifest.items.map((item) => {
    if (!isPlainObject(item)) {
      throw new Error('manifest.items must contain objects');
    }

    return item;
  });
}

async function collectLive2DManifestFiles(projectRoot) {
  const live2DRootPath = path.join(projectRoot, ...LIVE2D_PUBLIC_ROOT_RELATIVE_PATH.split(path.sep));
  const live2DJsonFiles = await listJsonFilesIfExists(live2DRootPath);

  return live2DJsonFiles
    .filter((jsonFilePath) => {
      const fileName = path.basename(jsonFilePath).toLowerCase();
      return fileName.includes('manifest') || fileName.includes('model') || fileName.includes('pose');
    })
    .map((jsonFilePath) => normalizeMaybeProjectRelativePath(projectRoot, jsonFilePath))
    .sort(compareAsciiStrings);
}

async function listJsonFilesIfExists(directoryPath) {
  let directoryEntries;

  try {
    directoryEntries = await readdir(directoryPath, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }

    throw error;
  }

  const jsonFilePaths = [];

  for (const directoryEntry of directoryEntries.sort((leftEntry, rightEntry) =>
    compareAsciiStrings(leftEntry.name, rightEntry.name),
  )) {
    const entryPath = path.join(directoryPath, directoryEntry.name);

    if (directoryEntry.isDirectory()) {
      jsonFilePaths.push(...(await listJsonFilesIfExists(entryPath)));
      continue;
    }

    if (directoryEntry.isFile() && directoryEntry.name.toLowerCase().endsWith(JSON_EXTENSION)) {
      jsonFilePaths.push(entryPath);
    }
  }

  return jsonFilePaths;
}

async function listDirectoryNamesIfExists(directoryPath) {
  let directoryEntries;

  try {
    directoryEntries = await readdir(directoryPath, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }

    throw error;
  }

  return directoryEntries
    .filter((directoryEntry) => directoryEntry.isDirectory())
    .map((directoryEntry) => directoryEntry.name)
    .sort(compareAsciiStrings);
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function expandPosePattern(pattern, pose) {
  return pattern.replaceAll('{pose}', pose);
}

function resolvePublicAssetPath(projectRoot, publicPath) {
  validateStudyCompanionPublicPath(publicPath);

  return {
    publicPath,
    filePath: path.join(projectRoot, PUBLIC_ROOT_RELATIVE_PATH, ...publicPath.replace(/^\/+/u, '').split('/')),
  };
}

function validateStudyCompanionPublicPath(publicPath) {
  if (typeof publicPath !== 'string' || publicPath.length === 0) {
    throw new Error('public asset path must be a non-empty string');
  }

  if (!publicPath.startsWith(`${STUDY_COMPANION_PUBLIC_ROOT}/`)) {
    throw new Error(`public asset path must stay under ${STUDY_COMPANION_PUBLIC_ROOT}`);
  }

  if (publicPath.includes('\\') || publicPath.startsWith('//') || /^[a-z]+:/iu.test(publicPath)) {
    throw new Error('public asset path must not contain protocol, protocol-relative path, or backslash');
  }

  const decodedPath = decodeURIComponent(publicPath);
  const pathSegments = decodedPath.split('/');

  if (pathSegments.some((segment) => segment === '..')) {
    throw new Error('public asset path must not contain parent directory segments');
  }
}

function normalizeMaybeProjectRelativePath(projectRoot, filePath) {
  if (filePath === null) {
    return null;
  }

  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function normalizePublicRootPath(publicRootRelativePath) {
  return publicRootRelativePath.split(path.sep).join('/');
}

function compareAsciiStrings(leftValue, rightValue) {
  if (leftValue < rightValue) {
    return -1;
  }

  if (leftValue > rightValue) {
    return 1;
  }

  return 0;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--manifest') {
      cliOptions.manifestPath = path.resolve(argumentValue);
    } else if (argumentName === '--out') {
      cliOptions.outputPath = path.resolve(argumentValue);
    } else if (argumentName === '--layer-sources') {
      cliOptions.layerSourcesPath = path.resolve(argumentValue);
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const sourceMap = await writeCompanionOutfitExtractionSourceMap(parseCliOptions(process.argv.slice(2)));

  console.log(
    `Companion outfit extraction source map wrote ${sourceMap.summary.itemCount} items and ${sourceMap.summary.itemPoseCount} item poses`,
  );
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
