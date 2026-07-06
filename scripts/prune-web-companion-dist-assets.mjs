import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const WEB_DIST_COMPANION_RELATIVE_PATH = path.join('apps', 'web', 'dist', 'live2d', 'study-companion');
const FORBIDDEN_DIST_DIRECTORY_NAMES = [
  'layers-imagegen',
  'layers-canonical',
  'layers',
  'layers-photoshop',
];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function pruneCompanionDistAssets({
  projectRoot = PROJECT_ROOT,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const companionDistRoot = path.join(resolvedProjectRoot, WEB_DIST_COMPANION_RELATIVE_PATH);
  const removedDirectories = [];
  const missingDirectories = [];

  for (const directoryName of FORBIDDEN_DIST_DIRECTORY_NAMES) {
    const directoryPath = resolveCompanionDistChildPath({
      companionDistRoot,
      directoryName,
    });
    const projectRelativePath = normalizeProjectRelativePath({
      projectRoot: resolvedProjectRoot,
      filePath: directoryPath,
    });

    if (!existsSync(directoryPath)) {
      missingDirectories.push(projectRelativePath);
      continue;
    }

    await rm(directoryPath, { recursive: true, force: true });
    removedDirectories.push(projectRelativePath);
  }

  return {
    generatedAt,
    mode: 'dist-prune',
    companionDistRoot: normalizeProjectRelativePath({
      projectRoot: resolvedProjectRoot,
      filePath: companionDistRoot,
    }),
    removedDirectories,
    missingDirectories,
    preservedRuntimeDirectories: [
      'base',
      'base-visible',
      'outfits',
      'layers-production',
      'masks',
    ],
  };
}

function resolveCompanionDistChildPath({ companionDistRoot, directoryName }) {
  if (!FORBIDDEN_DIST_DIRECTORY_NAMES.includes(directoryName)) {
    throw new Error(`unsupported companion dist prune directory: ${directoryName}`);
  }

  const resolvedCompanionDistRoot = path.resolve(companionDistRoot);
  const directoryPath = path.resolve(resolvedCompanionDistRoot, directoryName);

  if (!isPathInsideDirectory(directoryPath, resolvedCompanionDistRoot)) {
    throw new Error('companion dist prune path resolves outside dist root');
  }

  return directoryPath;
}

function normalizeProjectRelativePath({ projectRoot, filePath }) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

async function runCli() {
  const report = await pruneCompanionDistAssets();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
