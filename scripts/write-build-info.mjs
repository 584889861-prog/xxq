import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const WEB_DIST_CANDIDATES = [
  resolve(process.cwd(), 'apps/web/dist'),
  resolve(process.cwd(), 'dist'),
];
const BUILD_INFO_FILE_NAME = 'version.json';
const BUILD_VERSION_ENVIRONMENT_KEY = 'XQQ_STUDY_BUILD_VERSION';
const BUILD_NUMBER_ENVIRONMENT_KEY = 'BUILD_NUMBER';
const CI_COMMIT_ID_ENVIRONMENT_KEY = 'CI_COMMIT_ID';
const CI_COMMIT_SHA_ENVIRONMENT_KEY = 'CI_COMMIT_SHA';
const CI_COMMIT_REF_NAME_ENVIRONMENT_KEY = 'CI_COMMIT_REF_NAME';
const PIPELINE_ID_ENVIRONMENT_KEY = 'PIPELINE_ID';
const BUILD_JOB_ID_ENVIRONMENT_KEY = 'BUILD_JOB_ID';
const LOCAL_BUILD_VERSION = 'local-dev';

const webDistDirectory = WEB_DIST_CANDIDATES.find((candidatePath) => existsSync(candidatePath))
  ?? WEB_DIST_CANDIDATES[0];
const buildInfoFilePath = join(webDistDirectory, BUILD_INFO_FILE_NAME);

mkdirSync(webDistDirectory, { recursive: true });

const buildInfo = {
  version: resolveBuildVersion(),
  buildNumber: readEnvironmentValue(BUILD_NUMBER_ENVIRONMENT_KEY),
  commitId: readEnvironmentValue(CI_COMMIT_ID_ENVIRONMENT_KEY),
  commitSha: readEnvironmentValue(CI_COMMIT_SHA_ENVIRONMENT_KEY),
  branch: readEnvironmentValue(CI_COMMIT_REF_NAME_ENVIRONMENT_KEY),
  pipelineId: readEnvironmentValue(PIPELINE_ID_ENVIRONMENT_KEY),
  buildJobId: readEnvironmentValue(BUILD_JOB_ID_ENVIRONMENT_KEY),
  builtAt: new Date().toISOString(),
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
