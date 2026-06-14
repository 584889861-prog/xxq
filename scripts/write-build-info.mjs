import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
const APP_VERSION_ENVIRONMENT_KEY = 'XQQ_STUDY_APP_VERSION';
const RELEASE_NOTES_ENVIRONMENT_KEY = 'XQQ_STUDY_RELEASE_NOTES';
const GIT_LOG_RANGE_ENVIRONMENT_KEY = 'XQQ_STUDY_GIT_LOG_RANGE';
const GIT_LOG_LIMIT_ENVIRONMENT_KEY = 'XQQ_STUDY_GIT_LOG_LIMIT';
const BUILD_NUMBER_ENVIRONMENT_KEY = 'BUILD_NUMBER';
const CI_COMMIT_ID_ENVIRONMENT_KEY = 'CI_COMMIT_ID';
const CI_COMMIT_SHA_ENVIRONMENT_KEY = 'CI_COMMIT_SHA';
const CI_COMMIT_BEFORE_SHA_ENVIRONMENT_KEY = 'CI_COMMIT_BEFORE_SHA';
const CI_COMMIT_REF_NAME_ENVIRONMENT_KEY = 'CI_COMMIT_REF_NAME';
const CI_COMMIT_TITLE_ENVIRONMENT_KEY = 'CI_COMMIT_TITLE';
const PIPELINE_ID_ENVIRONMENT_KEY = 'PIPELINE_ID';
const PIPELINE_NAME_ENVIRONMENT_KEY = 'PIPELINE_NAME';
const BUILD_JOB_ID_ENVIRONMENT_KEY = 'BUILD_JOB_ID';
const CI_JOB_ID_ENVIRONMENT_KEY = 'CI_JOB_ID';
const CI_PIPELINE_IID_ENVIRONMENT_KEY = 'CI_PIPELINE_IID';
const CI_PIPELINE_ID_ENVIRONMENT_KEY = 'CI_PIPELINE_ID';
const GITHUB_RUN_NUMBER_ENVIRONMENT_KEY = 'GITHUB_RUN_NUMBER';
const GITHUB_RUN_ID_ENVIRONMENT_KEY = 'GITHUB_RUN_ID';
const BUILD_ID_ENVIRONMENT_KEY = 'BUILD_ID';
const AZURE_BUILD_ID_ENVIRONMENT_KEY = 'BUILD_BUILDID';
const BUILD_NUMBER_ENVIRONMENT_KEYS = [
  BUILD_NUMBER_ENVIRONMENT_KEY,
  CI_PIPELINE_IID_ENVIRONMENT_KEY,
  CI_PIPELINE_ID_ENVIRONMENT_KEY,
  GITHUB_RUN_NUMBER_ENVIRONMENT_KEY,
  GITHUB_RUN_ID_ENVIRONMENT_KEY,
  BUILD_ID_ENVIRONMENT_KEY,
  AZURE_BUILD_ID_ENVIRONMENT_KEY,
];
const DEFAULT_GIT_LOG_LIMIT = 8;
const GIT_FIELD_SEPARATOR = '\x1f';
const GIT_RECORD_SEPARATOR = '\x1e';

const webDistDirectory = WEB_DIST_CANDIDATES.find((candidatePath) => existsSync(candidatePath))
  ?? WEB_DIST_CANDIDATES[0];
const buildInfoFilePath = join(webDistDirectory, BUILD_INFO_FILE_NAME);

mkdirSync(webDistDirectory, { recursive: true });

const packageVersion = readPackageVersion();
const buildNumber = resolveBuildNumber();
const gitCommits = resolveGitCommits();
const buildInfo = {
  version: resolveBuildVersion(buildNumber),
  appVersion: resolveAppVersion(packageVersion, buildNumber),
  baseAppVersion: packageVersion,
  buildNumber,
  commitId: readEnvironmentValue(CI_COMMIT_ID_ENVIRONMENT_KEY),
  commitSha: readEnvironmentValue(CI_COMMIT_SHA_ENVIRONMENT_KEY),
  commitTitle: readEnvironmentValue(CI_COMMIT_TITLE_ENVIRONMENT_KEY),
  branch: readEnvironmentValue(CI_COMMIT_REF_NAME_ENVIRONMENT_KEY),
  pipelineId: readEnvironmentValue(PIPELINE_ID_ENVIRONMENT_KEY)
    ?? readEnvironmentValue(CI_PIPELINE_ID_ENVIRONMENT_KEY),
  pipelineName: readEnvironmentValue(PIPELINE_NAME_ENVIRONMENT_KEY),
  buildJobId: readEnvironmentValue(BUILD_JOB_ID_ENVIRONMENT_KEY)
    ?? readEnvironmentValue(CI_JOB_ID_ENVIRONMENT_KEY),
  builtAt: new Date().toISOString(),
  commits: gitCommits,
  changes: resolveReleaseNotes(gitCommits),
};

writeFileSync(buildInfoFilePath, `${JSON.stringify(buildInfo, null, 2)}\n`);
process.stdout.write(`Wrote build info to ${buildInfoFilePath}\n`);

function resolveBuildVersion(resolvedBuildNumber) {
  return readEnvironmentValue(BUILD_VERSION_ENVIRONMENT_KEY)
    ?? formatBuildNumberVersion(resolvedBuildNumber)
    ?? formatTimestampBuildVersion(new Date());
}

function resolveAppVersion(resolvedPackageVersion, resolvedBuildNumber) {
  return readEnvironmentValue(APP_VERSION_ENVIRONMENT_KEY)
    ?? formatIncrementalAppVersion(resolvedPackageVersion, resolvedBuildNumber)
    ?? resolvedPackageVersion
    ?? formatTimestampBuildVersion(new Date());
}

function formatBuildNumberVersion(resolvedBuildNumber) {
  return resolvedBuildNumber ? `build.${resolvedBuildNumber}` : undefined;
}

function formatIncrementalAppVersion(resolvedPackageVersion, resolvedBuildNumber) {
  if (!resolvedBuildNumber) {
    return undefined;
  }

  const baseVersion = resolvedPackageVersion ?? '0.1.0';
  const versionParts = baseVersion.split('.');
  if (versionParts.length >= 2 && versionParts[0] && versionParts[1]) {
    return `${versionParts[0]}.${versionParts[1]}.${resolvedBuildNumber}`;
  }

  return `${baseVersion}.${resolvedBuildNumber}`;
}

function readEnvironmentValue(environmentKey) {
  const environmentValue = process.env[environmentKey]?.trim();
  return environmentValue || undefined;
}

function resolveBuildNumber() {
  for (const environmentKey of BUILD_NUMBER_ENVIRONMENT_KEYS) {
    const environmentBuildNumber = readEnvironmentValue(environmentKey);
    if (environmentBuildNumber) {
      return environmentBuildNumber;
    }
  }
  return undefined;
}

function readPackageVersion() {
  try {
    const packageJson = JSON.parse(readFileSync(PACKAGE_JSON_FILE, 'utf8'));
    return typeof packageJson.version === 'string' ? packageJson.version : undefined;
  } catch {
    return undefined;
  }
}

function resolveReleaseNotes(resolvedGitCommits) {
  const releaseNotesFromEnvironment = parseReleaseNotesText(
    readEnvironmentValue(RELEASE_NOTES_ENVIRONMENT_KEY) ?? '',
  );
  if (releaseNotesFromEnvironment.length > 0) {
    return releaseNotesFromEnvironment;
  }

  if (existsSync(RELEASE_NOTES_FILE)) {
    const releaseNotesFromFile = parseReleaseNotesText(readFileSync(RELEASE_NOTES_FILE, 'utf8'));
    if (releaseNotesFromFile.length > 0) {
      return releaseNotesFromFile;
    }
  }

  return resolvedGitCommits.map((commit) => formatCommitChange(commit));
}

function resolveGitCommits() {
  const commits = [
    readEnvironmentCommit(),
    ...readGitLogCommits(),
  ].filter(Boolean);

  const uniqueCommits = [];
  const seenKeys = new Set();
  for (const commit of commits) {
    const commitKey = commit.sha || commit.shortSha || commit.title;
    if (!commitKey || seenKeys.has(commitKey)) {
      continue;
    }

    seenKeys.add(commitKey);
    uniqueCommits.push(commit);
  }

  return uniqueCommits;
}

function readEnvironmentCommit() {
  const title = cleanCommitTitle(readEnvironmentValue(CI_COMMIT_TITLE_ENVIRONMENT_KEY) ?? '');
  const sha = readEnvironmentValue(CI_COMMIT_SHA_ENVIRONMENT_KEY);
  const shortSha = readEnvironmentValue(CI_COMMIT_ID_ENVIRONMENT_KEY) ?? shortenCommitSha(sha);
  if (!title && !sha && !shortSha) {
    return null;
  }

  return {
    sha,
    shortSha,
    title: title || '流水线提交',
    author: undefined,
    committedAt: undefined,
  };
}

function readGitLogCommits() {
  try {
    const gitLogArguments = createGitLogArguments();
    const gitLogOutput = execFileSync('git', gitLogArguments, {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return parseGitLogOutput(gitLogOutput);
  } catch {
    return [];
  }
}

function createGitLogArguments() {
  const gitLogLimit = resolveGitLogLimit();
  const gitLogRange = resolveGitLogRange();
  const argumentsList = [
    'log',
    `--max-count=${gitLogLimit}`,
    '--pretty=format:%H%x1f%h%x1f%s%x1f%an%x1f%cI%x1e',
  ];
  if (gitLogRange) {
    argumentsList.splice(1, 0, gitLogRange);
  }

  return argumentsList;
}

function resolveGitLogRange() {
  const configuredRange = readEnvironmentValue(GIT_LOG_RANGE_ENVIRONMENT_KEY);
  if (configuredRange) {
    return configuredRange;
  }

  const beforeSha = readEnvironmentValue(CI_COMMIT_BEFORE_SHA_ENVIRONMENT_KEY);
  const currentSha = readEnvironmentValue(CI_COMMIT_SHA_ENVIRONMENT_KEY);
  if (beforeSha && currentSha && !isZeroCommitSha(beforeSha)) {
    return `${beforeSha}..${currentSha}`;
  }

  return currentSha ? `${currentSha}^!` : undefined;
}

function resolveGitLogLimit() {
  const rawGitLogLimit = readEnvironmentValue(GIT_LOG_LIMIT_ENVIRONMENT_KEY);
  if (!rawGitLogLimit) {
    return DEFAULT_GIT_LOG_LIMIT;
  }

  const gitLogLimit = Number(rawGitLogLimit);
  if (!Number.isInteger(gitLogLimit) || gitLogLimit <= 0) {
    return DEFAULT_GIT_LOG_LIMIT;
  }

  return Math.min(gitLogLimit, 100);
}

function parseGitLogOutput(gitLogOutput) {
  return gitLogOutput
    .split(GIT_RECORD_SEPARATOR)
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [sha, shortSha, title, author, committedAt] = record.split(GIT_FIELD_SEPARATOR);
      return {
        sha: readNonEmptyText(sha),
        shortSha: readNonEmptyText(shortSha),
        title: cleanCommitTitle(title ?? ''),
        author: readNonEmptyText(author),
        committedAt: readNonEmptyText(committedAt),
      };
    })
    .filter((commit) => commit.title || commit.sha || commit.shortSha);
}

function formatCommitChange(commit) {
  const commitLabel = commit.shortSha ? `${commit.shortSha} ` : '';
  return `${commitLabel}${commit.title}`.trim();
}

function cleanCommitTitle(title) {
  return title
    .replace(/^`{3,}\s*/u, '')
    .replace(/\s*`{3,}$/u, '')
    .trim();
}

function shortenCommitSha(sha) {
  return sha ? sha.slice(0, 12) : undefined;
}

function isZeroCommitSha(value) {
  return /^0+$/u.test(value);
}

function formatTimestampBuildVersion(date) {
  const year = date.getFullYear();
  const month = padDatePart(date.getMonth() + 1);
  const day = padDatePart(date.getDate());
  const hour = padDatePart(date.getHours());
  const minute = padDatePart(date.getMinutes());
  const second = padDatePart(date.getSeconds());
  return `build.${year}${month}${day}-${hour}${minute}${second}`;
}

function padDatePart(value) {
  return String(value).padStart(2, '0');
}

function readNonEmptyText(value) {
  const text = value?.trim();
  return text || undefined;
}

function parseReleaseNotesText(releaseNotesText) {
  return releaseNotesText
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- ') || line.startsWith('* '))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}
