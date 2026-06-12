import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(SCRIPT_DIRECTORY, '..');
const WEB_DIST_CANDIDATES = [
  resolve(PROJECT_ROOT, 'apps/web/dist'),
  resolve(process.cwd(), 'dist'),
];
const BUILD_INFO_FILE_NAME = 'version.json';
const PACKAGE_JSON_FILE = resolve(PROJECT_ROOT, 'package.json');
const RELEASE_NOTES_FILE = resolve(PROJECT_ROOT, 'docs/current-release-notes.md');
const BUILD_VERSION_ENVIRONMENT_KEY = 'XQQ_STUDY_BUILD_VERSION';
const RELEASE_NOTES_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_NOTES';
const BUILD_NUMBER_ENVIRONMENT_KEY = 'BUILD_NUMBER';
const CI_COMMIT_ID_ENVIRONMENT_KEY = 'CI_COMMIT_ID';
const CI_COMMIT_SHA_ENVIRONMENT_KEY = 'CI_COMMIT_SHA';
const CI_COMMIT_REF_NAME_ENVIRONMENT_KEY = 'CI_COMMIT_REF_NAME';
const CI_COMMIT_TITLE_ENVIRONMENT_KEY = 'CI_COMMIT_TITLE';
const PIPELINE_ID_ENVIRONMENT_KEY = 'PIPELINE_ID';
const PIPELINE_NAME_ENVIRONMENT_KEY = 'PIPELINE_NAME';
const BUILD_JOB_ID_ENVIRONMENT_KEY = 'BUILD_JOB_ID';
const LOCAL_BUILD_VERSION = 'local-dev';

const webDistDirectory = WEB_DIST_CANDIDATES.find((candidatePath) => existsSync(candidatePath))
  ?? WEB_DIST_CANDIDATES[0];
const buildInfoFilePath = join(webDistDirectory, BUILD_INFO_FILE_NAME);

mkdirSync(webDistDirectory, { recursive: true });

const buildInfo = {
  version: resolveBuildVersion(),
  appVersion: readPackageVersion(),
  buildNumber: readEnvironmentValue(BUILD_NUMBER_ENVIRONMENT_KEY),
  commitId: readEnvironmentValue(CI_COMMIT_ID_ENVIRONMENT_KEY),
  commitSha: readEnvironmentValue(CI_COMMIT_SHA_ENVIRONMENT_KEY),
  commitTitle: readEnvironmentValue(CI_COMMIT_TITLE_ENVIRONMENT_KEY),
  branch: readEnvironmentValue(CI_COMMIT_REF_NAME_ENVIRONMENT_KEY),
  pipelineId: readEnvironmentValue(PIPELINE_ID_ENVIRONMENT_KEY),
  pipelineName: readEnvironmentValue(PIPELINE_NAME_ENVIRONMENT_KEY),
  buildJobId: readEnvironmentValue(BUILD_JOB_ID_ENVIRONMENT_KEY),
  builtAt: new Date().toISOString(),
  changes: resolveReleaseNotes(),
};

writeFileSync(buildInfoFilePath, `${JSON.stringify(buildInfo, null, 2)}\n`);
process.stdout.write(`Wrote build info to ${buildInfoFilePath}\n`);

function resolveBuildVersion() {
  return readEnvironmentValue(BUILD_VERSION_ENVIRONMENT_KEY)
    ?? readEnvironmentValue(BUILD_NUMBER_ENVIRONMENT_KEY)
    ?? LOCAL_BUILD_VERSION;
}

function readEnvironmentValue(environmentKey) {
  const environmentValue = process.env[environmentKey]?.trim();
  return environmentValue || undefined;
}

function readPackageVersion() {
  try {
    const packageJson = JSON.parse(readFileSync(PACKAGE_JSON_FILE, 'utf8'));
    return typeof packageJson.version === 'string' ? packageJson.version : undefined;
  } catch {
    return undefined;
  }
}

function resolveReleaseNotes() {
  const releaseNotesFromEnvironment = parseReleaseNotesText(
    readEnvironmentValue(RELEASE_NOTES_ENVIRONMENT_KEY) ?? '',
  );
  if (releaseNotesFromEnvironment.length > 0) {
    return releaseNotesFromEnvironment;
  }

  if (!existsSync(RELEASE_NOTES_FILE)) {
    return [];
  }

  return parseReleaseNotesText(readFileSync(RELEASE_NOTES_FILE, 'utf8'));
}

function parseReleaseNotesText(releaseNotesText) {
  return releaseNotesText
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- ') || line.startsWith('* '))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}
