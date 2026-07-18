import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PROJECT_ROOT_ENVIRONMENT_KEY = 'XQQ_STUDY_PROJECT_ROOT';
const RELEASE_VERSION_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_VERSION';
const RELEASE_OUTPUT_DIR_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_OUTPUT_DIR';
const RELEASE_ARCHIVE_ENABLED_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_ARCHIVE_ENABLED';
const RELEASE_ARCHIVE_NAME_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_ARCHIVE_NAME';
const RELEASE_STAGING_ROOT_DIRECTORY_NAME = '.release-staging';
const RELEASE_MANIFEST_FILE_NAME = 'release-manifest.json';
const DISABLED_FLAG = 'false';
const SHELL_SCRIPT_EXTENSION = '.sh';
const WINDOWS_LINE_ENDING_PATTERN = /\r\n/g;
const AI_TRAINER_TEACHING_IMAGE_PATTERN = /^ai-trainer-q[0-9]{3}-teaching\.webp$/u;
const COMPILED_MANIFEST_RELATIVE_PATH = path.join(
  'data',
  'ai-trainer-content',
  'reports',
  'compiled-manifest.json',
);
const QUESTION_IMAGES_RELATIVE_PATH = path.join('data', 'raw', 'images');
const REQUIRED_RELEASE_PATHS = [
  'package.json',
  'package-lock.json',
  'apps/server/package.json',
  'apps/server/dist',
  'apps/web/package.json',
  'apps/web/dist',
  'data/classified/question-classification.json',
  'data/classified/ai-trainer-question-classification.json',
  'data/compiled/ai-trainer-structured-explanations.json',
  'data/ai-trainer-content/reports',
  'data/raw/ai_trainer_preliminary_500_questions.json',
  'data/raw/images',
  'docs/ai-trainer-answer-corrections.md',
  'packages/shared/package.json',
  'packages/shared/dist',
  'deploy',
];
const WEB_DIST_COMPANION_RELATIVE_PATH = path.join('apps', 'web', 'dist', 'live2d', 'study-companion');
const FORBIDDEN_COMPANION_DIST_DIRECTORY_NAMES = [
  'layers-imagegen',
  'layers-canonical',
  'layers',
  'layers-photoshop',
  'docs',
  'audits',
];
const IGNORED_DEPLOY_FILE_NAMES = new Set([
  RELEASE_STAGING_ROOT_DIRECTORY_NAME,
]);
const IGNORED_DEPLOY_FILE_EXTENSIONS = [
  '.tgz',
  '.tar.gz',
  '.zip',
];

try {
  const projectRoot = resolveProjectRoot();
  const releaseVersion = resolveReleaseVersion();
  const releaseOutputDirectory = resolveReleaseOutputDirectory(projectRoot);
  const archiveEnabled = isArchiveEnabled();
  const stagingDirectory = path.join(
    releaseOutputDirectory,
    RELEASE_STAGING_ROOT_DIRECTORY_NAME,
    releaseVersion,
  );
  const archiveFileName = resolveArchiveFileName(releaseVersion);
  const archivePath = path.join(releaseOutputDirectory, archiveFileName);

  assertRequiredPaths(projectRoot);
  assertNoForbiddenCompanionDistAssetDirectories(projectRoot);

  await rm(stagingDirectory, { force: true, recursive: true });
  await mkdir(stagingDirectory, { recursive: true });
  await copyReleasePaths(projectRoot, stagingDirectory);
  await pruneUnreviewedTeachingImages(stagingDirectory);

  const manifest = {
    releaseVersion,
    generatedAt: new Date().toISOString(),
    archiveEnabled,
    requiredPaths: REQUIRED_RELEASE_PATHS,
    sourceRoot: projectRoot,
    stagingDirectory,
    archivePath: archiveEnabled ? archivePath : undefined,
  };

  await writeFile(
    path.join(stagingDirectory, RELEASE_MANIFEST_FILE_NAME),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  if (archiveEnabled) {
    createArchive(stagingDirectory, archivePath);
    process.stdout.write(`Release archive: ${archivePath}\n`);
  }

  process.stdout.write(`Release staging directory: ${stagingDirectory}\n`);
} catch (error) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${errorMessage}\n`);
  process.exitCode = 1;
}

function resolveProjectRoot() {
  return path.resolve(readEnvironmentText(PROJECT_ROOT_ENVIRONMENT_KEY) ?? DEFAULT_PROJECT_ROOT);
}

function resolveReleaseOutputDirectory(projectRoot) {
  return path.resolve(
    readEnvironmentText(RELEASE_OUTPUT_DIR_ENVIRONMENT_KEY) ?? path.join(projectRoot, 'deploy'),
  );
}

function resolveReleaseVersion() {
  return readEnvironmentText(RELEASE_VERSION_ENVIRONMENT_KEY) ?? formatTimestampVersion(new Date());
}

function resolveArchiveFileName(releaseVersion) {
  return readEnvironmentText(RELEASE_ARCHIVE_NAME_ENVIRONMENT_KEY)
    ?? `xqq-study-deploy-${releaseVersion}.tgz`;
}

function isArchiveEnabled() {
  return readEnvironmentText(RELEASE_ARCHIVE_ENABLED_ENVIRONMENT_KEY) !== DISABLED_FLAG;
}

function readEnvironmentText(environmentKey) {
  const environmentValue = process.env[environmentKey]?.trim();
  return environmentValue || undefined;
}

function assertRequiredPaths(projectRoot) {
  const missingPaths = REQUIRED_RELEASE_PATHS.filter((relativePath) => {
    return !existsSync(path.join(projectRoot, relativePath));
  });

  if (missingPaths.length > 0) {
    throw new Error(`release artifact is missing required paths: ${missingPaths.join(', ')}`);
  }
}

function assertNoForbiddenCompanionDistAssetDirectories(projectRoot) {
  const companionDistDirectory = path.join(projectRoot, WEB_DIST_COMPANION_RELATIVE_PATH);
  const forbiddenDirectories = FORBIDDEN_COMPANION_DIST_DIRECTORY_NAMES
    .map((directoryName) => path.join(companionDistDirectory, directoryName))
    .filter((directoryPath) => existsSync(directoryPath));

  if (forbiddenDirectories.length > 0) {
    throw new Error(`release artifact contains forbidden companion dist asset directory: ${forbiddenDirectories.join(', ')}`);
  }
}

async function copyReleasePaths(projectRoot, stagingDirectory) {
  for (const relativePath of REQUIRED_RELEASE_PATHS) {
    const sourcePath = path.join(projectRoot, relativePath);
    const destinationPath = path.join(stagingDirectory, relativePath);
    await mkdir(path.dirname(destinationPath), { recursive: true });

    if (relativePath === 'deploy') {
      await copyDeployDirectory(sourcePath, destinationPath);
      continue;
    }

    await cp(sourcePath, destinationPath, { recursive: true });
  }
}

async function copyDeployDirectory(sourceDirectory, destinationDirectory) {
  await mkdir(destinationDirectory, { recursive: true });
  const deployEntries = await readdir(sourceDirectory, { withFileTypes: true });

  for (const deployEntry of deployEntries) {
    if (!shouldCopyDeployEntry(deployEntry.name)) {
      continue;
    }

    const sourceEntryPath = path.join(sourceDirectory, deployEntry.name);
    const destinationEntryPath = path.join(destinationDirectory, deployEntry.name);

    await cp(sourceEntryPath, destinationEntryPath, { recursive: deployEntry.isDirectory() });

    if (deployEntry.isFile() && deployEntry.name.endsWith(SHELL_SCRIPT_EXTENSION)) {
      await normalizeShellScriptLineEndings(destinationEntryPath);
    }
  }
}

async function pruneUnreviewedTeachingImages(stagingDirectory) {
  const compiledManifest = JSON.parse(await readFile(
    path.join(stagingDirectory, COMPILED_MANIFEST_RELATIVE_PATH),
    'utf8',
  ));
  if (!Array.isArray(compiledManifest?.teachingImages)) {
    throw new Error('compiled manifest is missing teaching image entries');
  }
  const reviewedTeachingImageFileNames = new Set();
  for (const teachingImage of compiledManifest.teachingImages) {
    const relativePath = teachingImage?.relativePath;
    const fileName = typeof relativePath === 'string' ? path.posix.basename(relativePath) : '';
    if (relativePath !== `data/raw/images/${fileName}`
      || !AI_TRAINER_TEACHING_IMAGE_PATTERN.test(fileName)) {
      throw new Error('compiled manifest contains an invalid teaching image path');
    }
    reviewedTeachingImageFileNames.add(fileName);
  }
  const questionImagesDirectory = path.join(stagingDirectory, QUESTION_IMAGES_RELATIVE_PATH);
  const imageEntries = await readdir(questionImagesDirectory, { withFileTypes: true });
  for (const imageEntry of imageEntries) {
    if (imageEntry.isFile()
      && AI_TRAINER_TEACHING_IMAGE_PATTERN.test(imageEntry.name)
      && !reviewedTeachingImageFileNames.has(imageEntry.name)) {
      await rm(path.join(questionImagesDirectory, imageEntry.name), { force: true });
    }
  }
}

async function normalizeShellScriptLineEndings(scriptPath) {
  const scriptContent = await readFile(scriptPath, 'utf8');
  const normalizedScriptContent = scriptContent.replace(WINDOWS_LINE_ENDING_PATTERN, '\n');
  if (normalizedScriptContent !== scriptContent) {
    await writeFile(scriptPath, normalizedScriptContent);
  }
}

function shouldCopyDeployEntry(entryName) {
  if (IGNORED_DEPLOY_FILE_NAMES.has(entryName)) {
    return false;
  }

  return !IGNORED_DEPLOY_FILE_EXTENSIONS.some((extension) => entryName.endsWith(extension));
}

function createArchive(stagingDirectory, archivePath) {
  execFileSync('tar', ['-czf', archivePath, '-C', stagingDirectory, '.'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function formatTimestampVersion(date) {
  const year = date.getFullYear();
  const month = padDatePart(date.getMonth() + 1);
  const day = padDatePart(date.getDate());
  const hour = padDatePart(date.getHours());
  const minute = padDatePart(date.getMinutes());
  const second = padDatePart(date.getSeconds());
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

function padDatePart(value) {
  return String(value).padStart(2, '0');
}
