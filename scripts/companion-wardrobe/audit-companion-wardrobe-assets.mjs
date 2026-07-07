import assert from 'node:assert/strict';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const AUDIT_OUTPUT_RELATIVE_PATH = 'docs/superpowers/audits/companion-dressup-v2-audit.json';
const AUDIT_OUTPUT_PATH = path.join(PROJECT_ROOT, ...AUDIT_OUTPUT_RELATIVE_PATH.split('/'));
const ASSET_ROOTS = [
  'apps/web/public/live2d/study-companion/layers-imagegen',
  'apps/web/public/live2d/study-companion/outfits',
];
const PNG_EXTENSION = '.png';
const AUDIT_VERSION = 1;
const PRODUCTION_APPROVAL_NONE = 'none';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionWardrobeAssetAudit() {
  const assets = await collectPngAssets();

  return {
    version: AUDIT_VERSION,
    generatedAt: new Date().toISOString(),
    productionApproval: PRODUCTION_APPROVAL_NONE,
    scope: {
      assetRoots: ASSET_ROOTS,
    },
    summary: {
      pngCount: assets.length,
      totalBytes: assets.reduce((totalBytes, asset) => totalBytes + asset.byteSize, 0),
    },
    assets,
  };
}

export async function writeCompanionWardrobeAssetAudit() {
  const audit = await createCompanionWardrobeAssetAudit();

  await mkdir(path.dirname(AUDIT_OUTPUT_PATH), { recursive: true });
  await writeFile(AUDIT_OUTPUT_PATH, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');

  return audit;
}

async function collectPngAssets() {
  const assetLists = await Promise.all(
    ASSET_ROOTS.map(async (assetRoot) => {
      const absoluteAssetRoot = path.join(PROJECT_ROOT, ...assetRoot.split('/'));
      const pngFilePaths = await listPngFiles(absoluteAssetRoot);

      return Promise.all(
        pngFilePaths.map(async (pngFilePath) => {
          const pngFileStat = await stat(pngFilePath);

          return {
            path: normalizeProjectRelativePath(pngFilePath),
            byteSize: pngFileStat.size,
          };
        }),
      );
    }),
  );

  return assetLists.flat().sort((leftAsset, rightAsset) => compareAsciiStrings(leftAsset.path, rightAsset.path));
}

async function listPngFiles(directoryPath) {
  const directoryEntries = await readdir(directoryPath, { withFileTypes: true });
  const pngFilePaths = [];

  for (const directoryEntry of directoryEntries.sort((leftEntry, rightEntry) =>
    compareAsciiStrings(leftEntry.name, rightEntry.name),
  )) {
    const entryPath = path.join(directoryPath, directoryEntry.name);

    if (directoryEntry.isDirectory()) {
      pngFilePaths.push(...(await listPngFiles(entryPath)));
      continue;
    }

    if (directoryEntry.isFile() && directoryEntry.name.toLowerCase().endsWith(PNG_EXTENSION)) {
      pngFilePaths.push(entryPath);
    }
  }

  return pngFilePaths;
}

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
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

async function runCli() {
  const audit = await writeCompanionWardrobeAssetAudit();

  console.log(
    `Companion wardrobe asset audit wrote ${audit.summary.pngCount} PNG assets (${audit.summary.totalBytes} bytes)`,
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
