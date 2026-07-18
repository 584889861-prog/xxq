import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { defineConfig } from 'umi';

const DEFAULT_API_PROXY_TARGET = 'http://127.0.0.1:3001';
const API_PROXY_TARGET_ENV_NAME = 'XQQ_STUDY_API_PROXY_TARGET';
const API_PROXY_TARGET = resolveApiProxyTarget();
const APP_ROUTE_COMPONENT = '@/pages/AppPage';
const PRODUCT_BROWSER_TITLE = '人工智能训练师刷题';
const APP_BOOT_LOADING_STYLE = readBootLoadingStyle();
const BUILD_VERSION_ENV_NAME = 'XQQ_STUDY_BUILD_VERSION';
const APP_VERSION_ENV_NAME = 'XQQ_STUDY_APP_VERSION';
const BUILD_NUMBER_ENV_NAME = 'BUILD_NUMBER';
const CI_PIPELINE_IID_ENV_NAME = 'CI_PIPELINE_IID';
const CI_PIPELINE_ID_ENV_NAME = 'CI_PIPELINE_ID';
const GITHUB_RUN_NUMBER_ENV_NAME = 'GITHUB_RUN_NUMBER';
const GITHUB_RUN_ID_ENV_NAME = 'GITHUB_RUN_ID';
const BUILD_ID_ENV_NAME = 'BUILD_ID';
const AZURE_BUILD_ID_ENV_NAME = 'BUILD_BUILDID';
const CI_COMMIT_ID_ENV_NAME = 'CI_COMMIT_ID';
const CI_COMMIT_SHA_ENV_NAME = 'CI_COMMIT_SHA';
const CI_COMMIT_REF_NAME_ENV_NAME = 'CI_COMMIT_REF_NAME';
const CI_COMMIT_TITLE_ENV_NAME = 'CI_COMMIT_TITLE';
const BUILD_METADATA_COMMAND_TIMEOUT_MS = 2_000;
const BUILD_NUMBER_ENV_NAMES = [
  BUILD_NUMBER_ENV_NAME,
  CI_PIPELINE_IID_ENV_NAME,
  CI_PIPELINE_ID_ENV_NAME,
  GITHUB_RUN_NUMBER_ENV_NAME,
  GITHUB_RUN_ID_ENV_NAME,
  BUILD_ID_ENV_NAME,
  AZURE_BUILD_ID_ENV_NAME,
] as const;
const APP_BUILD_VERSION = resolveAppBuildVersion();
const APP_VERSION = resolveAppVersion();
const APP_BUILD_METADATA = resolveAppBuildMetadata();
const APP_FAVICON_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMxNTM1NWYiLz48cGF0aCBkPSJNMTUgMThoMzR2N0gxNXpNMTUgMzBoMjR2N0gxNXpNMTUgNDJoMzR2N0gxNXoiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSI0NyIgY3k9IjM0IiByPSI4IiBmaWxsPSIjMzZkMzk5Ii8+PC9zdmc+';

export default defineConfig({
  npmClient: 'npm',
  title: PRODUCT_BROWSER_TITLE,
  history: { type: 'browser' },
  esbuildMinifyIIFE: true,
  hash: true,
  codeSplitting: {
    jsStrategy: 'granularChunks',
  },
  favicons: [APP_FAVICON_DATA_URL],
  define: {
    XQQ_STUDY_BUILD_VERSION: JSON.stringify(APP_BUILD_VERSION),
    XQQ_STUDY_APP_VERSION: JSON.stringify(APP_VERSION),
    XQQ_STUDY_BUILT_AT: JSON.stringify(APP_BUILD_METADATA.builtAt),
    XQQ_STUDY_BRANCH: JSON.stringify(APP_BUILD_METADATA.branch),
    XQQ_STUDY_COMMIT_SHA: JSON.stringify(APP_BUILD_METADATA.commitSha),
    XQQ_STUDY_COMMIT_ID: JSON.stringify(APP_BUILD_METADATA.commitId),
    XQQ_STUDY_COMMIT_TITLE: JSON.stringify(APP_BUILD_METADATA.commitTitle),
  },
  styles: [APP_BOOT_LOADING_STYLE],
  proxy: {
    '/api': {
      target: API_PROXY_TARGET,
      changeOrigin: true,
    },
    '/question-images': {
      target: API_PROXY_TARGET,
      changeOrigin: true,
    },
  },
  routes: [
    { path: '*', component: APP_ROUTE_COMPONENT },
  ],
});

function resolveAppBuildVersion(): string {
  const configuredBuildVersion = process.env[BUILD_VERSION_ENV_NAME]?.trim();
  if (configuredBuildVersion) {
    return configuredBuildVersion;
  }

  const buildNumber = resolveBuildNumber();
  if (buildNumber) {
    return `build.${buildNumber}`;
  }

  return formatBuildVersion(new Date());
}

function resolveAppVersion(): string {
  const configuredAppVersion = process.env[APP_VERSION_ENV_NAME]?.trim();
  if (configuredAppVersion) {
    return configuredAppVersion;
  }

  const packageVersion = readPackageVersion();
  const buildNumber = resolveBuildNumber();
  if (buildNumber) {
    return formatIncrementalAppVersion(packageVersion, buildNumber);
  }

  return packageVersion ?? APP_BUILD_VERSION;
}

function resolveAppBuildMetadata(): {
  builtAt: string;
  branch?: string;
  commitSha?: string;
  commitId?: string;
  commitTitle?: string;
} {
  const commitSha = readEnvironmentText(CI_COMMIT_SHA_ENV_NAME) ?? readGitText(['rev-parse', 'HEAD']);
  return {
    builtAt: new Date().toISOString(),
    branch: readEnvironmentText(CI_COMMIT_REF_NAME_ENV_NAME) ?? readGitText(['rev-parse', '--abbrev-ref', 'HEAD']),
    commitSha,
    commitId: readEnvironmentText(CI_COMMIT_ID_ENV_NAME) ?? shortenCommitSha(commitSha),
    commitTitle: readEnvironmentText(CI_COMMIT_TITLE_ENV_NAME) ?? readGitText(['log', '-1', '--pretty=%s']),
  };
}

function formatIncrementalAppVersion(packageVersion: string | undefined, buildNumber: string): string {
  const baseVersion = packageVersion ?? '0.1.0';
  const versionParts = baseVersion.split('.');
  if (versionParts.length >= 2 && versionParts[0] && versionParts[1]) {
    return `${versionParts[0]}.${versionParts[1]}.${buildNumber}`;
  }

  return `${baseVersion}.${buildNumber}`;
}

function readPackageVersion(): string | undefined {
  const packageJsonPathCandidates = [
    resolve(process.cwd(), 'package.json'),
    resolve(process.cwd(), '..', '..', 'package.json'),
  ];
  const packageJsonPath = packageJsonPathCandidates.find((candidatePath) => existsSync(candidatePath));
  if (!packageJsonPath) {
    return undefined;
  }

  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: unknown };
    return typeof packageJson.version === 'string' && packageJson.version.trim()
      ? packageJson.version.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function readEnvironmentText(environmentKey: string): string | undefined {
  const environmentValue = process.env[environmentKey]?.trim();
  return environmentValue || undefined;
}

function resolveBuildNumber(): string | undefined {
  for (const environmentKey of BUILD_NUMBER_ENV_NAMES) {
    const buildNumber = readEnvironmentText(environmentKey);
    if (buildNumber) {
      return buildNumber;
    }
  }
  return undefined;
}

function readGitText(args: string[]): string | undefined {
  try {
    const gitOutput = execFileSync('git', args, {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: BUILD_METADATA_COMMAND_TIMEOUT_MS,
    });
    const trimmedGitOutput = gitOutput.trim();
    return trimmedGitOutput || undefined;
  } catch {
    return undefined;
  }
}

function shortenCommitSha(commitSha?: string): string | undefined {
  return commitSha ? commitSha.slice(0, 12) : undefined;
}

function resolveApiProxyTarget(): string {
  const configuredProxyTarget = process.env[API_PROXY_TARGET_ENV_NAME]?.trim();
  return configuredProxyTarget || DEFAULT_API_PROXY_TARGET;
}

function formatBuildVersion(date: Date): string {
  const year = date.getFullYear();
  const month = padDatePart(date.getMonth() + 1);
  const day = padDatePart(date.getDate());
  const hour = padDatePart(date.getHours());
  const minute = padDatePart(date.getMinutes());
  const second = padDatePart(date.getSeconds());
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

function readBootLoadingStyle(): string {
  const stylePathCandidates = [
    resolve(process.cwd(), 'src/styles/boot-loading.css'),
    resolve(process.cwd(), 'apps/web/src/styles/boot-loading.css'),
  ];
  const stylePath = stylePathCandidates.find((candidatePath) => existsSync(candidatePath));
  if (!stylePath) {
    throw new Error('Cannot find boot-loading.css');
  }
  return readFileSync(stylePath, 'utf8');
}
