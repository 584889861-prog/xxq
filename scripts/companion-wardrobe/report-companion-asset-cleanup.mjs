import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_PRODUCTION_READINESS_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness-current.json',
);
const COMPANION_PUBLIC_ROOT = '/live2d/study-companion/';
const PRODUCTION_LAYER_PATH_SEGMENT = '/live2d/study-companion/layers-production/';
const IMAGEGEN_LAYER_PATH_SEGMENT = '/live2d/study-companion/layers-imagegen/';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const SOURCE_POSE_REGENERATION_CANDIDATE_DIRECTORY = 'docs/superpowers/audits/source-pose-regeneration-candidates';
const CLEAN_BASE_EDIT_CANDIDATE_DIRECTORY = 'docs/superpowers/audits/clean-base-edit-candidates';
const PUBLIC_IMAGEGEN_ORPHAN_ARCHIVE_DIRECTORY = 'docs/superpowers/audits/public-imagegen-orphan-archive';
const PNG_SIGNATURE_HEX = '89504e470d0a1a0a';
const PNG_IHDR_CHUNK_TYPE = 'IHDR';
const PNG_COLOR_TYPES_WITH_ALPHA = new Set([4, 6]);
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

const ASSET_DIRECTORY_DEFINITIONS = [
  {
    id: 'production',
    projectRelativePath: 'apps/web/public/live2d/study-companion/layers-production',
    role: 'runtime-approved-assets',
    cleanupPolicy: 'preserve',
  },
  {
    id: 'imagegen',
    projectRelativePath: 'apps/web/public/live2d/study-companion/layers-imagegen',
    role: 'draft-candidate-assets',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'photoshopLayers',
    projectRelativePath: 'apps/web/public/live2d/study-companion/layers-photoshop',
    role: 'photoshop-processed-layer-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'canonical',
    projectRelativePath: 'apps/web/public/live2d/study-companion/layers-canonical',
    role: 'canonical-reference-assets',
    cleanupPolicy: 'report-only',
  },
  {
    id: 'legacyLayers',
    projectRelativePath: 'apps/web/public/live2d/study-companion/layers',
    role: 'legacy-reference-assets',
    cleanupPolicy: 'report-only',
  },
  {
    id: 'imagegenFailedCandidates',
    projectRelativePath: 'docs/superpowers/audits/imagegen-failed-candidates',
    role: 'hard-gate-failure-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'candidateEvidence',
    projectRelativePath: 'docs/superpowers/audits/candidate-evidence',
    role: 'visual-candidate-review-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'photoshopFitWorkbench',
    projectRelativePath: 'docs/superpowers/audits/photoshop-fit-workbench',
    role: 'photoshop-review-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'photoshopSourcePixelWorkbench',
    projectRelativePath: 'docs/superpowers/audits/photoshop-source-pixel-workbench',
    role: 'photoshop-source-pixel-mask-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'cleanBaseEditCandidates',
    projectRelativePath: CLEAN_BASE_EDIT_CANDIDATE_DIRECTORY,
    role: 'clean-base-candidate-and-failure-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'imagegenReference',
    projectRelativePath: 'docs/superpowers/audits/imagegen-reference',
    role: 'reference-only-generated-images',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'generatedImages',
    projectRelativePath: 'docs/superpowers/audits/generated-images',
    role: 'intermediate-generated-images',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'sourcePoseGeometryDiagnostics',
    projectRelativePath: 'docs/superpowers/audits/source-pose-geometry-diagnostics',
    role: 'source-pose-geometry-diagnostic-evidence',
    cleanupPolicy: 'archive-only',
  },
  {
    id: 'sourcePoseRegenerationCandidates',
    projectRelativePath: SOURCE_POSE_REGENERATION_CANDIDATE_DIRECTORY,
    role: 'approved-source-pose-candidate-targets',
    cleanupPolicy: 'report-only',
  },
];

export async function createCompanionAssetCleanupReport({
  projectRoot = PROJECT_ROOT,
  manifestPath = path.join(projectRoot, path.relative(PROJECT_ROOT, DEFAULT_MANIFEST_PATH)),
  productionReadinessPath = path.join(projectRoot, path.relative(PROJECT_ROOT, DEFAULT_PRODUCTION_READINESS_PATH)),
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedManifestPath = resolveProjectInputPath(resolvedProjectRoot, manifestPath);
  const manifest = JSON.parse(await readFile(resolvedManifestPath, 'utf8'));
  const productionReadiness = await loadJsonFileIfExists(
    resolveProjectInputPath(resolvedProjectRoot, productionReadinessPath),
    {},
  );
  const manifestItems = Array.isArray(manifest.items) ? manifest.items.filter(isObjectRecord) : [];
  const runtimeRenderableItems = createRuntimeRenderableItems({
    manifestItems,
    projectRoot: resolvedProjectRoot,
  });
  const productionReadyItemIds = createStringSet(productionReadiness.readyItemIds);
  const productionBlockedItemIds = createStringSet(productionReadiness.blockedItemIds);
  const blockedProductionItems = createBlockedProductionItems({
    manifestItems,
    projectRoot: resolvedProjectRoot,
  });
  const draftManifestReferences = createDraftManifestReferences(manifestItems);
  const manifestImagegenReferencePaths = new Set(
    draftManifestReferences.flatMap((item) =>
      item.imagePatterns.flatMap((imagePattern) =>
        expandPosePattern(imagePattern).map((publicPath) =>
          normalizeProjectRelativePath(
            publicAssetPathToLocalPath({ projectRoot: resolvedProjectRoot, publicPath }),
            resolvedProjectRoot,
          ),
        ),
      ),
    ),
  );
  const imagegenPngs = await collectPngRecords({
    directoryPath: path.join(resolvedProjectRoot, 'apps/web/public/live2d/study-companion/layers-imagegen'),
    projectRoot: resolvedProjectRoot,
  });
  const sourcePoseCandidateDirectoryUnexpectedPngs = await createSourcePoseCandidateDirectoryUnexpectedPngs({
    projectRoot: resolvedProjectRoot,
  });
  const cleanBaseCandidateDirectoryCount = await countImmediateDirectories(
    path.join(resolvedProjectRoot, CLEAN_BASE_EDIT_CANDIDATE_DIRECTORY),
  );
  const orphanImagegenPngs = imagegenPngs
    .filter((pngRecord) => !manifestImagegenReferencePaths.has(pngRecord.projectRelativePath))
    .map(stripInternalFilePath);
  const plannedFileOperations = orphanImagegenPngs.map(createOrphanImagegenArchiveOperation);
  const assetDirectories = await Promise.all(
    ASSET_DIRECTORY_DEFINITIONS.map((assetDirectoryDefinition) =>
      createAssetDirectoryReport({
        assetDirectoryDefinition,
        projectRoot: resolvedProjectRoot,
      }),
    ),
  );
  const productionDirectory = assetDirectories.find((assetDirectory) => assetDirectory.id === 'production');

  return {
    schemaVersion: 1,
    generatedAt,
    mode: 'dry-run',
    destructiveActionsAllowed: false,
    plannedFileOperations,
    summary: {
      runtimeRenderableItemCount: runtimeRenderableItems.length,
      productionReadyItemCount: productionReadyItemIds.size,
      readinessBlockedRuntimeRenderableItemCount: runtimeRenderableItems.filter((item) =>
        productionBlockedItemIds.has(item.itemId),
      ).length,
      productionPngCount: productionDirectory?.pngCount ?? 0,
      blockedProductionItemCount: blockedProductionItems.length,
      imagegenManifestReferenceCount: draftManifestReferences.length,
      orphanImagegenPngCount: orphanImagegenPngs.length,
      sourcePoseCandidateUnexpectedPngCount: sourcePoseCandidateDirectoryUnexpectedPngs.length,
      cleanBaseCandidateDirectoryCount,
      plannedFileOperationCount: plannedFileOperations.length,
      evidenceDirectoryCount: assetDirectories.filter((assetDirectory) =>
        assetDirectory.cleanupPolicy === 'archive-only' && assetDirectory.exists,
      ).length,
    },
    runtimeRenderableItems,
    blockedProductionItems,
    draftManifestReferences,
    orphanImagegenPngs,
    sourcePoseCandidateDirectoryUnexpectedPngs,
    assetDirectories,
    cleanupClasses: createCleanupClasses(),
  };
}

function createOrphanImagegenArchiveOperation(orphanImagegenPng) {
  return {
    operation: 'move',
    sourcePath: orphanImagegenPng.projectRelativePath,
    targetPath: `${PUBLIC_IMAGEGEN_ORPHAN_ARCHIVE_DIRECTORY}/${orphanImagegenPng.projectRelativePath}`,
    cleanupPolicy: 'archive-only',
    reason: 'archive orphan imagegen draft PNG outside the public runtime asset tree',
    sha256: orphanImagegenPng.sha256,
    destructiveAction: false,
    executeByDefault: false,
  };
}

async function loadJsonFileIfExists(filePath, fallbackValue) {
  if (!await existsAsync(filePath)) {
    return fallbackValue;
  }

  return JSON.parse(await readFile(filePath, 'utf8'));
}

function createStringSet(value) {
  if (!Array.isArray(value)) {
    return new Set();
  }

  return new Set(value.filter((item) => typeof item === 'string' && item.length > 0));
}

function createRuntimeRenderableItems({ manifestItems, projectRoot }) {
  return manifestItems
    .filter((manifestItem) =>
      manifestItem.sourceMode === 'production-png'
      && manifestItem.approvalStatus === 'approved'
      && manifestItem.approvedForMixAndMatch === true
      && getItemImagePatterns(manifestItem).every((imagePattern) =>
        imagePattern.startsWith(PRODUCTION_LAYER_PATH_SEGMENT),
      ),
    )
    .map((manifestItem) => createManifestItemPathReport({ manifestItem, projectRoot }));
}

function createBlockedProductionItems({ manifestItems, projectRoot }) {
  return manifestItems
    .filter((manifestItem) =>
      manifestItem.sourceMode === 'production-png'
      && manifestItem.approvalStatus !== 'approved',
    )
    .map((manifestItem) => createManifestItemPathReport({ manifestItem, projectRoot }));
}

function createManifestItemPathReport({ manifestItem, projectRoot }) {
  const imagePatterns = getItemImagePatterns(manifestItem);
  const expandedPaths = imagePatterns.flatMap(expandPosePattern);
  const localPaths = expandedPaths.map((publicPath) =>
    publicAssetPathToLocalPath({ projectRoot, publicPath }),
  );

  return {
    itemId: String(manifestItem.id),
    slot: String(manifestItem.slot),
    sourceMode: manifestItem.sourceMode ?? null,
    approvalStatus: manifestItem.approvalStatus ?? null,
    approvedForMixAndMatch: manifestItem.approvedForMixAndMatch === true,
    imagePatterns,
    missingFiles: localPaths
      .filter((localPath) => !existsSyncSafe(localPath))
      .map((localPath) => normalizeProjectRelativePath(localPath, projectRoot)),
  };
}

function createDraftManifestReferences(manifestItems) {
  return manifestItems
    .filter((manifestItem) =>
      manifestItem.sourceMode !== 'production-png'
      || getItemImagePatterns(manifestItem).some((imagePattern) =>
        imagePattern.includes(IMAGEGEN_LAYER_PATH_SEGMENT),
      ),
    )
    .map((manifestItem) => ({
      itemId: String(manifestItem.id),
      slot: String(manifestItem.slot),
      sourceMode: manifestItem.sourceMode ?? null,
      approvalStatus: manifestItem.approvalStatus ?? null,
      approvedForMixAndMatch: manifestItem.approvedForMixAndMatch === true,
      imagePatterns: getItemImagePatterns(manifestItem),
      cleanupPolicy: 'archive-only',
      reason: 'draft-or-imagegen-reference-not-runtime-renderable',
    }));
}

async function createAssetDirectoryReport({ assetDirectoryDefinition, projectRoot }) {
  const directoryPath = path.join(projectRoot, assetDirectoryDefinition.projectRelativePath);
  const exists = await existsAsync(directoryPath);
  const pngRecords = exists
    ? await collectPngRecords({ directoryPath, projectRoot })
    : [];

  return {
    ...assetDirectoryDefinition,
    exists,
    pngCount: pngRecords.length,
    samplePngs: pngRecords.slice(0, 8).map(stripInternalFilePath),
  };
}

async function createSourcePoseCandidateDirectoryUnexpectedPngs({ projectRoot }) {
  const directoryPath = path.join(projectRoot, SOURCE_POSE_REGENERATION_CANDIDATE_DIRECTORY);
  const pngRecords = await collectPngRecords({ directoryPath, projectRoot });

  return pngRecords
    .filter((pngRecord) => !isCanonicalSourcePoseCandidatePng(pngRecord.projectRelativePath))
    .map((pngRecord) => ({
      ...stripInternalFilePath(pngRecord),
      cleanupPolicy: 'move-to-review-evidence-or-delete-after-source-copy',
      reason: 'source-pose-regeneration-candidates should contain only canonical q-companion-<pose>.png target files',
    }));
}

function isCanonicalSourcePoseCandidatePng(projectRelativePath) {
  const normalizedPath = projectRelativePath.replace(/\\/gu, '/');
  const fileName = path.posix.basename(normalizedPath);

  return REQUIRED_POSES.some((pose) => fileName === `q-companion-${pose}.png`);
}

function createCleanupClasses() {
  return [
    {
      classId: 'runtime-production',
      cleanupPolicy: 'preserve',
      description: 'Approved production PNG layers may be rendered by the current runtime.',
    },
    {
      classId: 'draft-imagegen',
      cleanupPolicy: 'archive-only',
      description: 'Generated draft candidates and rejected imagegen outputs are evidence, not runtime assets.',
    },
    {
      classId: 'visual-candidate-review-evidence',
      cleanupPolicy: 'archive-only',
      description: 'Viewport screenshots, contact sheets, and visual candidate evidence are not runtime assets.',
    },
    {
      classId: 'photoshop-review',
      cleanupPolicy: 'archive-only',
      description: 'Photoshop workbench outputs preserve visual review decisions and regeneration evidence.',
    },
    {
      classId: 'photoshop-source-pixel-mask',
      cleanupPolicy: 'archive-only',
      description: 'Photoshop source-pixel workbench files prove mask-based deletion evidence and are not runtime assets.',
    },
    {
      classId: 'clean-base-candidate-evidence',
      cleanupPolicy: 'archive-only',
      description: 'Clean-base image edit candidates and failed Photoshop/native/local attempts are evidence, not runtime assets.',
    },
    {
      classId: 'legacy-reference',
      cleanupPolicy: 'report-only',
      description: 'Legacy or canonical layers need a separate reference audit before removal.',
    },
    {
      classId: 'source-pose-regeneration-candidate-targets',
      cleanupPolicy: 'report-only',
      description: 'Only canonical q-companion-<pose>.png files belong in the source-pose candidate target root.',
    },
    {
      classId: 'source-pose-geometry-diagnostic-evidence',
      cleanupPolicy: 'archive-only',
      description: 'Source-pose geometry diagnostic contact sheets and reports are review evidence, not candidate targets.',
    },
  ];
}

function getItemImagePatterns(manifestItem) {
  const parts = Array.isArray(manifestItem.parts) ? manifestItem.parts.filter(isObjectRecord) : [];

  return parts
    .map((part) => part.imagePattern)
    .filter((imagePattern) => typeof imagePattern === 'string' && imagePattern.length > 0);
}

function expandPosePattern(imagePattern) {
  if (!imagePattern.includes('{pose}')) {
    return [imagePattern];
  }

  return REQUIRED_POSES.map((pose) => imagePattern.replace('{pose}', pose));
}

async function collectPngRecords({ directoryPath, projectRoot }) {
  if (!await existsAsync(directoryPath)) {
    return [];
  }

  const directoryEntries = await readdir(directoryPath, { withFileTypes: true });
  const records = [];

  for (const directoryEntry of directoryEntries) {
    const entryPath = path.join(directoryPath, directoryEntry.name);
    if (directoryEntry.isDirectory()) {
      records.push(...await collectPngRecords({ directoryPath: entryPath, projectRoot }));
    } else if (directoryEntry.isFile() && directoryEntry.name.toLowerCase().endsWith('.png')) {
      records.push(await createPngRecord({ filePath: entryPath, projectRoot }));
    }
  }

  return records.sort((leftRecord, rightRecord) =>
    leftRecord.projectRelativePath.localeCompare(rightRecord.projectRelativePath),
  );
}

async function countImmediateDirectories(directoryPath) {
  if (!await existsAsync(directoryPath)) {
    return 0;
  }

  const directoryEntries = await readdir(directoryPath, { withFileTypes: true });

  return directoryEntries.filter((directoryEntry) => directoryEntry.isDirectory()).length;
}

async function createPngRecord({ filePath, projectRoot }) {
  const fileBuffer = await readFile(filePath);

  return {
    filePath,
    projectRelativePath: normalizeProjectRelativePath(filePath, projectRoot),
    sha256: `sha256:${createHash('sha256').update(fileBuffer).digest('hex')}`,
    ...readPngHeader(fileBuffer),
  };
}

function readPngHeader(fileBuffer) {
  try {
    if (fileBuffer.subarray(0, 8).toString('hex') !== PNG_SIGNATURE_HEX) {
      throw new Error('missing-png-signature');
    }

    const ihdrLength = fileBuffer.readUInt32BE(8);
    const ihdrType = fileBuffer.subarray(12, 16).toString('ascii');
    if (ihdrLength !== 13 || ihdrType !== PNG_IHDR_CHUNK_TYPE) {
      throw new Error('invalid-ihdr-chunk');
    }

    const width = fileBuffer.readUInt32BE(16);
    const height = fileBuffer.readUInt32BE(20);
    const bitDepth = fileBuffer[24] ?? 0;
    const colorType = fileBuffer[25] ?? -1;

    return {
      width,
      height,
      bitDepth,
      colorType,
      hasAlpha: PNG_COLOR_TYPES_WITH_ALPHA.has(colorType),
      metadataError: null,
    };
  } catch (error) {
    assert(error instanceof Error);
    return {
      width: null,
      height: null,
      bitDepth: null,
      colorType: null,
      hasAlpha: false,
      metadataError: error.message,
    };
  }
}

function publicAssetPathToLocalPath({ projectRoot, publicPath }) {
  if (!publicPath.startsWith(COMPANION_PUBLIC_ROOT)) {
    throw new Error(`unsupported companion asset path: ${publicPath}`);
  }

  return path.join(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\//u, ''));
}

function stripInternalFilePath(pngRecord) {
  const { filePath: _filePath, ...publicRecord } = pngRecord;
  return publicRecord;
}

async function existsAsync(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

function existsSyncSafe(filePath) {
  return existsSync(filePath);
}

function normalizeProjectRelativePath(filePath, projectRoot = PROJECT_ROOT) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function resolveProjectInputPath(projectRoot, inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function isObjectRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--manifest') {
      options.manifestPath = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const report = await createCompanionAssetCleanupReport({
    manifestPath: cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH,
  });
  const reportJson = `${JSON.stringify(report, null, 2)}\n`;

  if (cliOptions.outputPath) {
    const outputPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.outputPath);
    await writeFile(outputPath, reportJson, 'utf8');
  }

  console.log(reportJson);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
} else {
  process.exitCode = process.exitCode ?? SUCCESS_EXIT_CODE;
}
